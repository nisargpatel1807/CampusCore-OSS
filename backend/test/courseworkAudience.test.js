const assert = require("node:assert/strict");
const test = require("node:test");
const { matchesEnrollment } = require("../utils/courseworkEnrollment");
const { divisionAudience, publicationDivisions, visibleToDivision } = require("../utils/courseworkAudience");

const course = { _id: "course-1", courseName: "Master of Computer Applications", courseCode: "MCA" };
const subject = { course, semester: 2, divisions: ["A", "B"] };
const student = { course: "MCA", semester: 2, division: "A" };

test("all three publication types can target an authorized subset without crossing course, semester or division", () => {
  const publication = { divisions: publicationDivisions([" a ", "A"], subject) };
  const allowed = (account) => matchesEnrollment(account, subject) && visibleToDivision(publication, account);
  assert.deepEqual(publication.divisions, ["A"]);
  assert.equal(allowed(student), true);
  assert.equal(allowed({ ...student, semester: 1 }), false);
  assert.equal(allowed({ ...student, division: "B" }), false);
  assert.equal(allowed({ ...student, course: "BCA" }), false);
  assert.deepEqual(publicationDivisions(undefined, subject), ["A", "B"]);
  assert.throws(() => publicationDivisions(["B"], { ...subject, divisions: ["A"] }), { status: 403 });
  assert.throws(() => publicationDivisions(["C"], subject), { status: 403 });
});
test("legacy records retain subject-scoped access and new records share the same read predicate", () => {
  assert.equal(visibleToDivision({}, student), true);
  assert.equal(visibleToDivision({ divisions: [] }, student), true);
  assert.equal(visibleToDivision({ divisions: ["B"] }, student), false);
  assert.deepEqual(divisionAudience(student).$or, [
    { divisions: { $exists: false } }, { divisions: { $size: 0 } }, { divisions: "A" },
  ]);
});
