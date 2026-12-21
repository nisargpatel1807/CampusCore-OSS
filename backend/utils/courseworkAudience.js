const normalizeDivision = (value) => typeof value === "string" ? value.trim().toUpperCase() : "";
function publicationDivisions(raw, subject) {
  if (raw == null || raw === "") return [...(subject.divisions || [])].map(normalizeDivision).filter(Boolean);
  const values = typeof raw === "string" ? raw.split(",") : raw;
  if (!Array.isArray(values) || !values.length || values.length > 50) throw Object.assign(new Error("Select valid publication divisions."), { status: 400 });
  const selected = [...new Set(values.map(normalizeDivision))];
  const allocated = new Set((subject.divisions || []).map(normalizeDivision));
  if (selected.some((value) => !value || !allocated.has(value))) throw Object.assign(new Error("You can publish only to your allocated divisions."), { status: 403 });
  return selected;
}

function visibleToDivision(record, student) {
  return !record.divisions?.length || record.divisions.includes(normalizeDivision(student.division));
}

function divisionAudience(student) {
  return { $or: [{ divisions: { $exists: false } }, { divisions: { $size: 0 } }, { divisions: normalizeDivision(student.division) }] };
}

module.exports = { publicationDivisions, visibleToDivision, divisionAudience };
