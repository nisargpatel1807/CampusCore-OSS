const mongoose = require("mongoose");
const Course = require("../models/course.JS");
const Subject = require("../models/Subject");
const Division = require("../models/Division");
const TimetableEntry = require("../models/TimetableEntry");
const TimetableChange = require("../models/TimetableChange");

const idOf = (value) => String(value?._id || value || "");
const problem = (status, message) => Object.assign(new Error(message), { status });

async function validateFacultyPrograms(input, departmentId) {
  const values = Array.isArray(input) ? input : input == null ? [] : [input];
  if (!values.length || values.some((value) => typeof value !== "string" || !mongoose.isObjectIdOrHexString(value))) {
    throw problem(400, "Select at least one valid degree program.");
  }
  const ids = [...new Set(values.map((value) => value.toLowerCase()))];
  if (ids.length !== await Course.countDocuments({ _id: { $in: ids }, department: departmentId })) {
    throw problem(400, "Every selected program must belong to the selected department.");
  }
  return ids;
}

function facultyHasProgram(teacher, course, derivedIds = []) {
  if (teacher?.status !== true || (course.department && teacher.departmentId && idOf(course.department) !== idOf(teacher.departmentId))) return false;
  return (teacher.facultyProgramIds ?? derivedIds).some((item) => idOf(item) === idOf(course));
}

async function requireFacultyProgram(teacher, course, { preserveExisting = false } = {}) {
  if (preserveExisting) return;
  const derived = teacher.facultyProgramIds === undefined
    && await Subject.exists({ course: course._id, teacher: teacher._id });
  if (!facultyHasProgram(teacher, course, derived ? [course._id] : [])) {
    throw problem(400, "Selected faculty is ineligible for this program. Configure their degree programs first.");
  }
}

async function protectFacultyDependencies(teacher, programIds) {
  const excluded = { $nin: programIds };
  const [subject, timetable, changes] = await Promise.all([
    Subject.exists({ teacher: teacher._id, course: excluded }),
    TimetableEntry.exists({ teacher: teacher._id, active: true, course: excluded }),
    TimetableChange.exists({ newTeacher: teacher._id, course: excluded, active: true }),
  ]);
  if (subject || timetable || changes) throw problem(409, "Reassign affected subjects, timetable entries and active substitutions before removing a degree program.");
}

async function validateAllocationDivisions(subject, course, input, { requireSelection = true } = {}) {
  if (!Array.isArray(input) || input.some((name) => typeof name !== "string" || !/^[A-Z0-9_-]{1,10}$/i.test(name.trim()))) {
    throw problem(400, "Select valid divisions for the subject.");
  }
  const names = [...new Set(input.map((name) => name.trim().toUpperCase()))];
  const scope = { course: course.courseName, semester: subject.semester, active: true };
  if (!names.length && requireSelection && await Division.exists(scope)) {
    throw problem(400, "Select at least one active division for the subject.");
  }
  if (names.length !== await Division.countDocuments({ ...scope, name: { $in: names } })) {
    throw problem(400, "One or more divisions do not belong to the selected course and semester.");
  }
  return names;
}

async function protectAllocationTimetable(subject, { teacher, course, semester, divisions }) {
  const conflicts = [
    { teacher: { $ne: teacher || null } },
    { course: { $ne: course } },
    { semester: { $ne: semester } },
  ];
  if (divisions?.length) conflicts.push({ division: { $nin: divisions } });
  if (await TimetableEntry.exists({ subject: subject._id, active: true, $or: conflicts })) {
    throw problem(409, "This allocation is used in the timetable. Update the affected scheduled entries before changing it.");
  }
}

module.exports = { idOf, problem, validateFacultyPrograms, facultyHasProgram, requireFacultyProgram, protectFacultyDependencies, validateAllocationDivisions, protectAllocationTimetable };
