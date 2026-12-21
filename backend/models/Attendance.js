const mongoose = require("mongoose");

const attendanceSchema = new mongoose.Schema({
  subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  date: { type: Date, default: Date.now },
  correctionLocked: { type: Boolean, default: false },
  correctionHistory: [{
    student: mongoose.Schema.Types.ObjectId,
    editor: mongoose.Schema.Types.ObjectId,
    role: String,
    action: String,
    previous: String,
    updated: String,
    reason: String,
    at: Date,
  }],
  records: [
    {
      student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
      status: { type: String, enum: ["present", "absent"], required: true }
    }
  ]
}, { timestamps: true });

module.exports = mongoose.model("Attendance", attendanceSchema);
