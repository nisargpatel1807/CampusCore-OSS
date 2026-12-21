const assert = require("node:assert/strict");
const test = require("node:test");
const router = require("../routes/student");
const User = require("../models/user");
const Course = require("../models/course.JS");
const Subject = require("../models/Subject");
const Quiz = require("../models/Quiz");
const QuizAttempt = require("../models/QuizAttempt");
const Submission = require("../models/Submission");

const handler = router.stack.find(({ route }) => route?.path === "/quizzes/:id/submit").route.stack.at(-1).handle;
function setup(t, { expiry, closeDate, modifiedCount = 1 }) {
  const course = { _id: "course", courseName: "Computing" };
  t.mock.method(User, "findById", () => ({ lean: async () => ({ _id: "student", role: "student", course: "Computing", semester: 1 }) }));
  t.mock.method(Course, "find", () => ({ collation: () => ({ select: () => ({ limit: () => ({ lean: async () => [course] }) }) }) }));
  t.mock.method(Subject, "find", () => ({
    populate: function () { return this; },
    sort: () => ({ lean: async () => [{ _id: "subject", course, semester: 1 }] }),
  }));
  t.mock.method(Quiz, "findById", () => ({ lean: async () => ({ subject: "subject", closeDate, questions: [{ correctAnswer: 0 }] }) }));
  t.mock.method(QuizAttempt, "findOne", async () => ({
    _id: "attempt", status: "in_progress", expiresAt: expiry, questionOrder: [0], optionOrders: [[0, 1, 2, 3]],
  }));
  return t.mock.method(QuizAttempt, "updateOne", async () => ({ modifiedCount }));
}

async function submit() {
  const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  await handler({ user: { id: "student" }, params: { id: "quiz" }, body: { userAnswers: [0], reason: "timeout" } }, res);
  return res;
}

test("quiz submission rejects an expired attempt without a write", async (t) => {
  const write = setup(t, { expiry: new Date(Date.now() - 1000) });
  assert.equal((await submit()).code, 409);
  assert.equal(write.mock.callCount(), 0);
});

test("quiz submission rejects a closed schedule even if the saved attempt has time", async (t) => {
  const write = setup(t, { expiry: new Date(Date.now() + 60000), closeDate: new Date(Date.now() - 1000) });
  assert.equal((await submit()).code, 409);
  assert.equal(write.mock.callCount(), 0);
});

test("valid quiz submission conditionally updates the in-progress attempt and scores once", async (t) => {
  const write = setup(t, { expiry: new Date(Date.now() + 60000) });
  const result = await submit();
  const [filter, update] = write.mock.calls[0].arguments;
  assert.equal(filter.status, "in_progress");
  assert(filter.expiresAt.$gt instanceof Date);
  assert.equal(update.$set.status, "submitted");
  assert.deepEqual(result.body.attempt, { score: 1, totalQuestions: 1, submissionReason: "normal" });
  assert.equal(result.code, 201);
});

test("a competing quiz finalization returns a conflict", async (t) => {
  setup(t, { expiry: new Date(Date.now() + 60000), modifiedCount: 0 });
  assert.equal((await submit()).code, 409);
});

test("assignment submission declares a unique assignment and student index", () => {
  assert(Submission.schema.indexes().some(([keys, options]) => keys.assignment === 1 && keys.student === 1 && options.unique));
});

const ensureSubmissionIndexes = require("../utils/submissionIndex");

test("assignment index preflight refuses existing duplicate records", async () => {
  const model = {
    aggregate: async () => [{ count: 2 }],
    createIndexes: async () => assert.fail("Index creation must be skipped"),
  };
  await assert.rejects(ensureSubmissionIndexes(model), /existing duplicates/);
});

test("assignment index preflight awaits index creation on clean data", async () => {
  let created = false;
  await ensureSubmissionIndexes({
    aggregate: async () => [],
    createIndexes: async () => { created = true; },
  });
  assert.equal(created, true);
});
