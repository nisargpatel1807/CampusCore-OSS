const assert = require("node:assert/strict");
const test = require("node:test");
const { randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const { campusContext } = require("../services/campusContext");
const { campusWindow } = require("../services/campusIntents");

test("assistant reads populated records only for authorized campus audiences and owners", {
  skip: process.env.CAMPUSCORE_QA_AI_SOURCES !== "yes", timeout: 30000,
}, async () => {
  const databaseName = "campuscore_ai_qa_" + randomBytes(8).toString("hex");
  const object = () => new mongoose.Types.ObjectId();
  const student = object(), outsider = object(), teacher = object(), staff = object(), anotherStaff = object();
  const course = object(), otherCourse = object(), subject = object(), department = object(), assignment = object();
  const review = object();
  const now = new Date("2026-12-10T06:00:00Z");
  const window = campusWindow("this week", "2026-12-10");
  const port = Number(process.env.CAMPUSCORE_QA_AI_SOURCES_PORT || 27017);
  assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
  await mongoose.connect(`mongodb://127.0.0.1:${port}/${databaseName}`, {
    autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 3000,
  });
  const db = mongoose.connection.db;
  try {
    assert.equal(db.databaseName, databaseName);
    assert.equal((await db.listCollections().toArray()).length, 0);
    await db.collection("users").insertMany([
      { _id: student, role: "student", status: true, course: "Test Program", departmentId: department, division: "A", semester: 1 },
      { _id: outsider, role: "student", status: true, course: "Test Program", departmentId: department, division: "B", semester: 1 },
    ]);
    await db.collection("courses").insertMany([
      { _id: course, courseName: "Test Program", courseCode: "TPC", department },
      { _id: otherCourse, courseName: "Other Program", courseCode: "OPC" },
    ]);
    await db.collection("subjects").insertOne({ _id: subject, course, teacher, semester: 1, divisions: ["A"], subjectName: "Fixture Subject", subjectCode: "TPC101" });
    await db.collection(require("../models/CalendarEvent").collection.name).insertMany([
      { title: "Own holiday", category: "Holiday", date: new Date("2026-12-11T18:30:00Z"), targetRoles: ["student","teacher"], targetCourse: "Test Program", targetSemester: 1 },
      { title: "Other program holiday", category: "Holiday", date: new Date("2026-12-12T00:00:00Z"), targetRoles: ["student","teacher"], targetCourse: "Other Program", targetSemester: 1 },
      { title: "Following Monday", category: "Holiday", date: new Date("2026-12-13T18:30:00Z"), targetRoles: ["student"], targetCourse: "ALL", targetSemester: 0 },
    ]);
    await db.collection("assignments").insertOne({ _id: assignment, teacher, subject, divisions: ["A"], title: "Fixture Assignment", publishDate: new Date("2026-12-01T05:00:00Z"), dueDate: new Date("2026-12-12T05:00:00Z") });
    await db.collection("submissions").insertMany([
      { assignment, student, submittedAt: new Date("2026-12-02T10:00:00Z"), evaluation: { feedback: "Fixture feedback", marks: 7, maxMarks: 10, evaluatedAt: now } },
      { assignment, student: outsider, submittedAt: new Date("2026-12-02T10:00:00Z"), evaluation: { feedback: "Outside division", marks: 1, maxMarks: 10, evaluatedAt: now } },
    ]);
    await db.collection("assignments").insertOne({ _id: review, teacher, subject, divisions: ["A"], title: "Fixture Review", publishDate: new Date("2026-12-01T05:00:00Z"), dueDate: new Date("2026-12-12T05:00:00Z") });
    await db.collection("submissions").insertMany([
      { assignment: review, student, submittedAt: now },
      { assignment: review, student: outsider, submittedAt: now },
    ]);
    await db.collection(require("../models/CounselingAppointment").collection.name).insertMany([
      { student, teacher, status: "pending", requestedStart: new Date("2026-12-12T10:00:00Z"), requestedEnd: new Date("2026-12-12T10:30:00Z") },
      { student: outsider, teacher: object(), status: "pending", requestedStart: new Date("2026-12-13T10:00:00Z"), requestedEnd: new Date("2026-12-13T10:30:00Z") },
    ]);
    await db.collection("notifications").insertMany([
      { recipient: staff, recipientRole: "staff", title: "Owned notice", isRead: false, createdAt: now },
      { recipient: staff, recipientRole: "teacher", title: "Wrong role", isRead: false, createdAt: now },
      { recipient: anotherStaff, recipientRole: "staff", title: "Different owner", isRead: false, createdAt: now },
    ]);
    const ticket = object();
    await db.collection("servicerequests").insertMany([
      { _id: ticket, assignedStaff: staff, student, category: "Fixture service", status: "In Progress", createdAt: now, updatedAt: now },
      { assignedStaff: anotherStaff, student: outsider, category: "Different owner", status: "Assigned", createdAt: now, updatedAt: now },
    ]);
    await db.collection("rewards").insertMany([
      { student_id: student, badge: "Fixture badge", points: 7, updatedAt: now },
      { student_id: outsider, badge: "Outside badge", points: 80, updatedAt: now },
    ]);

    async function load(role, id, keys, intent = {}) {
      const context = await campusContext({ role, id: String(id) }, now, { keys, window, intent });
      assert.deepEqual(context.failures, [], role + " " + keys.join(", "));
      return Object.fromEntries(context.sections.map((row) => [row.key, row]));
    }
    const learner = await load("student", student, ["calendar","feedback","rewards","counseling"], { holidays: true });
    assert.deepEqual(learner.calendar.items.map(({ title, date }) => [title,date]), [["Own holiday","2026-12-12"]]);
    assert.deepEqual(learner.feedback.items.filter((row) => row.status === "Evaluated").map(({ feedback }) => feedback), ["Fixture feedback"]);
    assert.deepEqual(learner.rewards.items.map(({ title, points }) => [title,points]), [["Fixture badge",7]]);
    assert.deepEqual(learner.counseling.items.map(({ date }) => date), ["2026-12-12"]);
    const faculty = await load("teacher", teacher, ["calendar","feedback","evaluations","counseling"], { holidays: true });
    assert.deepEqual(faculty.calendar.items.map(({ title }) => title), ["Own holiday"]);
    assert.deepEqual(faculty.feedback.items.filter((row) => row.status === "Evaluated").map(({ feedback }) => feedback), ["Fixture feedback"]);
    assert.deepEqual(faculty.evaluations.items.map(({ title, pending }) => [title,pending]), [["Fixture Review",1]]);
    assert.deepEqual(faculty.counseling.items.map(({ date }) => date), ["2026-12-12"]);
    const support = await load("staff", staff, ["notifications","tickets","calendar"], { ticketReference: String(ticket).slice(-6) });
    assert.equal(support.notifications.summary, "1 unread notifications");
    assert.deepEqual(support.notifications.items.map(({ title }) => title), ["Owned notice"]);
    assert.deepEqual(support.tickets.items.map(({ title }) => title), ["Fixture service"]);
    assert.equal(support.calendar, undefined);
    const denied = await load("staff", anotherStaff, ["tickets"], { ticketReference: String(ticket).slice(-6) });
    assert.deepEqual(denied.tickets.items, []);
  } finally {
    if (db.databaseName === databaseName) await db.dropDatabase();
    await mongoose.disconnect();
  }
});
