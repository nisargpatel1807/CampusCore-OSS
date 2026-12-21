const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const jwt = require("jsonwebtoken");
const { ObjectId } = require("mongoose").Types;
const { protectCourseworkUpload } = require("../middleware/courseworkUploads");
const { signAccountToken } = require("../utils/accountSession");
const { readRuntime } = require("../config/runtime");
const User = require("../models/user");
const HelpdeskStaff = require("../models/HelpdeskStaff");
const ServiceRequest = require("../models/ServiceRequest");
const Assignment = require("../models/Assignment");
const Material = require("../models/Material");
const Submission = require("../models/Submission");
const Notice = require("../models/Notice");
const Notification = require("../models/Notification");

test("uploads require the ticket owner, assigned staff or an admin", async (t) => {
  const owner = { _id: new ObjectId(), role: "student", password: "fixture-hash" };
  const outsider = { ...owner, _id: new ObjectId() };
  const admin = { ...owner, _id: new ObjectId(), role: "admin" };
  const assignee = { _id: new ObjectId() };
  const otherStaff = { _id: new ObjectId() };
  const path = "/uploads/helpdesk-proofs/fixture.png";
  const query = (record) => ({ select: () => query(record), lean: async () => record });
  const session = (staff) => jwt.sign({
    id: String(staff._id), role: "helpdesk_staff", type: "helpdesk_access",
  }, readRuntime().jwtSecret, { expiresIn: "5m" });

  t.mock.method(User, "findById", (id) => query([owner, outsider, admin].find((record) => String(record._id) === id)));
  t.mock.method(HelpdeskStaff, "findOne", (filter) => query([assignee, otherStaff].find((record) => String(record._id) === filter._id)));
  t.mock.method(ServiceRequest, "exists", async (filter) => filter.$or.some((field) => Object.values(field).includes(path)) &&
    (!filter.student || String(filter.student) === String(owner._id)) &&
    (!filter.assignedStaff || String(filter.assignedStaff) === String(assignee._id)));
  for (const model of [Assignment, Material, Submission, Notice]) t.mock.method(model, "findOne", () => query(null));
  for (const model of [User, Notification]) t.mock.method(model, "exists", async () => null);

  const app = express();
  app.use("/uploads", protectCourseworkUpload, (_req, res) => res.status(200).end());
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const read = (file, token) => fetch(base + file, { headers: token ? { Authorization: "Bearer " + token } : {} });

  assert.equal((await read(path)).status, 401);
  assert.equal((await read(path, signAccountToken(outsider))).status, 404);
  assert.equal((await read(path, session(otherStaff))).status, 404);
  assert.equal((await read("/uploads/unowned.png", signAccountToken(admin))).status, 404);
  for (const token of [signAccountToken(owner), signAccountToken(admin), session(assignee)]) {
    const response = await read(path, token);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  }
});
