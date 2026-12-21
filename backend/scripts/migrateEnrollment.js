const fs = require("node:fs");
const mongoose = require("mongoose");
const User = require("../models/user");
const Course = require("../models/course.JS");
const { allocateEnrollment, enrollmentPrefix } = require("../utils/studentEnrollment");

async function main() {
  const [mapPath, mode = "--dry-run"] = process.argv.slice(2);
  if (!mapPath || !["--dry-run", "--apply", "--rollback"].includes(mode)) {
    throw new Error("Usage: node scripts/migrateEnrollment.js mapping.json [--dry-run|--apply|--rollback]");
  }
  const uri = process.env.ENROLLMENT_MIGRATION_URI || "";
  if (uri !== "mongodb://127.0.0.1:27019/campuscore_qa?replicaSet=campuscore_phase9a1") {
    throw new Error("This migration runner accepts only the disposable QA replica URI.");
  }
  const mapping = JSON.parse(fs.readFileSync(mapPath, "utf8"));
  if (!mapping || Array.isArray(mapping) || typeof mapping !== "object") throw new Error("Expected an ObjectId-keyed mapping.");
  await mongoose.connect(uri, { autoIndex: false, serverSelectionTimeoutMS: 4000 });
  const db = mongoose.connection.db;
  const hello = await db.admin().command({ hello: 1 });
  if (hello.primary !== "127.0.0.1:27019" || hello.setName !== "campuscore_phase9a1") throw new Error("Unexpected replica identity.");
  const journal = db.collection("enrollmentMigrations");
  const rows = [];
  const candidates = await User.find({ role: "student", $or: [{ id_no: /^STU\d+$/i }, { legacyStudentId: /^STU\d+$/i }] }).select("id_no legacyStudentId course departmentId admissionYear admissionCourseId").sort({ _id: 1 }).lean();
  for (const student of candidates) {
    const id = String(student._id);
    try {
      const saved = await journal.findOne({ _id: student._id });
      if (mode === "--rollback") {
        if (!Object.hasOwn(mapping, id) || !saved) continue;
        const entry = mapping[id];
        if (String(saved.course) !== entry?.courseId || saved.admissionYear !== Number(entry?.admissionYear)) {
          throw new Error("Rollback mapping does not match the migration journal.");
        }
        const restored = await User.collection.updateOne(
          { _id: student._id, id_no: saved.next, legacyStudentId: saved.previous.toUpperCase() },
          { $set: { id_no: saved.previous, ...saved.original }, $unset: saved.unset }
        );
        rows.push({ student: id, state: restored.modifiedCount ? "rolled-back" : "unchanged-or-conflict" });
        continue;
      }
      if (student.legacyStudentId) {
        rows.push({ student: id, state: "already-migrated", enrollment: student.id_no });
        continue;
      }
      const entry = mapping[id];
      if (!entry || !mongoose.isValidObjectId(entry.courseId)) throw new Error("Missing verified admission year or course ID.");
      const course = await Course.findById(entry.courseId).lean();
      if (!course || course.courseName !== student.course || String(course.department) !== String(student.departmentId)) {
        throw new Error("Mapped course does not match the student's stored course and department.");
      }
      const admissionYearSource = entry.admissionYearSource ?? "verified-mapping";
      if (!["verified-mapping", "administrator-approved"].includes(admissionYearSource)) {
        throw new Error("Unsupported admission-year source.");
      }
      if (admissionYearSource === "administrator-approved" && entry.courseCode !== course.courseCode) {
        throw new Error("Administrator-approved entries must include the exact registered course code.");
      }
      const prefix = enrollmentPrefix(entry.admissionYear, course.courseCode);
      const conflicts = await User.countDocuments({ role: "student", $or: [{ id_no: new RegExp("^" + student.id_no + "$", "i") }, { legacyStudentId: new RegExp("^" + student.id_no + "$", "i") }] });
      if (conflicts !== 1) throw new Error("Conflicting legacy ID.");
      if (await Course.exists({ _id: { $ne: course._id }, courseCode: new RegExp("^" + course.courseCode + "$", "i") })) throw new Error("Conflicting course code.");
      if (mode === "--dry-run") {
        rows.push({ student: id, state: "eligible", legacy: student.id_no, prefix, admissionYearSource });
        continue;
      }
      if (saved && (saved.previous !== student.id_no || saved.admissionYear !== Number(entry.admissionYear) ||
          String(saved.course) !== String(course._id) || (saved.admissionYearSource ?? "verified-mapping") !== admissionYearSource)) {
        throw new Error("Existing journal differs from the verified mapping.");
      }
      const next = saved?.next || await allocateEnrollment(course, entry.admissionYear);
      if (!saved) {
        const original = {}, unset = { legacyStudentId: "" };
        for (const key of ["admissionYear", "admissionCourseId"]) {
          if (student[key] === undefined) unset[key] = "";
          else original[key] = student[key];
        }
        await journal.insertOne({ _id: student._id, previous: student.id_no, next, admissionYear: Number(entry.admissionYear),
          admissionYearSource, course: course._id, original, unset });
      }
      const result = await User.collection.updateOne(
        { _id: student._id, id_no: student.id_no, legacyStudentId: { $exists: false } },
        { $set: { id_no: next, legacyStudentId: student.id_no.toUpperCase(), admissionYear: Number(entry.admissionYear), admissionCourseId: course._id } }
      );
      if (!result.modifiedCount) throw new Error("Student changed during migration.");
      rows.push({ student: id, state: "migrated", legacy: student.id_no, enrollment: next, admissionYearSource });
    } catch (error) {
      rows.push({ student: id, state: "unresolved", reason: error.message });
    }
  }
  console.log(JSON.stringify({ mode, rows }, null, 2));
  if (rows.some(row => row.state === "unresolved" || row.state === "unchanged-or-conflict")) process.exitCode = 2;
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
