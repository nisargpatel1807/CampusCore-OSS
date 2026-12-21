const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const Attendance = require("../models/Attendance");
const Subject = require("../models/Subject");
const Course = require("../models/course.JS");
const User = require("../models/user");
const { withAttendanceWrite, setPeriodLock, correctAttendance } = require("../utils/attendanceCorrection");
const teacher = require("../routes/teacher");
const reports = require("../routes/attendanceReports");

function invoke(handler, input) {
  const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
  return handler(input, res).then(() => res);
}

test("MongoDB serializes attendance marking, corrections, and audited period changes", {
  skip: process.env.CAMPUSCORE_QA_ATTENDANCE_RACE !== "yes",
  timeout: 30000,
}, async (t) => {
  const databaseName = "campuscore_attendance_race_" + randomBytes(6).toString("hex");
  await mongoose.connect(`mongodb://127.0.0.1:27019/${databaseName}?replicaSet=campuscore_phase9a1`, {
    autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 3000,
  });
  t.after(() => mongoose.disconnect());
  const db = mongoose.connection.db;
  const commandLine = await db.admin().command({ getCmdLineOpts: 1 });
  const isolatedPath = process.env.CAMPUSCORE_QA_ATTENDANCE_DBPATH;
  const actualPath = path.resolve(commandLine.parsed.storage.dbPath);
  if (isolatedPath) {
    assert.match(path.basename(isolatedPath), /^campuscore-attendance-race-[a-f0-9]+$/i);
    assert.equal(actualPath.toLowerCase(), path.resolve(isolatedPath).toLowerCase());
  } else {
    assert.match(actualPath, /^D:.+databases.+attendance-race$/i);
  }
  assert.equal((await db.listCollections().toArray()).length, 0);

  const id = () => new mongoose.Types.ObjectId();
  const teacherId = id(), studentId = id(), adminId = id(), subjectId = id(), courseId = id();
  await Course.collection.insertOne({ _id: courseId, courseName: "Race QA Course" });
  await Subject.collection.insertOne({ _id: subjectId, teacher: teacherId, course: courseId, semester: 1, divisions: ["A"] });
  await User.collection.insertMany([
    { _id: teacherId, role: "teacher", status: true },
    { _id: adminId, role: "admin", status: true },
    { _id: studentId, role: "student", status: true, course: "Race QA Course", division: "A", semester: 1 },
  ]);
  const past = new Date(Date.now() - 3 * 86400000);
  while (past.getUTCDay() === 0) past.setUTCDate(past.getUTCDate() - 1);
  const date = past.toISOString().slice(0, 10);
  const subject = String(subjectId);
  const actor = (role, target) => ({ role, id: String(target) });
  const mark = () => invoke(teacher.stack.find(({route}) => route?.path === "/attendance" && route.methods.post).route.stack.at(-1).handle, {
    user: actor("teacher", teacherId), body: { subjectId: subject, date, records: [{ student: String(studentId), status: "absent" }] },
  });
  const lock = (locked) => invoke(setPeriodLock, {
    user: actor("admin", adminId), body: { subjectId: subject, from: date, to: date, locked, reason: "Synthetic race regression" },
  });
  const policy = db.collection("institutionSettings");
  await policy.insertOne({ _id: "attendance-correction", periods: [], writeRevision: 0 });

  // Hold the policy write lock, then start a real teacher marking request.
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  let acquired;
  const ready = new Promise((resolve) => { acquired = resolve; });
  const winningLock = withAttendanceWrite(async (session) => {
    await policy.updateOne({ _id: "attendance-correction" }, { $push: {
      periods: { subjectId: subject, from: date, to: date, locked: true },
    } }, { session });
    acquired();
    await held;
  });
  await ready;
  const competingMark = mark();
  setTimeout(release, 150);
  await winningLock;
  assert.equal((await competingMark).code, 409);
  assert.equal(await Attendance.countDocuments(), 0);
  assert.equal((await lock(false)).code, 200);
  const marks = await Promise.all([mark(), mark()]);
  assert.deepEqual(marks.map((response) => response.code).sort(), [201, 409]);
  const entry = await Attendance.findOne().lean();

  const correction = () => invoke(correctAttendance(), {
    user: actor("admin", adminId), params: { id: String(entry._id), studentId: String(studentId) },
    body: { previous: "absent", status: "present", reason: "Synthetic correction" },
  });
  assert.equal((await lock(true)).code, 200);
  assert.equal((await correction()).code, 409);
  assert.equal((await lock(false)).code, 200);
  const corrections = await Promise.all([correction(), correction()]);
  assert.deepEqual(corrections.map((response) => response.code).sort(), [200, 409]);
  const corrected = await Attendance.findById(entry._id).lean();
  assert.equal(corrected.records[0].status, "present");
  assert.equal(corrected.correctionHistory.length, 1);
  const report = (role, account) => invoke(
    reports.stack.find(({ route }) => route?.path === "/" + role).route.stack.at(-1).handle,
    { user: actor(role, account), query: { subjectId: subject } },
  );
  const studentReport = await report("student", studentId);
  assert.equal(studentReport.code, 200);
  assert.equal(studentReport.data.overall.percentage, 100);
  const adminReport = await report("admin", adminId);
  assert.equal(adminReport.code, 200);
  assert.equal(adminReport.data.rows[0].percentage, 100);
  const rejected = await invoke(correctAttendance(), {
    user: actor("student", studentId), params: { id: String(entry._id), studentId: String(studentId) },
    body: { previous: "present", status: "absent", reason: "Denied synthetic correction" },
  });
  assert.equal(rejected.code, 403);

  const before = await policy.findOne({ _id: "attendance-correction" });
  await assert.rejects(withAttendanceWrite(async (session) => {
    await Attendance.updateOne({ _id: entry._id }, { $set: { correctionLocked: true } }, { session });
    throw new Error("Synthetic failure");
  }), /Synthetic failure/);
  assert.equal((await Attendance.findById(entry._id).lean()).correctionLocked, false);
  const after = await policy.findOne({ _id: "attendance-correction" });
  assert.equal(after.writeRevision, before.writeRevision);
  assert.deepEqual(after.periodHistory.map((item) => item.action), ["period_reopened", "period_locked", "period_reopened"]);
});
