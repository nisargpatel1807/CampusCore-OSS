const mongoose = require("mongoose");
const User = require("../models/user");

// Lock both participant documents before the first overlap read. MongoDB's
// transaction retry then rechecks availability after a competing writer commits.
function withBookingTransaction(studentId, teacherId, work) {
  return mongoose.connection.transaction(async (session) => {
    for (const id of [studentId, teacherId].sort((a, b) => String(a).localeCompare(String(b)))) {
      const lock = await User.updateOne(
        { _id: id },
        { $inc: { __v: 1 } },
        { session, timestamps: false }
      );
      if (lock.matchedCount !== 1) throw new Error("Counseling participant no longer exists.");
    }
    return work(session);
  });
}

module.exports = withBookingTransaction;
