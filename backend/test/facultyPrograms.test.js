const test = require("node:test");
const assert = require("node:assert/strict");
const Course = require("../models/course.JS");
const Subject = require("../models/Subject");
const Division = require("../models/Division");
const TimetableEntry = require("../models/TimetableEntry");
const TimetableChange = require("../models/TimetableChange");
const { validateFacultyPrograms, facultyHasProgram, requireFacultyProgram, protectFacultyDependencies, validateAllocationDivisions, protectAllocationTimetable } = require("../utils/facultyPrograms");

const id = (number) => String(number).padStart(24, "0");
const mca = { _id: id(1), courseName: "MCA", department: id(4) };
const bca = { _id: id(2), courseName: "BCA", department: id(4) };
const mba = { _id: id(3), courseName: "MBA", department: id(5) };
const faculty = { _id: id(6), departmentId: id(4), status: true, facultyProgramIds: [mca._id] };

test("faculty program references are persistent fields and department-bound", async (t) => {
  t.mock.method(Course, "countDocuments", async ({ _id, department }) => [mca, bca, mba].filter((item) => item.department === department && _id.$in.includes(item._id)).length);
  assert.deepEqual(await validateFacultyPrograms([mca._id, mca._id, bca._id], mca.department), [mca._id, bca._id]);
  await assert.rejects(validateFacultyPrograms([mca._id, mba._id], mca.department), { status: 400 });
  await assert.rejects(validateFacultyPrograms([{}], mca.department), { status: 400 });
  await assert.rejects(validateFacultyPrograms([], mca.department), { status: 400 });
  assert.equal(facultyHasProgram(faculty, mca), true);
  assert.equal(facultyHasProgram(faculty, bca), false);
  assert.equal(facultyHasProgram({ ...faculty, facultyProgramIds: [mca._id,bca._id] }, bca), true);
});

test("legacy eligibility follows verified allocations and leaves other departments inaccessible", async (t) => {
  const legacy = { ...faculty, facultyProgramIds: undefined };
  t.mock.method(Subject, "exists", async (query) => query.course === mca._id && query.teacher === faculty._id);
  await requireFacultyProgram(legacy, mca);
  await assert.rejects(requireFacultyProgram(legacy, bca), { status: 400 });
  await assert.rejects(requireFacultyProgram(faculty, bca), { status: 400 });
  assert.equal(facultyHasProgram({ ...legacy, facultyProgramIds: [] }, mca, [mca._id]), false);
});

test("division writes reject wrong semester and preserve dependent timetable entries", async (t) => {
  t.mock.method(Division, "exists", async () => true);
  t.mock.method(Division, "countDocuments", async ({ course, semester, name }) => course === "MCA" && semester === 1 ? ["A","B"].filter((item) => name.$in.includes(item)).length : 0);
  const scope = { _id: id(7), semester: 1 };
  assert.deepEqual(await validateAllocationDivisions(scope, mca, ["a", "B", "a"]), ["A", "B"]);
  await assert.rejects(validateAllocationDivisions(scope, mca, ["C"]), { status: 400 });
  await assert.rejects(validateAllocationDivisions(scope, mca, []), { status: 400 });
  t.mock.method(TimetableEntry, "exists", async (query) => query.subject ? query.$or.some((item) => item.division && !item.division.$nin.includes("B")) : false);
  await assert.rejects(protectAllocationTimetable(scope, { teacher: faculty._id, course: mca._id, semester: 1, divisions: ["A"] }), { status: 409 });
  await protectAllocationTimetable(scope, { teacher: faculty._id, course: mca._id, semester: 1, divisions: ["A","B"] });
  t.mock.method(Subject, "exists", async () => false);
  t.mock.method(TimetableChange, "exists", async (query) => query.active);
  await assert.rejects(protectFacultyDependencies(faculty, [mca._id]), { status: 409 });
});
