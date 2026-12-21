const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");
const User = require("../models/user");
const withBookingTransaction = require("../utils/counselingBookingTransaction");

test("counseling locks both participants in stable order before checking availability", async (t) => {
  const operations = [];
  const session = {};
  t.mock.method(mongoose.connection, "transaction", async (work) => work(session));
  t.mock.method(User, "updateOne", async (filter, update, options) => {
    assert.equal(options.session, session);
    assert.deepEqual(update, { $inc: { __v: 1 } });
    operations.push(filter._id);
    return { matchedCount: 1 };
  });
  await withBookingTransaction("z-student", "a-teacher", async (activeSession) => {
    assert.equal(activeSession, session);
    operations.push("booking");
  });
  assert.deepEqual(operations, ["a-teacher", "z-student", "booking"]);
});

test("a missing participant aborts before checking or inserting a booking", async (t) => {
  t.mock.method(mongoose.connection, "transaction", async (work) => work({}));
  t.mock.method(User, "updateOne", async () => ({ matchedCount: 0 }));
  await assert.rejects(
    withBookingTransaction("student", "teacher", () => assert.fail("Booking should not run")),
    /participant no longer exists/
  );
});

