const mongoose = require("mongoose");
const Course = require("../models/course.JS");
const Subject = require("../models/Subject");

const key = (value) => String(value ?? "").trim().toLowerCase();

function matchesEnrollment(student, subject) {
  const course = subject?.course;
  if (!course || !Number.isInteger(Number(student.semester)) || Number(student.semester) !== Number(subject.semester)) return false;

  const designation = key(student.course);
  if (!designation || ![key(course._id), key(course.courseName), key(course.courseCode)].includes(designation)) return false;
  if (student.departmentId && course.department && String(student.departmentId) !== String(course.department)) return false;

  const divisions = subject.divisions || [];
  return divisions.length === 0 || divisions.some((division) => key(division) === key(student.division));
}

async function studentSubjects(student) {
  if (!student || student.role !== "student" || student.status === false) return [];
  const designation = String(student.course ?? "").trim();
  if (!designation || !Number.isInteger(Number(student.semester)) || Number(student.semester) < 1) return [];

  const criteria = [{ courseName: designation }, { courseCode: designation }];
  if (mongoose.isValidObjectId(designation)) criteria.push({ _id: designation });
  const courses = await Course.find({ $or: criteria })
    .collation({ locale: "en", strength: 2 })
    .select("courseName courseCode department")
    .limit(2)
    .lean();
  if (courses.length !== 1) return [];

  const subjects = await Subject.find({ course: courses[0]._id, semester: Number(student.semester) })
    .populate("course", "courseName courseCode department")
    .populate("teacher", "name id_no email")
    .sort({ subjectCode: 1, subjectName: 1 })
    .lean();
  return subjects.filter((subject) => matchesEnrollment(student, subject));
}

module.exports = { matchesEnrollment, studentSubjects };
