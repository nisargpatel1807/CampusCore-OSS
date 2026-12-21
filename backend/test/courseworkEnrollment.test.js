const test = require("node:test");
const assert = require("node:assert/strict");
const { matchesEnrollment } = require("../utils/courseworkEnrollment");

const course = {
  _id: "507f1f77bcf86cd799439011",
  courseName: "Applied Computing",
  courseCode: "AC",
  department: "507f1f77bcf86cd799439012",
};
const subject = { course, semester: 2, divisions: ["A"] };
const student = { course: course.courseName, departmentId: course.department, semester: 2, division: "A" };

test("accepts the canonical course ID, exact name or code for an allocated division", () => {
  for (const designation of [course._id, course.courseName, " ac "]) {
    assert.equal(matchesEnrollment({ ...student, course: designation }, subject), true);
  }
});

test("does not authorize based on similar course names or a matching department label", () => {
  assert.equal(matchesEnrollment({ ...student, course: "AC Advanced" }, subject), false);
  assert.equal(matchesEnrollment({ ...student, course: "Other", department: "Applied Computing" }, subject), false);
});

test("enforces department identity, semester and restricted division", () => {
  for (const change of [{ departmentId: "507f1f77bcf86cd799439013" }, { semester: 3 }, { division: "B" }, { division: "" }]) {
    assert.equal(matchesEnrollment({ ...student, ...change }, subject), false);
  }
  assert.equal(matchesEnrollment({ ...student, division: "" }, { ...subject, divisions: [] }), true);
});

