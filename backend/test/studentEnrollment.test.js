const assert = require("node:assert/strict");
const test = require("node:test");
const { enrollmentPrefix, findAccount, currentAdmissionYear } = require("../utils/studentEnrollment");
const User = require("../models/user");

test("enrollment prefixes use admission year and a canonical alphanumeric course code", () => {
  assert.equal(enrollmentPrefix("2026", "MCA"), "2026MCA");
  assert.equal(enrollmentPrefix(currentAdmissionYear(), "NEW42"), currentAdmissionYear() + "NEW42");
  for (const year of [undefined, "", "26", "2026.0", "3000"]) {
    assert.throws(() => enrollmentPrefix(year, "MCA"), { status: 400 });
  }
  for (const code of ["M-CA", "M_CA", "mca", "MBA ", "M"]) {
    assert.throws(() => enrollmentPrefix(2026, code), { status: 409 });
  }
});

test("admission year rolls over at local midnight in Kolkata", () => {
  for (const year of [2026, 2027, 2028]) {
    assert.equal(currentAdmissionYear(new Date(`${year}-12-31T18:29:59.999Z`)), year);
    assert.equal(currentAdmissionYear(new Date(`${year}-12-31T18:30:00.000Z`)), year + 1);
  }
  assert.throws(() => enrollmentPrefix(currentAdmissionYear() + 1, "NEW42"), { status: 400 });
});

test("student aliases match case-insensitively and ambiguous identities fail closed", async (t) => {
  const student = { id_no: "2026MCA0001", legacyStudentId: "STU001", status: true, email: "qa@example.invalid" };
  let records = [student];
  t.mock.method(User, "find", (query) => {
    assert.equal(query.role, "student");
    assert.equal(query.$or[1].legacyStudentId.test("STU001"), true);
    return { limit: async () => records };
  });
  assert.equal(await findAccount("stu001", "student", { email: student.email, status: true }), student);
  assert.equal(await findAccount("stu001", "student", { email: "other@example.invalid" }), null);
  records = [student, { ...student }];
  assert.equal(await findAccount("stu001", "student"), null);
  assert.equal(await findAccount("stu.*", "student"), null);
});
