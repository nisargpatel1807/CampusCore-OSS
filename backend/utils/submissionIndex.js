const Submission = require("../models/Submission");

async function ensureSubmissionIndexes(model = Submission) {
  const [existing] = await model.aggregate([
    { $group: { _id: { assignment: "$assignment", student: "$student" }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 1 },
    { $project: { _id: 0, count: 1 } },
  ]);
  if (existing) {
    throw new Error("Assignment submission index blocked by existing duplicates. Review records before rollout.");
  }
  await model.createIndexes();
}

module.exports = ensureSubmissionIndexes;
