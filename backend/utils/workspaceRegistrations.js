const campusMonths = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" });
const normal = (value) => typeof value === "string" ? value.trim().toLowerCase() : "";
const validDate = (date) => date instanceof Date && Number.isFinite(date.getTime());

function courseLookup(courses) {
  const byName = new Map();
  const byId = new Map();
  for (const course of courses) {
    if (!course.courseName) continue;
    byId.set(String(course._id), course.courseName);
    for (const key of [course.courseName, course.courseCode].map(normal).filter(Boolean)) byName.set(key, course.courseName);
  }
  return (student) => {
    const name = normal(student.course);
    return byName.get(name) || byId.get(name) || (name && name !== "general" && name !== "unassigned"
      ? student.course.trim()
      : byId.get(String(student.admissionCourseId)) || "Unassigned");
  };
}

async function summarizeRegistrations(records, courses) {
  const resolveCourse = courseLookup(courses);
  const monthly = new Map();
  const categories = new Map();
  const departments = new Map();
  const add = (map, label) => {
    const key = normal(label) || "unassigned";
    const prior = map.get(key);
    map.set(key, { label: prior?.label || label, value: (prior?.value || 0) + 1 });
  };
  for await (const record of records) {
    add(categories, resolveCourse(record));
    add(departments, normal(record.department) && normal(record.department) !== "general" ? record.department.trim() : "Unassigned");
    if (!validDate(record.createdAt)) continue;
    const parts = Object.fromEntries(campusMonths.formatToParts(record.createdAt).map(({ type, value }) => [type, value]));
    add(monthly, parts.year + "-" + parts.month);
  }
  const byTotal = (a, b) => b.value - a.value || a.label.localeCompare(b.label);
  return {
    monthly: [...monthly.values()].sort((a, b) => a.label.localeCompare(b.label)).slice(-12),
    categories: [...categories.values()].sort(byTotal),
    departments: [...departments.values()].sort(byTotal),
  };
}

module.exports = summarizeRegistrations;
module.exports.courseLookup = courseLookup;
