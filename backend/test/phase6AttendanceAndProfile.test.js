const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const jwt = require("jsonwebtoken");
const { readRuntime } = require("../config/runtime");
const attendance = require("../routes/attendanceReports");
const auth = require("../routes/auth");
const User = require("../models/user");
const Subject = require("../models/Subject");
const Attendance = require("../models/Attendance");

const teacher = "67bfa1bde7b7b5024db0b001";
const student = "67bfa1bde7b7b5024db0b002";
const other = "67bfa1bde7b7b5024db0b003";
const subject = "67bfa1bde7b7b5024db0b004";
const chain = (data) => {
  const query = { select: () => query, populate: () => query, sort: () => query, lean: async () => data };
  return query;
};

async function serve(t) {
  const accounts = { [teacher]: "teacher", [student]: "student", [other]: "admin" };
  t.mock.method(User, "findById", (id) => {
    const user = accounts[id] ? { role: accounts[id], email: "registered@example.invalid", password: "fixture-hash" } : null;
    return {
      select: () => ({ lean: async () => user }),
      then: (resolve) => resolve(user),
    };
  });
  const app = express();
  app.use(express.json());
  app.use("/attendance", attendance);
  app.use("/auth", auth);
  const server = await new Promise((resolve, reject) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    instance.once("error", reject);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return (path, role, body, method = body === undefined ? "GET" : "POST") => fetch("http://127.0.0.1:" + server.address().port + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(role ? { Authorization: "Bearer " + jwt.sign({ id: role === "student" ? student : role === "admin" ? other : teacher, role }, readRuntime().jwtSecret) } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test("teacher report aggregates enrolled student rows and handles empty attendance", async (t) => {
  const request = await serve(t);
  t.mock.method(Subject, "find", (query) => {
    assert.equal(query.teacher, teacher);
    return chain([{ _id: subject, subjectName: "Design", subjectCode: "DS101", course: { courseName: "Design", courseCode: "DES" }, semester: 1 }]);
  });
  t.mock.method(User, "find", (query) => {
    assert.equal(query.division, "A");
    return chain([{ _id: student, name: "Test Student", course: "DES", semester: 1, division: "A" }]);
  });
  let data = [
    { subject, date: new Date("2026-10-31T20:00:00Z"), records: [{ student, status: "present" }, { student: other, status: "absent" }] },
    { subject, date: new Date("2026-11-03T05:00:00Z"), records: [{ student, status: "absent" }] },
  ];
  t.mock.method(Attendance, "find", (query) => {
    assert.deepEqual(query.subject.$in, [subject]);
    assert.equal(query.date.$gte.toISOString(), "2026-10-31T18:30:00.000Z");
    return chain(data);
  });
  const path = "/attendance/teacher?division=A&course=Design&fromDate=2026-11-01";
  const response = await request(path, "teacher");
  assert.equal(response.status, 200);
  const report = await response.json();
  assert.equal(report.subjects[0].totalLectures, 2);
  assert.equal(report.subjects[0].attended, 1);
  assert.equal(report.rows[0].percentage, 50);
  assert.deepEqual(report.monthly, [{ date: "2026-11", present: 1, absent: 1, total: 2 }]);
  assert.equal(report.recent.at(-1).date, "2026-11-01");
  assert.equal((await request(path, "student")).status, 403);

  data = [];
  const empty = await request(path, "teacher");
  assert.equal(empty.status, 200);
  const body = await empty.json();
  assert.equal(body.subjects[0].totalLectures, 0);
  assert.deepEqual(body.monthly, []);
  assert.deepEqual(body.recent, []);
});

test("protected profile routes reject student and teacher before processing and retain admin access", async (t) => {
  const request = await serve(t);
  for (const path of ["/auth/email/request-otp", "/auth/email/verify-otp", "/auth/profile-photo"]) {
    for (const role of ["teacher", "student"]) {
      assert.equal((await request(path, role, {})).status, 403);
    }
    assert.equal((await request(path, null, {})).status, 401);
  }
  assert.equal((await request("/auth/profile-photo", "admin", {})).status, 400);
  assert.equal((await request("/auth/email/request-otp", "admin", {})).status, 400);

  for (const role of ["student", "teacher"]) {
    const response = await request("/auth/update-profile", role, { email: "other@example.invalid" }, "PUT");
    assert.equal(response.status, 403);
  }
});
