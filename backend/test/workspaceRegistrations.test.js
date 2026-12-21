const assert = require("node:assert/strict");
const test = require("node:test");
const summarize = require("../utils/workspaceRegistrations");

test("workspace enrollment reconciles course names, codes, legacy admission IDs and missing dates", async () => {
  const records = [
    { course: "MCA", department: "Computing", createdAt: new Date("2026-11-30T18:29:00Z") },
    { course: " master of computer applications ", department: "computing", createdAt: new Date("2026-11-30T18:30:00Z") },
    { course: "General", admissionCourseId: "course-1", createdAt: null },
    { course: "", createdAt: "legacy date with no trustworthy timestamp" },
    { course: "Legacy Diploma", createdAt: new Date("2026-12-08T09:00:00Z") },
  ];
  const data = await summarize(records, [{ _id: "course-1", courseName: "Master of Computer Applications", courseCode: "MCA" }]);
  assert.deepEqual(data.monthly, [{ label: "2026-11", value: 1 }, { label: "2026-12", value: 2 }]);
  assert.deepEqual(data.categories, [
    { label: "Master of Computer Applications", value: 3 },
    { label: "Legacy Diploma", value: 1 },
    { label: "Unassigned", value: 1 },
  ]);
  assert.equal(data.categories.reduce((sum, row) => sum + row.value, 0), records.length);
  assert.deepEqual(data.departments, [{ label: "Unassigned", value: 3 }, { label: "Computing", value: 2 }]);
});
