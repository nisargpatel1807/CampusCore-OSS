const assert = require("node:assert/strict");
const test = require("node:test");
const express = require("express");
const Notification = require("../models/Notification");
const workspaceNotification = require("../utils/workspaceNotification");
const { recipientRouter } = require("../routes/notifications");

test("notification events upsert a role-scoped recipient key and tolerate duplicate delivery", async (t) => {
  const calls = [];
  t.mock.method(Notification, "updateOne", async (...args) => {
    calls.push(args);
    if (calls.length > 1) throw Object.assign(new Error("Duplicate event"), { code: 11000 });
  });
  const event = { event: "quiz-publication:abc", recipient: "recipient", recipientRole: "student", type: "QUIZ_PUBLICATION", title: "New quiz", message: "A quiz is available." };
  await workspaceNotification(event);
  await workspaceNotification(event);
  await workspaceNotification({ ...event, recipient: null });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0][0], { recipient: "recipient", recipientRole: "student", event: event.event });
  assert.equal(calls[0][1].$setOnInsert.type, event.type);
  assert.equal(calls[0][2].upsert, true);
});

test("notification history applies recipient and role to every read and mutation", async (t) => {
  const owner = { recipient: "67bfa1bde7b7b5024db0b001", recipientRole: "staff" };
  const rowId = "67bfa1bde7b7b5024db0b002";
  const seen = [];
  const rows = [{ _id: rowId, type: "HELPDESK" }];
  t.mock.method(Notification, "find", (filter) => {
    seen.push(filter);
    return { sort: () => ({ skip: () => ({ limit: () => ({ lean: async () => rows }) }) }) };
  });
  t.mock.method(Notification, "countDocuments", async (filter) => { seen.push(filter); return 3; });
  t.mock.method(Notification, "distinct", async (_field, filter) => { seen.push(filter); return ["HELPDESK"]; });
  t.mock.method(Notification, "findOneAndUpdate", async (filter) => { seen.push(filter); return null; });
  t.mock.method(Notification, "findOneAndDelete", async (filter) => { seen.push(filter); return null; });
  t.mock.method(Notification, "updateMany", async (filter) => { seen.push(filter); return {}; });
  const app = express();
  app.use("/notifications", recipientRouter((req, res, next) => req.headers.authorization === "fixture-staff" ? next() : res.sendStatus(403), () => owner));
  const server = await new Promise((resolve) => { const running = app.listen(0, "127.0.0.1", () => resolve(running)); });
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/notifications";
  assert.equal((await fetch(url)).status, 403);
  const response = await fetch(url + "?history=1&category=HELPDESK&unread=1", { headers: { Authorization: "fixture-staff" } });
  assert.deepEqual(await response.json(), { notifications: rows, unreadCount: 3, categories: ["HELPDESK"], hasMore: false });
  for (const [method, route, status] of [["PUT", "/" + rowId + "/read", 404], ["DELETE", "/" + rowId, 404], ["PUT", "/read-all", 200]]) {
    assert.equal((await fetch(url + route, { method, headers: { Authorization: "fixture-staff" } })).status, status);
  }
  assert.equal(seen.length, 6);
  assert.equal(seen[0].type, "HELPDESK");
  assert.ok(seen.every((scope) => scope.recipient === owner.recipient && scope.recipientRole === owner.recipientRole));
});

test("Admin search and analytics reject other signed-in roles and return only projected search records", async (t) => {
  const User = require("../models/user");
  const Course = require("../models/course.JS");
  const Subject = require("../models/Subject");
  const { signAccountToken } = require("../utils/accountSession");
  const admin = { _id: "67bfa1bde7b7b5024db0b010", role: "admin", status: true, password: "fixture-hash" };
  const teacher = { ...admin, _id: "67bfa1bde7b7b5024db0b011", role: "teacher" };
  const student = { ...admin, _id: "67bfa1bde7b7b5024db0b012", role: "student" };
  const accounts = [admin, teacher, student];
  t.mock.method(User, "findById", (id) => ({ select: () => ({ lean: async () => accounts.find((account) => account._id === id) }) }));
  let query;
  const chain = (result) => ({ select: () => ({ sort: () => ({ limit: () => ({ lean: async () => result }) }) }) });
  t.mock.method(User, "find", (filter) => {
    if (filter.role === "student") return { select: () => ({ lean: () => ({ cursor: () => Array.from({length:3}, () => ({ course:"Computing", createdAt:new Date("2026-12-01") })) }) }) };
    query = filter;
    return chain([{ ...student, id_no: "DEMO01", name: "Avery (Demo)", email: "demo@example.invalid" }]);
  });
  t.mock.method(Course, "find", (filter) => filter ? chain([]) : ({ select: () => ({ lean: async () => [] }) }));
  t.mock.method(Subject, "find", () => chain([]));

  const app = express();
  app.use("/admin", require("../routes/admin"));
  const server = await new Promise((resolve) => { const running = app.listen(0, "127.0.0.1", () => resolve(running)); });
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port + "/admin/workspace-";
  const fetchAs = (path, account) => fetch(base + path, {
    headers: account ? { Authorization: "Bearer " + signAccountToken(account) } : {},
  });
  for (const route of ["search?q=demo", "insights"]) {
    assert.equal((await fetchAs(route)).status, 401);
    assert.equal((await fetchAs(route, teacher)).status, 403);
    assert.equal((await fetchAs(route, student)).status, 403);
  }
  const search = await fetchAs("search?q=" + encodeURIComponent("Avery (Demo)"), admin);
  assert.deepEqual(await search.json(), [{ id: student._id, label: "Avery (Demo)", detail: "DEMO01", kind: "student" }]);
  assert.deepEqual(query.role.$in, ["student", "teacher"]);
  assert.equal(query.$and[1].$or[0].name.$regex, "\\(Demo\\)");
  const insights = await fetchAs("insights", admin);
  assert.deepEqual((await insights.json()).monthly, [{ label: "2026-12", value: 3 }]);
});
