const test = require("node:test");
const assert = require("node:assert/strict");
const User = require("../models/user");
const Department = require("../models/Department");
const Course = require("../models/course.JS");
const bcrypt = require("bcryptjs");
const admin = require("../routes/admin");

test("faculty registration validates fields, rejects duplicates and accepts an eligible registration", async (t) => {
  const handler = admin.stack.find(({ route }) => route?.path === "/teacher" && route.methods.post).route.stack.at(-1).handle;
  const id = "67bfa1bde7b7b5024db0b071";
  const body = { name: "Fixture Faculty", id_no: "TEA501", email: "faculty@example.invalid",
    phone: "1234567890", password: "Fixture!9", departmentId: id, facultyProgramIds: [id] };
  t.mock.method(Department, "findOne", async () => ({ _id: id, departmentName: "Fixture Department" }));
  t.mock.method(Course, "countDocuments", async (query) => query._id.$in.includes(id) ? 1 : 0);
  t.mock.method(User, "findOne", async (query) => query.id_no === "TEA502" || query.email?.$regex.includes("duplicate") ? {} : null);
  const save = t.mock.method(User, "create", async (record) => ({ toObject: () => record }));
  const submit = async (values) => {
    const res = { status(code) { this.code = code; return this; }, json(data) { this.data = data; } };
    await handler({ body: { ...body, ...values } }, res);
    return res;
  };
  for (const [field, value, code] of [
    ["name", " ", 400], ["id_no", "bad id", 400], ["email", "invalid", 400], ["phone", "abc", 400], ["phone", "1", 400],
    ["phone", "12345678901", 400], ["phone", "123-456-7890", 400],
    ["password", "NoNumber!", 400], ["password", "Password!1234", 400], ["departmentId", "", 400], ["facultyProgramIds", [], 400],
    ["facultyProgramIds", ["67bfa1bde7b7b5024db0b072"], 400],
    ["id_no", "TEA502", 409], ["email", " Duplicate@example.invalid ", 409],
  ]) {
    const res = await submit({ [field]: value });
    assert.equal(res.code, code, field);
    assert.equal(res.data.field, field === "departmentId" ? "department" : field === "facultyProgramIds" ? "programIds" : field);
  }
  assert.equal(save.mock.callCount(), 0);
  const success = await submit({ phone: "", email: " Faculty@EXAMPLE.INVALID " });
  assert.equal(success.code, 201);
  assert.equal(success.data.teacher.email, body.email);
  assert.equal(success.data.teacher.password, undefined);
  const record = save.mock.calls[0].arguments[0];
  assert.deepEqual(record.facultyProgramIds, [id]);
  assert.ok(await bcrypt.compare(body.password, record.password));
  assert.equal((await submit({})).code, 201);
  assert.equal(save.mock.calls[1].arguments[0].phone, body.phone);
  save.mock.mockImplementation(async () => { throw Object.assign(Error(), { code: 11000, keyPattern: { email: 1 } }); });
  assert.equal((await submit({})).data.field, "email");
});

test("faculty upload rejects the wrong file type or size with a photo field error", async (t) => {
  const app = require("express")();
  const upload = admin.stack.find(({ route }) => route?.path === "/teacher" && route.methods.post).route.stack[0].handle;
  app.post("/teacher", upload, (_req, res) => res.sendStatus(204));
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  t.after(() => server.close());
  for (const [file, name, message] of [
    [new Blob(["fixture"], { type: "text/plain" }), "fixture.txt", /JPG, PNG or WEBP/],
    [new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)], { type: "image/png" }), "fixture-oversized.png", /5 MB/],
  ]) {
    const body = new FormData();
    body.append("profilePhoto", file, name);
    const res = await fetch("http://127.0.0.1:" + server.address().port + "/teacher", { method: "POST", body });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.field, "photo");
    assert.match(data.message, message);
  }
});

test("student enrollment returns field errors before allocating an enrollment number", async (t) => {
  const handler = admin.stack.find(({ route }) => route?.path === "/student" && route.methods.post).route.stack.at(-1).handle;
  const departmentId = "67bfa1bde7b7b5024db0b071";
  const courseId = "67bfa1bde7b7b5024db0b072";
  const body = { surname: "Fixture", firstName: "Student", email: "duplicate@example.invalid",
    phone: "1234567890", password: "Fixture!9", departmentId, courseId, semester: "1", admissionYear: "2025" };
  t.mock.method(Course, "findById", (id) => ({ populate: async () => id === courseId
    ? { _id: courseId, courseCode: "MCA", durationYears: 2, department: { _id: departmentId, status: true } } : null }));
  t.mock.method(User, "findOne", async () => ({ _id: departmentId }));
  const create = t.mock.method(User, "create", async () => assert.fail("Invalid enrollment reached User.create"));
  const submit = async (values) => {
    const res = { status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
    await handler({ body: { ...body, ...values } }, res);
    return res;
  };
  for (const [field, value, expectedField] of [
    ["surname", "123", "surname"], ["firstName", "", "firstName"], ["secondName", "555", "secondName"],
    ["email", "invalid", "email"], ["phone", "123456789", "phone"], ["phone", "1234567890x", "phone"],
    ["password", "NoNumber!", "password"], ["password", "Password!1234", "password"],
    ["departmentId", "", "department"], ["courseId", "", "course"], ["semester", "5", "semester"],
    ["admissionYear", "2099", "admissionYear"],
  ]) {
    const result = await submit({ [field]: value });
    assert.equal(result.code, 400, field);
    assert.equal(result.data.field, expectedField);
  }
  for (const phone of ["", body.phone]) {
    const result = await submit({ phone });
    assert.equal(result.code, 409);
    assert.equal(result.data.field, "email");
  }
  assert.equal(create.mock.callCount(), 0);
});
