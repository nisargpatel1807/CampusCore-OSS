const workspaceNotification = require("./workspaceNotification");
const mongoose = require("mongoose");
const Attendance = require("../models/Attendance");
const User = require("../models/user");
const Subject = require("../models/Subject");

const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const campusDateKey = (date = new Date()) => localDate.format(date);
const day = (date) => Date.parse(campusDateKey(date) + "T00:00:00Z") / 86400000;
const statuses = new Set(["present", "absent"]);
const validId = (id) => typeof id === "string" && mongoose.isValidObjectId(id);
const reasonFrom = (body) => typeof body.reason === "string" ? body.reason.trim() : "";
const settings = () => Attendance.db.db.collection("institutionSettings");
const settingId = "attendance-correction";
const validDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value + "T00:00:00Z")) && new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;

async function correctionDays(session) {
  const policy = await settings().findOne({ _id: settingId }, { session });
  return policy?.days ?? process.env.ATTENDANCE_CORRECTION_DAYS ?? "7";
}

async function isReportingLocked(date, subjectId, session) {
  if (lockedReportingPeriod(date, subjectId)) return true;
  const policy = await settings().findOne({ _id: settingId }, { projection: { periods: 1 }, session });
  const key = localDate.format(date);
  return Boolean(policy?.periods?.some((period) => period.locked &&
    period.subjectId === String(subjectId) && key >= period.from && key <= period.to));
}

async function ensureAttendancePolicy() {
  try {
    await settings().updateOne({ _id: settingId }, { $setOnInsert: { periods: [] } }, { upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
}

async function withAttendanceWrite(operation) {
  await ensureAttendancePolicy();
  return Attendance.db.transaction(async (session) => {
    // Period changes write this same document. MongoDB retries conflicting
    // transactions from a fresh snapshot before checking the effective policy.
    await settings().updateOne({ _id: settingId }, { $inc: { writeRevision: 1 } }, { session });
    return operation(session);
  });
}

function attendanceWriteError(error, res, fallback) {
  if (error.code === 20) return res.status(503).json({ message: "Attendance writes require a transaction-capable MongoDB deployment." });
  return res.status(error.status || 500).json({ message: error.status ? error.message : fallback });
}

function attendanceConflict(message) {
  return Object.assign(new Error(message), { status: 409 });
}

function lockedReportingPeriod(date, subjectId, configured = process.env.ATTENDANCE_LOCKED_PERIODS ?? "[]") {
  const periods = JSON.parse(configured);
  if (!Array.isArray(periods) || periods.some((p) => !p || !/^\d{4}-\d{2}-\d{2}$/.test(p.from) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(p.to) || p.from > p.to || (p.subjectId && !validId(p.subjectId)))) {
    throw new Error("Invalid attendance reporting lock configuration.");
  }
  const dateKey = localDate.format(date);
  return periods.some((p) => dateKey >= p.from && dateKey <= p.to &&
    (!p.subjectId || p.subjectId === String(subjectId)));
}

function withinTeacherWindow(date, now, configured = process.env.ATTENDANCE_CORRECTION_DAYS ?? "7") {
  const days = Number(configured);
  const elapsed = day(now) - day(date);
  return /^\d+$/.test(String(configured)) && days <= 365 && elapsed >= 0 && elapsed <= days;
}

const correctAttendance = (teacherCanEdit, write = withAttendanceWrite) => async (req, res) => {
  const { id, studentId } = req.params;
  const { previous, status } = req.body;
  const reason = reasonFrom(req.body);
  if (!validId(id) || !validId(studentId) || !statuses.has(previous) || !statuses.has(status) ||
      previous === status || !reason || reason.length > 500) {
    return res.status(400).json({ message: "Select a changed attendance status and provide a reason of up to 500 characters." });
  }
  try {
    const { role, id: editor } = req.user;
    if (!["teacher", "admin"].includes(role) || !await User.exists({ _id: editor, role, status: { $ne: false } })) {
      return res.status(403).json({ message: "Active teacher or admin access required." });
    }
    const attendance = await Attendance.findById(id).select("subject teacher date correctionLocked records").lean();
    if (!attendance) return res.status(404).json({ message: "Attendance record not found." });
    if (role === "teacher") {
      if (String(attendance.teacher) !== editor || !await teacherCanEdit(attendance.subject, studentId, editor)) {
        return res.status(403).json({ message: "This attendance entry is outside your allocation." });
      }
    }
    if (attendance.correctionLocked) return res.status(409).json({ message: "Corrections are locked for this attendance record." });
    await write(async (session) => {
      if (role === "teacher" && !withinTeacherWindow(attendance.date, new Date(), await correctionDays(session))) {
        throw Object.assign(new Error("The teacher correction window has closed."), { status: 403 });
      }
      if (await isReportingLocked(attendance.date, attendance.subject, session)) {
        throw attendanceConflict("Corrections are locked for this attendance record.");
      }
      const result = await Attendance.updateOne(
      { _id: id, correctionLocked: { $ne: true }, records: { $elemMatch: { student: studentId, status: previous } } },
      { $set: { "records.$.status": status }, $push: { correctionHistory: {
        student: studentId, editor, role, action: "corrected", previous, updated: status, reason, at: new Date(),
      } } },
        { runValidators: true, session },
      );
      if (!result.modifiedCount) throw attendanceConflict("Attendance is locked or changed. Refresh and try again.");
    });
    await workspaceNotification({ event: "attendance:" + id + ":" + Date.now(), recipient: studentId, recipientRole: "student", type: "ATTENDANCE_CORRECTION", title: "Attendance record corrected", message: "An attendance mark was updated. Review Attendance Details for your current record.", link: "/student/dashboard?open=attendance" });
    return res.json({ message: "Attendance corrected.", status });
  } catch (error) {
    return attendanceWriteError(error, res, "Could not correct attendance.");
  }
};

async function setCorrectionLock(req, res) {
  const { id } = req.params;
  const { locked } = req.body;
  const reason = reasonFrom(req.body);
  if (!validId(id) || typeof locked !== "boolean" || !reason || reason.length > 500) {
    return res.status(400).json({ message: "Provide a lock state and a reason of up to 500 characters." });
  }
  try {
    if (req.user.role !== "admin" || !await User.exists({ _id: req.user.id, role: "admin", status: { $ne: false } })) {
      return res.status(403).json({ message: "Active admin access required." });
    }
    const result = await Attendance.updateOne(
      { _id: id, correctionLocked: locked ? { $ne: true } : true },
      { $set: { correctionLocked: locked }, $push: { correctionHistory: {
        editor: req.user.id, role: "admin", action: locked ? "locked" : "reopened", reason, at: new Date(),
      } } },
    );
    if (!result.modifiedCount) return res.status(409).json({ message: "Attendance does not exist or the lock state already changed." });
    return res.json({ correctionLocked: locked });
  } catch (error) {
    return res.status(500).json({ message: "Could not update the correction lock." });
  }
}

async function adminAttendance(req, res) {
  const { subjectId, date } = req.query;
  if (!validId(subjectId) || !validDate(date)) return res.status(400).json({ message: "Choose a subject and valid date." });
  const from = new Date(date + "T00:00:00+05:30");
  const rows = await Attendance.find({subject: subjectId, date: {$gte: from, $lt: new Date(+from + 86400000)}})
    .populate("records.student", "name id_no").populate({path:"correctionHistory.editor", model:User, select:"name"})
    .sort({date:1, _id:1}).lean();
  return res.json(await Promise.all(rows.map(async (row) => ({ ...row, reportingLocked: await isReportingLocked(row.date, row.subject) }))));
}

async function updateCorrectionDays(req, res) {
  const { days } = req.body, reason = reasonFrom(req.body);
  if (!Number.isInteger(days) || days < 0 || days > 365 || !reason || reason.length > 500) {
    return res.status(400).json({message:"Supply 0–365 correction days and a reason of up to 500 characters."});
  }
  const collection = settings(), current = await collection.findOne({ _id: settingId });
  const previous = current?.days ?? Number(process.env.ATTENDANCE_CORRECTION_DAYS ?? 7);
  if (previous === days) return res.json({ days });
  const update = { $set: { days }, $push: { history: { previous, days, reason, editor: req.user.id, at: new Date() } } };
  try {
    const result = await collection.updateOne(current ? { _id: settingId, days: previous } : { _id: settingId, days: {$exists:false} }, update, {upsert: !current});
    if (!result.modifiedCount && !result.upsertedCount) return res.status(409).json({message:"Settings changed. Reload and retry."});
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({message:"Settings changed. Reload and retry."});
    throw error;
  }
  return res.json({days});
}

async function setPeriodLock(req, res) {
  const {subjectId, from, to, locked} = req.body, reason = reasonFrom(req.body);
  if (!validId(subjectId) || !validDate(from) || !validDate(to) || from > to ||
      typeof locked !== "boolean" || !reason || reason.length > 500) {
    return res.status(400).json({message:"Choose a subject, valid date range, and a reason of up to 500 characters."});
  }
  if (!await Subject.exists({ _id: subjectId })) return res.status(404).json({ message: "Subject not found." });
  const collection = settings();
  const key = { subjectId: String(new mongoose.Types.ObjectId(subjectId)), from, to };
  const audit = { ...key, editor: req.user.id, role: "admin", action: locked ? "period_locked" : "period_reopened", reason, at: new Date() };
  await ensureAttendancePolicy();
  const result = locked
    ? await collection.updateOne({ _id: settingId, periods: { $not: { $elemMatch: { ...key, locked: true } } } },
      { $push: { periods: { ...key, locked: true }, periodHistory: audit } })
    : await collection.updateOne({ _id: settingId, periods: { $elemMatch: { ...key, locked: true } } },
      { $set: { "periods.$.locked": false }, $push: { periodHistory: audit } });
  if (!result.modifiedCount) return res.status(409).json({ message: locked ? "That exact range is already locked." : "No active lock matches that exact range." });
  return res.json({ message: locked ? "Attendance period locked." : "Attendance period reopened." });
}

async function getAttendanceSettings(_req, res) {
  const policy = await settings().findOne({ _id: settingId });
  return res.json({ days: Number(policy?.days ?? process.env.ATTENDANCE_CORRECTION_DAYS ?? 7),
    periodHistory: policy?.periodHistory ?? [] });
}

async function activeAttendanceAdmin(req,res,next) {
  if (!await User.exists({_id:req.user.id,role:"admin",status:{$ne:false}})) return res.status(403).json({message:"Active admin access required."});
  next();
}

module.exports = { correctAttendance, setCorrectionLock, withinTeacherWindow, lockedReportingPeriod,
  correctionDays, adminAttendance, updateCorrectionDays, setPeriodLock, activeAttendanceAdmin,
  isReportingLocked, getAttendanceSettings, validDate, campusDateKey, withAttendanceWrite, attendanceConflict, attendanceWriteError };
