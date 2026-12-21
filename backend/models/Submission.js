const mongoose = require("mongoose");
const submissionSchema = new mongoose.Schema(
  {
    assignment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Assignment",
      required: true,
      index: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    fileUrl: { type: String, required: true },
    notes: { type: String, default: "", maxlength: 1000 },
    evaluation: {
      marks: { type: Number, min: 0, max: 1000 },
      maxMarks: { type: Number, min: 1, max: 1000 },
      feedback: { type: String, maxlength: 1500 },
      evaluatedAt: Date,
    },
    isLate: { type: Boolean, default: false },
    submittedAt: { type: Date, default: Date.now },
  },
  { timestamps: true, autoIndex: false }
);


submissionSchema.index({ assignment: 1, student: 1 }, { unique: true });

module.exports =
  mongoose.models.Submission || mongoose.model("Submission", submissionSchema);
