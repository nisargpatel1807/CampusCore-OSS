const { visibleToDivision, divisionAudience } = require("../utils/courseworkAudience");
const workspaceNotification = require("../utils/workspaceNotification");
const router = require("express").Router();
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const { studentSubjects: studentSubjectQuery } = require("../utils/courseworkEnrollment");
const { privatePrefix } = require("../middleware/courseworkUploads");

const User = require("../models/user");
const Subject = require("../models/Subject");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const Attendance = require("../models/Attendance");
const Material = require("../models/Material");
const Quiz = require("../models/Quiz");
const QuizAttempt = require("../models/QuizAttempt");
const ServiceRequest = require("../models/ServiceRequest");
const CalendarEvent = require("../models/CalendarEvent");
const CourseTracker = require("../models/CourseTracker");
const CourseProgress = require("../models/CourseProgress");
const authMiddleware = require("../middleware/authMiddleware");
const Notification = require("../models/Notification");

const uploadDir = path.join(__dirname, "../uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const makeStorage = (coursework = false) =>
  multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
      const safeName = file.originalname
        .replace(/[^a-zA-Z0-9._-]/g, "_")
        .slice(0, 120);
      const prefix = coursework ? privatePrefix + randomUUID() : Date.now();
      cb(null, `${prefix}-${safeName}`);
    },
  });

const photoUpload = multer({
  storage: makeStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      return cb(new Error("Only JPG, PNG and WEBP images are allowed."));
    }
    cb(null, true);
  },
});

const pdfUpload = multer({
  storage: makeStorage(true),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype !== "application/pdf") {
      return cb(new Error("Only PDF files are allowed for assignment submissions."));
    }
    cb(null, true);
  },
});

const publishedAssignments = (student, now = new Date()) => ({
  $and: [divisionAudience(student), { $or: [{ publishDate: { $lte: now } }, { publishDate: null }] }],
});

const getPendingAssignments = async (student, subjectIds) => {
  const assignments = await Assignment.find({ subject: { $in: subjectIds }, ...publishedAssignments(student) })
    .populate("subject", "subjectName subjectCode")
    .sort({ dueDate: 1 })
    .lean();

  const submissions = await Submission.find({ student: student._id }).lean();
  const submittedIds = new Set(submissions.map((s) => String(s.assignment)));

  return assignments.filter((a) => !submittedIds.has(String(a._id)));
};

// GET DASHBOARD DATA
router.get("/dashboard-data", authMiddleware, async (req, res) => {
  try {
    const student = await User.findById(req.user.id).lean();
    if (!student) return res.status(404).json({ message: "Student not found." });
    if (student.role !== "student") return res.status(403).json({ message: "Students only." });

    const matchedSubjects = await studentSubjectQuery(student);
    const subjectIds = matchedSubjects.map((s) => s._id);

    const pendingAssignments = await getPendingAssignments(student, subjectIds);

    const materials = await Material.find({ subject: { $in: subjectIds }, ...divisionAudience(student) })
      .populate("subject", "subjectName subjectCode")
      .populate("uploadedBy", "name")
      .sort({ createdAt: -1 })
      .lean();

    const attendanceRecords = await Attendance.find({
      subject: { $in: subjectIds },
      "records.student": student._id,
    }).lean();

    let totalClasses = 0;
    let attended = 0;
    const breakdownMap = {};

    matchedSubjects.forEach((subject) => {
      breakdownMap[String(subject._id)] = {
        name: subject.subjectName,
        total: 0,
        attended: 0,
      };
    });

    attendanceRecords.forEach((record) => {
      const studentRecord = record.records.find(
        (r) => String(r.student) === String(student._id),
      );
      if (!studentRecord) return;

      totalClasses += 1;
      const subjectKey = String(record.subject);
      if (breakdownMap[subjectKey]) breakdownMap[subjectKey].total += 1;

      if (studentRecord.status === "present") {
        attended += 1;
        if (breakdownMap[subjectKey]) breakdownMap[subjectKey].attended += 1;
      }
    });

    const breakdown = Object.values(breakdownMap).map((item) => {
      const missed = item.total - item.attended;
      const pct = item.total > 0 ? Math.round((item.attended / item.total) * 100) : null;
      return [item.name, item.total, item.attended, missed, pct === null ? "—" : `${pct}%`];
    });

    const overallPct = totalClasses > 0 ? Math.round((attended / totalClasses) * 100) : null;

    return res.status(200).json({
      studentInfo: {
        name: student.name,
        id_no: student.id_no,
        email: student.email,
        role: student.role,
        profilePhoto: student.profilePhoto || "",
        course: student.course || student.department || "General",
        semester: student.semester || 1,
        division: student.division || "",
        year: student.year || "1st Year",
      },
      coursesCount: matchedSubjects.length,
      mySubjects: matchedSubjects,
      pendingCount: pendingAssignments.length,
      pendingAssignments,
      materials,
      attendance: {
        overallPct,
        attended,
        missed: totalClasses - attended,
        total: totalClasses,
        breakdown,
      },
    });
  } catch (err) {
    console.error("Student Dashboard Error:", err);
    res.status(500).json({ message: "Failed to fetch student data." });
  }
});

// GET AVAILABLE QUIZZES FOR CURRENT STUDENT. Never send correct answers/questions here.
router.get("/subjects/:id/workspace", authMiddleware, async (req, res) => {
  if (req.user.role !== "student") return res.status(403).json({ message: "Students only." });
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Subject not found." });
  try {
    const student = await User.findOne({ _id: req.user.id, role: "student", status: { $ne: false } }).lean();
    const subject = (await studentSubjectQuery(student)).find((item) => String(item._id) === req.params.id);
    if (!subject) return res.status(404).json({ message: "Subject not available for your enrollment." });
    const now = new Date();
    const [assignments, attendance] = await Promise.all([
      Assignment.find({
        subject: subject._id,
        ...publishedAssignments(student, now),
      }).select("title description subject dueDate publishDate fileUrl maxMarks").sort({ dueDate: 1, _id: 1 }).lean(),
      Attendance.find({ subject: subject._id, "records.student": student._id })
        .select({ date: 1, records: { $elemMatch: { student: student._id } } }).sort({ date: -1 }).lean(),
    ]);
    const submissions = assignments.length ? await Submission.find({
      student: student._id, assignment: { $in: assignments.map(({ _id }) => _id) },
    }).select("assignment submittedAt isLate evaluation").lean() : [];
    const submitted = new Map(submissions.map((item) => [String(item.assignment), item]));
    res.json({
      assignments: assignments.map((item) => ({ ...item, submission: submitted.get(String(item._id)) || null })),
      attendance: attendance.flatMap((item) => {
        const record = item.records?.[0];
        return record && item.date && ["present", "absent"].includes(record.status)
          ? [{ id: item._id, date: item.date, status: record.status }] : [];
      }),
    });
  } catch (error) {
    console.error("Student subject workspace:", error.name);
    res.status(500).json({ message: "Could not load subject details." });
  }
});

router.get("/quizzes", authMiddleware, async (req, res) => {
  try {
    const student = await User.findById(req.user.id).lean();
    if (!student || student.role !== "student") return res.status(403).json({ message: "Students only." });
    const subjectIds = (await studentSubjectQuery(student)).map((s) => s._id);
    const quizzes = await Quiz.find({ subject: { $in: subjectIds }, ...divisionAudience(student) })
      .select("title subject timeLimitMinutes openDate closeDate dueDate questionCount shuffleQuestions shuffleOptions createdAt")
      .populate("subject", "subjectName subjectCode")
      .sort({ dueDate: 1, createdAt: -1 }).lean();
    const attempts = await QuizAttempt.find({ student: student._id }).lean();
    const map = new Map(attempts.map(a => [String(a.quiz), a]));
    const now = new Date();
    res.json(quizzes.map(quiz => {
      const attempt = map.get(String(quiz._id));
      const close = quiz.closeDate || quiz.dueDate;
      const open = quiz.openDate || quiz.createdAt;
      return { ...quiz, hasAttempted: Boolean(attempt && attempt.status !== "in_progress"),
        hasInProgress: Boolean(attempt && attempt.status === "in_progress"),
        attemptData: attempt ? { score: attempt.score, totalQuestions: attempt.totalQuestions, status: attempt.status } : null,
        isExpired: Boolean((close && new Date(close) <= now) ||
          (attempt?.status === "in_progress" && attempt.expiresAt && attempt.expiresAt <= now)),
        isNotOpen: open ? new Date(open) > now : false,
        isOpen: !(open && new Date(open) > now) && !(close && new Date(close) <= now) &&
          !(attempt?.status === "in_progress" && attempt.expiresAt && attempt.expiresAt <= now) };
    }));
  } catch (err) {
    console.error("Student Quizzes Fetch Error:", err);
    res.status(500).json({ message: "Failed to fetch student quizzes." });
  }
});

// START / RESUME: create the randomized question and option order once on the server.
router.post("/quizzes/:id/start", authMiddleware, async (req, res) => {
  try {
    const student = await User.findById(req.user.id).lean();
    if (!student || student.role !== "student") return res.status(403).json({ message: "Students only." });
    const quiz = await Quiz.findById(req.params.id).lean();
    if (!quiz) return res.status(404).json({ message: "Quiz not found." });
    const subjectIds = (await studentSubjectQuery(student)).map(s => String(s._id));
    if (!visibleToDivision(quiz, student) || !subjectIds.includes(String(quiz.subject))) return res.status(403).json({ message: "You are not enrolled for this quiz subject." });
    const now = new Date();
    const opens = quiz.openDate || quiz.createdAt;
    const closes = quiz.closeDate || quiz.dueDate;
    if (opens && new Date(opens) > now) return res.status(400).json({ message: "This quiz is not open yet." });
    if (closes && new Date(closes) <= now) return res.status(400).json({ message: "This quiz is already closed." });

    let attempt = await QuizAttempt.findOne({ quiz: quiz._id, student: student._id });
    if (attempt && attempt.status !== "in_progress") return res.status(409).json({ message: "You have already submitted this quiz." });
    if (!attempt) {
      let questionOrder = quiz.questions.map((_, i) => i);
      if (quiz.shuffleQuestions !== false) questionOrder.sort(() => Math.random() - 0.5);
      const count = Number(quiz.questionCount) > 0 ? Math.min(Number(quiz.questionCount), questionOrder.length) : questionOrder.length;
      questionOrder = questionOrder.slice(0, count);
      const optionOrders = quiz.questions.map(() => {
        const order = [0, 1, 2, 3];
        if (quiz.shuffleOptions !== false) order.sort(() => Math.random() - 0.5);
        return order;
      });
      const startedAt = now;
      try {
        attempt = await QuizAttempt.create({ quiz: quiz._id, student: student._id, status: "in_progress", score: 0,
          totalQuestions: questionOrder.length, answers: [], questionOrder, optionOrders, startedAt,
          expiresAt: new Date(Math.min(startedAt.getTime() + Number(quiz.timeLimitMinutes || 10) * 60000,
            closes ? new Date(closes).getTime() : Infinity)), submittedAt: null });
      } catch (error) {
        if (error.code !== 11000) throw error;
        attempt = await QuizAttempt.findOne({ quiz: quiz._id, student: student._id });
        if (!attempt || attempt.status !== "in_progress") return res.status(409).json({ message: "You have already submitted this quiz." });
      }
    }
    const deadline = Math.min(attempt.expiresAt?.getTime() ?? 0, closes ? new Date(closes).getTime() : Infinity);
    if (deadline <= Date.now()) return res.status(409).json({ message: "Your quiz attempt has expired." });
    const questions = attempt.questionOrder.map(originalIndex => {
      const q = quiz.questions[originalIndex];
      const optionOrder = attempt.optionOrders[originalIndex] || [0,1,2,3];
      return { questionText: q.questionText, options: optionOrder.map(i => q.options[i]) };
    });
    res.json({ quizId: String(quiz._id), title: quiz.title, questions, timeLimitMinutes: quiz.timeLimitMinutes,
      remainingSeconds: Math.max(0, (deadline - Date.now()) / 1000) });
  } catch (err) {
    console.error("Quiz Start Error:", err);
    res.status(500).json({ message: "Failed to start quiz." });
  }
});

// Evaluate only against the saved server-side mapping; client never receives answer keys.
router.post("/quizzes/:id/submit", authMiddleware, async (req, res) => {
  try {
    const student = await User.findById(req.user.id).lean();
    if (!student || student.role !== "student") return res.status(403).json({ message: "Students only." });
    const quiz = await Quiz.findById(req.params.id).lean();
    if (!quiz) return res.status(404).json({ message: "Quiz not found." });
    const subjectIds = (await studentSubjectQuery(student)).map(s => String(s._id));
    if (!visibleToDivision(quiz, student) || !subjectIds.includes(String(quiz.subject))) return res.status(403).json({ message: "You are not enrolled for this quiz subject." });
    const attempt = await QuizAttempt.findOne({ quiz: quiz._id, student: student._id });
    if (!attempt) return res.status(400).json({ message: "Please start the quiz first." });
    if (attempt.status !== "in_progress") return res.status(409).json({ message: "You have already submitted this quiz." });
    const now = new Date();
    const closes = quiz.closeDate || quiz.dueDate;
    if (!attempt.expiresAt || attempt.expiresAt <= now || (closes && new Date(closes) <= now)) {
      return res.status(409).json({ message: "Your quiz attempt has expired." });
    }
    const { userAnswers, reason = "normal" } = req.body;
    const order = attempt.questionOrder || [];
    if (!Array.isArray(userAnswers) || userAnswers.length !== order.length || !userAnswers.every(a => Number.isInteger(a) && a >= -1 && a <= 3))
      return res.status(400).json({ message: "Invalid quiz answer data." });
    let score = 0;
    order.forEach((originalQuestionIndex, displayedIndex) => {
      const displayedAnswer = userAnswers[displayedIndex];
      if (displayedAnswer < 0) return;
      const originalOptionIndex = (attempt.optionOrders[originalQuestionIndex] || [0,1,2,3])[displayedAnswer];
      if (originalOptionIndex === quiz.questions[originalQuestionIndex].correctAnswer) score += 1;
    });
    const submissionReason = reason === "tab_switch" ? reason : "normal";
    const result = await QuizAttempt.updateOne(
      { _id: attempt._id, status: "in_progress", expiresAt: { $gt: now } },
      { $set: { score, totalQuestions: order.length, answers: userAnswers, status: "submitted", submissionReason, submittedAt: now } }
    );
    if (!result.modifiedCount) return res.status(409).json({ message: "This quiz attempt is no longer available." });
    await workspaceNotification({ event: "quiz-result:" + quiz._id, recipient: student._id, recipientRole: "student", type: "QUIZ_RESULT", title: "Quiz result available", message: "Your quiz result is available in your quiz history.", link: "/student/dashboard?open=subjects&subjectId=" + quiz.subject + "&subjectTab=Quizzes" });
    res.status(201).json({ message: `Quiz submitted successfully! Score: ${score}/${order.length}`, attempt: { score, totalQuestions: order.length, submissionReason } });
  } catch (err) {
    console.error("Quiz Submit Error:", err);
    res.status(500).json({ message: "Failed to evaluate and submit quiz." });
  }
});

async function authorizeAssignmentSubmission(req, res, next) {
  if (req.user.role !== "student") return res.status(403).json({ message: "Students only." });
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Assignment not found." });
  const [student, assignment] = await Promise.all([
    User.findOne({ _id: req.user.id, role: "student", status: { $ne: false } }).lean(),
    Assignment.findById(req.params.id).lean(),
  ]);
  if (!student) return res.status(403).json({ message: "Active student account required." });
  if (!assignment || new Date(assignment.publishDate) > new Date()) return res.status(404).json({ message: "Assignment not found." });
  if (!visibleToDivision(assignment, student) || !(await studentSubjectQuery(student)).some((subject) => String(subject._id) === String(assignment.subject))) {
    return res.status(403).json({ message: "You are not enrolled in this assignment subject." });
  }
  req.coursework = { student, assignment };
  next();
}

// SUBMIT ASSIGNMENT PDF
router.post("/assignments/:id/submit", authMiddleware, authorizeAssignmentSubmission, pdfUpload.single("file"), async (req, res) => {
  try {
    const { student, assignment } = req.coursework;
    if (!req.file) return res.status(400).json({ message: "Please attach a solution PDF document." });

    const notes = String(req.body.notes || "").trim();
    if (notes.length > 1000) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ message: "Submission notes cannot exceed 1000 characters." });
    }

    const existing = await Submission.findOne({
      assignment: assignment._id,
      student: student._id,
    });
    if (existing) {
      fs.unlinkSync(req.file.path);
      return res.status(409).json({ message: "You have already submitted this assignment." });
    }

    const isLate = assignment.dueDate ? new Date() > new Date(assignment.dueDate) : false;
    const fileUrl = `/uploads/${req.file.filename}`;

    const submission = await Submission.create({
      assignment: assignment._id,
      student: student._id,
      fileUrl,
      notes,
      submittedAt: new Date(),
      isLate,
    });

    await workspaceNotification({ event: "assignment-submission:" + submission._id, recipient: assignment.teacher, recipientRole: "teacher", type: "ASSIGNMENT_SUBMISSION", title: "Assignment submitted", message: "A submission is available for " + assignment.title + ".", link: "/teacher/dashboard?open=submissions&assignmentId=" + assignment._id });
    res.status(201).json({
      message: isLate
        ? "Assignment submitted successfully. Note: this submission was after the due date."
        : "Assignment turned in successfully! 🎉",
      submission,
      isLate,
    });
  } catch (err) {
    if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    if (err.code === 11000) return res.status(409).json({ message: "You have already submitted this assignment." });
    console.error("Assignment Submission Error:", err);
    res.status(500).json({ message: "Failed to submit assignment." });
  }
});

// GET STUDENT SERVICE REQUESTS
router.get("/service-requests", authMiddleware, async (req, res) => {
  try {
    const requests = await ServiceRequest.find({ student: req.user.id })
      .populate("assignedStaff", "name email mobile department active")
      .sort({ createdAt: -1 })
      .lean();
    res.status(200).json(requests || []);
  } catch (err) {
    console.error("Fetch Student Helpdesk:", err);
    res.status(500).json({ message: "Failed to load requests." });
  }
});

// SUBMIT SERVICE REQUEST
router.post("/service-requests", authMiddleware, photoUpload.array("photos", 3), async (req, res) => {
  try {
    const student = await User.findById(req.user.id).lean();
    if (!student || student.role !== "student") {
      if (req.files?.length) req.files.forEach((file) => { if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path); });
      return res.status(403).json({ message: "Students only." });
    }

    const allowedCategories = [
      "Projector Issue", "Computer Breakdown", "Fan / AC Problem",
      "Classroom Light", "Washroom Maintenance", "Wi-Fi Connectivity",
    ];
    const category = String(req.body.category || "").trim();
    const location = String(req.body.location || "").trim();
    const description = String(req.body.description || "").trim();
    const confirmGenuine = String(req.body.confirmGenuine || "false") === "true";

    if (!allowedCategories.includes(category)) {
      if (req.files?.length) req.files.forEach((file) => { if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path); });
      return res.status(400).json({ message: "Please select a valid complaint category." });
    }
    if (location.length < 2 || location.length > 100) {
      if (req.files?.length) req.files.forEach((file) => { if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path); });
      return res.status(400).json({ message: "Location must be between 2 and 100 characters." });
    }
    if (description.length < 10 || description.length > 1000) {
      if (req.files?.length) req.files.forEach((file) => { if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path); });
      return res.status(400).json({ message: "Description must be between 10 and 1000 characters." });
    }
    if (!confirmGenuine) {
      if (req.files?.length) req.files.forEach((file) => { if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path); });
      return res.status(400).json({ message: "Please confirm that this complaint is genuine before submitting." });
    }

    for (const file of req.files || []) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
        if (req.files?.length) req.files.forEach((f) => { if (f?.path && fs.existsSync(f.path)) fs.unlinkSync(f.path); });
        return res.status(400).json({ message: "Complaint photos must be JPG, PNG or WEBP." });
      }
      if (file.size > 5 * 1024 * 1024) {
        if (req.files?.length) req.files.forEach((f) => { if (f?.path && fs.existsSync(f.path)) fs.unlinkSync(f.path); });
        return res.status(400).json({ message: "Each complaint photo must be 5 MB or smaller." });
      }
    }

    // No daily request limit. Keep the existing anti-spam duplicate protection.
    const duplicate = await ServiceRequest.findOne({
      student: student._id,
      category,
      location,
      status: { $in: ["Pending Review", "Assigned", "In Progress", "Awaiting Verification"] },
    }).lean();
    if (duplicate) {
      if (req.files?.length) req.files.forEach((file) => { if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path); });
      return res.status(409).json({ message: "You already have an active complaint for the same issue and location." });
    }

    const photoUrls = (req.files || []).map((file) => `/uploads/${file.filename}`);
    const request = await ServiceRequest.create({
      student: student._id,
      category,
      location,
      description,
      photoUrl: photoUrls[0] || "",
      photoUrls,
      status: "Pending Review",
      history: [{
        action: "Request submitted",
        fromStatus: "",
        toStatus: "Pending Review",
        actorType: "student",
        actorName: student.name,
        note: "Student submitted a helpdesk request.",
      }],
    });

    const admins = await User.find({ role: "admin", status: true }).select("_id").lean();
    if (admins.length) {
      await Notification.insertMany(admins.map((admin) => ({
        recipient: admin._id,
        recipientRole: "admin",
        type: "HELPDESK",
        title: "New Helpdesk Request",
        message: `${student.name} submitted a ${category} request for ${location}.`,
        link: `/admin/dashboard?open=helpdesk&ticketId=${request._id}`,
      })));
    }

    res.status(201).json({ message: "Complaint registered successfully. 🛠️", request });
  } catch (err) {
    if (req.files?.length) req.files.forEach((file) => { if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path); });
    console.error("Service Request Error:", err);
    res.status(500).json({ message: err.message || "Failed to submit service request." });
  }
});

// GET RELEVANT CALENDAR EVENTS + AUTOMATIC ASSIGNMENT / QUIZ DATES
router.get("/calendar-events", authMiddleware, async (req, res) => {
  try {
    const student = await User.findById(req.user.id).lean();
    if (!student || student.role !== "student") return res.status(403).json({ message: "Students only." });
    const matchedSubjects = await studentSubjectQuery(student);
    const subjectIds = matchedSubjects.map(s=>s._id);
    const [adminEvents, assignments, quizzes] = await Promise.all([
      CalendarEvent.find({ $or:[{targetRoles:{ $in:["student"] }},{targetRoles:{ $exists:false }}], $and:[{ $or:[{targetCourse:"ALL"},{targetCourse:student.course},{targetCourse:student.department}] },{ $or:[{targetSemester:0},{targetSemester:student.semester||1}] }] }).sort({date:1}).lean(),
      Assignment.find({ subject: { $in: subjectIds }, ...publishedAssignments(student) }).populate("subject","subjectName subjectCode").lean(),
      Quiz.find({ subject: { $in: subjectIds }, ...divisionAudience(student) }).populate("subject","subjectName subjectCode").lean(),
    ]);
    const events=[];
    for(const a of assignments){
      events.push({
        _id:`assignment-open-${a._id}`,
        date:a.publishDate||a.createdAt,
        title:a.title,
        category:"Assignment Open",
        subject:a.subject,
        color:"#38BDF8",
      });
      events.push({
        _id:`assignment-close-${a._id}`,
        date:a.dueDate,
        title:a.title,
        category:"Assignment Deadline",
        subject:a.subject,
        color:"#0EA5E9",
      });
    }
    for(const q of quizzes){
      const open=q.openDate||q.createdAt, close=q.closeDate||q.dueDate;
      events.push({
        _id:`quiz-open-${q._id}`,
        date:open,
        title:q.title,
        category:"Quiz Open",
        subject:q.subject,
        color:"#DB2777",
      });
      if(close) events.push({
        _id:`quiz-close-${q._id}`,
        date:close,
        title:q.title,
        category:"Quiz Close",
        subject:q.subject,
        color:"#EC4899",
      });
    }
    for(const e of adminEvents){
      events.push({ ...e, color: e.color || ({
        "Holiday":"#16A34A",
        "Internal Exam":"#DC2626",
        "External Exam":"#EA580C",
        "Event":"#2563EB",
        "Seminar":"#7C3AED",
        "Sports Event":"#9333EA",
        "Hackathon":"#0891B2",
        "Workshop":"#CA8A04",
        "Assignment Deadline":"#0EA5E9",
        "Quiz":"#DB2777",
        "General Event":"#2563EB",
        "Other":"#64748B",
      }[e.category] || "#3B82F6") });
    }
    events.sort((a,b)=>new Date(a.date)-new Date(b.date));
    res.status(200).json(events);
  } catch (err) { console.error("Fetch Student Calendar Error:", err); res.status(500).json({ message: "Failed to load calendar events." }); }
});

// GET COURSE TRACKER STRUCTURE + STUDENT PROGRESS
router.get("/course-tracker", authMiddleware, async (req, res) => {
  try {
    const student = await User.findById(req.user.id).lean();
    if (!student || student.role !== "student") {
      return res.status(403).json({ message: "Students only." });
    }

    const subjects = await studentSubjectQuery(student);
    const subjectIds = subjects.map((s) => s._id);
    const trackers = await CourseTracker.find({ subject: { $in: subjectIds }, published: true })
      .populate("subject", "subjectName subjectCode")
      .lean();

    const result = trackers.map((tracker) => ({
      subject: tracker.subject,
      units: tracker.units || [],
      completedSubUnits: tracker.completedSubUnits || [],
    }));

    res.status(200).json(result);
  } catch (err) {
    console.error("Course Tracker Fetch Error:", err);
    res.status(500).json({ message: "Failed to load course tracker." });
  }
});

// STUDENTS ONLY VIEW FACULTY-MARKED SYLLABUS PROGRESS.
router.put("/course-tracker/:subjectId/progress", authMiddleware, async (req, res) => {
  return res.status(403).json({ message: "Syllabus progress is controlled by faculty." });
});

module.exports = router;
