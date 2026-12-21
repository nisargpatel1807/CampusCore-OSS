const assert = require("node:assert/strict");
const test = require("node:test");
const express = require("express");
const User = require("../models/user");
const Subject = require("../models/Subject");
const Quiz = require("../models/Quiz");
const Notification = require("../models/Notification");
const { signAccountToken } = require("../utils/accountSession");

test("quiz publication enforces the allocating teacher and sends a notification only to eligible selected divisions", async (t) => {
  const teacher = { _id:"67bfa1bde7b7b5024db0b030", role:"teacher", status:true, password:"fixture-hash" };
  const otherTeacher = { ...teacher, _id:"67bfa1bde7b7b5024db0b031" };
  const a = { _id:"67bfa1bde7b7b5024db0b032", role:"student", status:true, course:"MCA", semester:2, division:"A" };
  const b = { ...a, _id:"67bfa1bde7b7b5024db0b033", division:"B" };
  const firstSemester = { ...a, _id:"67bfa1bde7b7b5024db0b034", semester:1 };
  const course = { _id:"67bfa1bde7b7b5024db0b035", courseCode:"MCA", courseName:"Computing" };
  const subject = { _id:"67bfa1bde7b7b5024db0b036", teacher:teacher._id, course, semester:2, divisions:["A","B"], subjectName:"Programming" };
  const created = [], audiences = [];
  t.mock.method(User, "findById", (id) => ({ select: () => ({ lean: async () => [teacher, otherTeacher].find((row) => row._id === id) }) }));
  t.mock.method(User, "find", () => ({ select: () => ({ lean: async () => [a,b,firstSemester] }) }));
  t.mock.method(Subject, "findOne", (filter) => ({ populate: () => ({ lean: async () => String(filter._id) === subject._id && filter.teacher === teacher._id ? subject : null }) }));
  t.mock.method(Quiz, "create", async (data) => { created.push(data); return { ...data, _id:"67bfa1bde7b7b5024db0b037" }; });
  t.mock.method(Notification, "updateOne", async (filter) => { audiences.push(filter); });
  const app = express();
  app.use(express.json());
  app.use("/teacher", require("../routes/teacher"));
  const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
  t.after(() => server.close());
  const send = (account, divisions) => fetch("http://127.0.0.1:" + server.address().port + "/teacher/quizzes", {
    method:"POST", headers:{ Authorization:"Bearer " + signAccountToken(account), "Content-Type":"application/json" },
    body:JSON.stringify({
      subject:subject._id, divisions, title:"Programming practice", openDate:new Date(Date.now()+60000),
      closeDate:new Date(Date.now()+3600000), timeLimitMinutes:10,
      questions:[{ questionText:"What is a loop?", options:["A repeated action","A file","A database","A screen"], correctAnswer:0 }],
    }),
  });
  assert.equal((await send(otherTeacher,["A"])).status,403);
  assert.equal((await send(teacher,["C"])).status,403);
  assert.deepEqual(created,[]);
  assert.equal((await send(teacher,["A"])).status,201);
  assert.deepEqual(created[0].divisions,["A"]);
  assert.deepEqual(audiences.map(({recipient})=>recipient),[a._id]);
  assert.equal((await send(teacher,["A","B"])).status,201);
  assert.deepEqual(audiences.slice(1).map(({recipient})=>recipient),[a._id,b._id]);
});

test("assignments schedule publication in campus time and reject early submissions and invalid uploads", async (t) => {
  const Assignment = require("../models/Assignment");
  const { campusDateKey } = require("../utils/attendanceCorrection");
  const teacher = { _id: "67bfa1bde7b7b5024db0b030", role: "teacher", status: true, password: "fixture" };
  const student = { ...teacher, _id: "67bfa1bde7b7b5024db0b032", role: "student" };
  const subject = { _id: "67bfa1bde7b7b5024db0b036", divisions: ["A"] };
  const assignmentId = "67bfa1bde7b7b5024db0b037";
  const today = campusDateKey();
  const tomorrow = campusDateKey(new Date(Date.now() + 86400000));
  const created = [];
  t.mock.method(User, "findById", (id) => ({ select: () => ({ lean: async () => id === teacher._id ? teacher : student }) }));
  t.mock.method(User, "findOne", () => ({ lean: async () => student }));
  t.mock.method(User, "find", () => ({ select: () => ({ lean: async () => [] }) }));
  t.mock.method(Subject, "findOne", () => ({ populate: () => ({ lean: async () => subject }) }));
  t.mock.method(Assignment, "create", async (record) => { created.push(record); return { _id: assignmentId, ...record }; });
  t.mock.method(Assignment, "findById", () => ({ lean: async () => created.at(-1) }));

  const app = express();
  app.use("/teacher", require("../routes/teacher"));
  app.use("/student", require("../routes/student"));
  app.use((err, _req, res, _next) => res.status(err.status || 400).json({ code: err.code, message: err.message }));
  const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
  t.after(() => server.close());
  const origin = "http://127.0.0.1:" + server.address().port;
  const auth = (account) => ({ Authorization: "Bearer " + signAccountToken(account) });
  const create = (dates, file) => {
    const body = new FormData();
    for (const [key, value] of Object.entries({ title: "Programming practice", description: "Write an example.", subject: subject._id, ...dates })) body.set(key, value);
    if (file) body.set("file", file, "assignment.pdf");
    return fetch(origin + "/teacher/assignments", { method: "POST", headers: auth(teacher), body });
  };

  const missingFile = await create({ dueDate: today });
  assert.equal(missingFile.status, 400);
  assert.equal((await missingFile.json()).message, "Please attach an assignment file.");

  const pdf = new Blob(["%PDF-1.4 test fixture"], { type: "application/pdf" });
  t.after(async () => {
    const { unlink } = require("node:fs/promises");
    const { basename, join } = require("node:path");
    await Promise.all(created.map((record) => unlink(join(__dirname, "../uploads", basename(record.fileUrl)))));
  });
  assert.equal((await create({ publishDate: tomorrow, dueDate: today }, pdf)).status, 400);
  assert.equal((await create({ dueDate: today }, new Blob(["image"], { type: "image/png" }))).status, 415);
  const tooLarge = await create({ dueDate: today }, new Blob([Buffer.alloc(20 * 1024 * 1024 + 1)], { type: "application/pdf" }));
  assert.equal((await tooLarge.json()).code, "LIMIT_FILE_SIZE");
  assert.equal(created.length, 0);
  assert.equal((await create({ dueDate: today }, pdf)).status, 201);
  assert.equal(campusDateKey(created[0].publishDate), today);
  assert.equal(created[0].maxMarks, 100);
  assert.equal((await create({ publishDate: tomorrow, dueDate: tomorrow }, pdf)).status, 201);
  assert.equal(created[1].publishDate.toISOString(), new Date(tomorrow + "T00:00:00+05:30").toISOString());
  assert.ok(created[1].dueDate > created[1].publishDate);
  const submission = await fetch(origin + "/student/assignments/" + assignmentId + "/submit", { method: "POST", headers: auth(student) });
  assert.equal(submission.status, 404);
});
