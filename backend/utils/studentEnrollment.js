const User = require("../models/user");
const Course = require("../models/course.JS");

const FIRST_ADMISSION_YEAR = 1900;
const admissionCalendar = new Intl.DateTimeFormat("en", { timeZone: "Asia/Kolkata", year: "numeric" });
const currentAdmissionYear = (date = new Date()) => Number(admissionCalendar.format(date));

function enrollmentPrefix(year, code) {
  const text = String(year ?? "");
  if (!/^\d{4}$/.test(text) || Number(text) < FIRST_ADMISSION_YEAR || Number(text) > currentAdmissionYear()) {
    throw Object.assign(new Error("Select an admission year no later than the current year."), { status: 400 });
  }
  if (!/^[A-Z0-9]{2,20}$/.test(code || "")) {
    throw Object.assign(new Error("Configure an uppercase course code with 2–20 letters or digits."), { status: 409 });
  }
  return text + code;
}

async function allocateEnrollment(course, year) {
  const prefix = enrollmentPrefix(year, course.courseCode);
  if (await Course.exists({ _id: { $ne: course._id }, courseCode: new RegExp("^" + course.courseCode + "$", "i") })) {
    throw Object.assign(new Error("Conflicting course codes must be resolved before enrollment."), { status: 409 });
  }
  const db = User.db.db;
  const counters = db.collection("enrollmentCounters");
  const reservations = db.collection("enrollmentReservations");
  const key = String(course._id) + ":" + year;
  if (!(await counters.findOne({ _id: key }))) {
    const shape = new RegExp("^" + prefix + "[0-9]{4,}$", "i");
    let max = 0;
    for await (const user of User.collection.find({ id_no: shape }, { projection: { id_no: 1 } })) {
      max = Math.max(max, Number(user.id_no.slice(prefix.length)));
    }
    try {
      await counters.updateOne({ _id: key }, { $setOnInsert: { serial: max } }, { upsert: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
  for (;;) {
    const counter = await counters.findOneAndUpdate({ _id: key }, { $inc: { serial: 1 } }, { returnDocument: "after" });
    const serial = counter.serial;
    const id = prefix + String(serial).padStart(4, "0");
    if (!Number.isSafeInteger(serial) || id.length > 30) {
      throw Object.assign(new Error("Enrollment sequence exceeds the supported ID length."), { status: 409 });
    }
    try {
      await reservations.insertOne({ _id: id, course: course._id, admissionYear: Number(year) });
    } catch (error) {
      if (error.code === 11000) continue;
      throw error;
    }
    const exact = new RegExp("^" + id + "$", "i");
    if (!(await User.exists({ $or: [{ id_no: exact }, { legacyStudentId: exact }] }))) return id;
  }
}
async function previewEnrollment(course, year) {
  const prefix = enrollmentPrefix(year, course.courseCode);

  if (await Course.exists({
    _id: { $ne: course._id },
    courseCode: new RegExp("^" + course.courseCode + "$", "i")
  })) {
    throw Object.assign(
      new Error("Conflicting course codes."),
      { status: 409 }
    );
  }

  const db = User.db.db;
  const counters = db.collection("enrollmentCounters");
  const reservations = db.collection("enrollmentReservations");

  const key = String(course._id) + ":" + year;
  const counter = await counters.findOne({ _id: key });

  let serial = counter?.serial ?? 0;

  if (!counter) {
    const shape = new RegExp("^" + prefix + "[0-9]{4,}$", "i");

    for await (const user of User.collection.find(
      { id_no: shape },
      { projection: { id_no: 1 } }
    )) {
      serial = Math.max(
        serial,
        Number(user.id_no.slice(prefix.length))
      );
    }
  }

  for (;;) {
    serial += 1;

    const id = prefix + String(serial).padStart(4, "0");

    if (!Number.isSafeInteger(serial) || id.length > 30) {
      throw Object.assign(
        new Error("Enrollment sequence limit reached."),
        { status: 409 }
      );
    }

    const exact = new RegExp("^" + id + "$", "i");

    const reserved = await reservations.findOne({ _id: id });

    const existing = await User.exists({
      $or: [
        { id_no: exact },
        { legacyStudentId: exact }
      ]
    });

    if (!reserved && !existing) return id;
  }
}

async function findAccount(id, role, fields = {}) {
  if (role !== "student") return User.findOne({ id_no: id, role, ...fields });
  if (!/^[A-Za-z0-9_-]{3,30}$/.test(id)) return null;
  const exact = new RegExp("^" + id + "$", "i");
  const matches = await User.find({ role, $or: [{ id_no: exact }, { legacyStudentId: exact }] }).limit(2);
  if (matches.length !== 1) return null;
  return Object.entries(fields).every(([key, value]) => matches[0][key] === value) ? matches[0] : null;
}

module.exports = {
  allocateEnrollment,
  previewEnrollment,
  enrollmentPrefix,
  findAccount,
  currentAdmissionYear,
  FIRST_ADMISSION_YEAR
};