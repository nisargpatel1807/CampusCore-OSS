const { createHash } = require("node:crypto");
const AuthAttempt = require("../models/AuthAttempt");

module.exports = async function reserveAttempt(scope, identity, limit, windowMs) {
  const windowEnd = (Math.floor(Date.now() / windowMs) + 1) * windowMs;
  const _id = createHash("sha256").update(JSON.stringify([scope, identity, windowEnd])).digest("hex");
  const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(windowEnd) } };
  let row;
  try {
    row = await AuthAttempt.findOneAndUpdate({ _id }, update, { upsert: true, new: true, setDefaultsOnInsert: false });
  } catch (error) {
    if (error.code !== 11000) throw error;
    row = await AuthAttempt.findOneAndUpdate({ _id }, update, { new: true });
  }
  if (row.count > limit) {
    throw Object.assign(new Error("Too many attempts. Please try again later."), {
      status: 429, retryAfter: Math.max(1, Math.ceil((windowEnd - Date.now()) / 1000)),
    });
  }
  return _id;
};