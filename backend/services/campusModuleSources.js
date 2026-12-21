const { Types } = require("mongoose");
const User = require("../models/user");
const Subject = require("../models/Subject");
const Department = require("../models/Department");
const Division = require("../models/Division");
const Course = require("../models/course.JS");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const Quiz = require("../models/Quiz");
const QuizAttempt = require("../models/QuizAttempt");
const Material = require("../models/Material");
const Notification = require("../models/Notification");
const CalendarEvent = require("../models/CalendarEvent");
const Notice = require("../models/Notice");
const FeePayment = require("../models/FeePayment");
const ServiceRequest = require("../models/ServiceRequest");
const Classroom = require("../models/Classroom");
const StudyPlan = require("../models/StudyPlan");
const Reward = require("../models/Reward");
const Result = require("../models/Result");
const { studentSubjects, matchesEnrollment } = require("../utils/courseworkEnrollment");
const { divisionAudience, visibleToDivision } = require("../utils/courseworkAudience");
const { campusDay, loadWorkspaceWeek } = require("../routes/timetable");
const { shiftDate } = require("./campusIntents");

const text = (value, max = 160) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const date = (value) => {
  if (!value) return undefined;
  const instant = new Date(value);
  return Number.isFinite(+instant) ? campusDay(instant) : undefined;
};
const localTime = (value) => {
  const instant = new Date(value);
  return value && Number.isFinite(+instant) ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(instant) : undefined;
};
const start = (day) => new Date(day + "T00:00:00+05:30");
const range = (window) => ({ $gte: start(window.start), $lt: start(shiftDate(window.end, 1)) });
const read = (model, filter, fields, sort, limit = 12) => model.find(filter).select(fields).sort(sort).limit(limit).maxTimeMS(4500).lean();
const count = (model, filter) => model.countDocuments(filter).maxTimeMS(4500);
const section = (key, module, summary, items, total = items.length) => ({ key, module, summary, items, count: total });
const catalogLabels = {
  calendar: "Calendar", notifications: "Notifications", notices: "Notices", timetable: "Timetable",
  assignments: "Assignments", feedback: "Assignments", attempts: "Quizzes", academic: "Academic Structure",
  materials: "Study Materials", receipts: "Fees", rewards: "Rewards", studyplan: "Study Planner",
  faculty: "Faculty", subjects: "Subjects", reports: "Reports", tickets: "Helpdesk", results: "Results",
};
function scopedLoaders(identity) {
  const id = new Types.ObjectId(identity.id);
  let personPromise;
  let subjectsPromise;
  const user = () => personPromise ??= User.findById(id).select("role status course department departmentId semester division").maxTimeMS(4500).lean().exec();
  const subjects = () => subjectsPromise ??= identity.role === "student"
    ? user().then(studentSubjects)
    : Subject.find({ teacher: id }).select("subjectName subjectCode course semester divisions")
      .populate("course", "courseName courseCode department").maxTimeMS(4500).lean().exec();
  async function coursework() {
    const rows = await subjects();
    const subject = { $in: rows.map((row) => row._id) };
    return identity.role === "teacher" ? { teacher: id, subject } : { subject, ...divisionAudience(await user()) };
  }
  return { user, subjects, coursework, id };
}

const visibleRoles = (role) => ({ $or: [{ targetRoles: role }, { targetRoles: { $exists: false } }] });
async function calendarAudience(role, access) {
  if (role === "admin") return {};
  if (role === "student") {
    const student = await access.user();
    return {
      ...visibleRoles(role),
      targetCourse: { $in: ["ALL", student.course, student.department].filter(Boolean) },
      targetSemester: { $in: [0, Number(student.semester || 1)] },
    };
  }
  const subjects = await access.subjects();
  return {
    ...visibleRoles(role),
    $and: [{ $or: [
      { targetCourse: "ALL", targetSemester: { $in: [0, ...new Set(subjects.map((row) => row.semester))] } },
      ...subjects.map((row) => ({
        targetCourse: { $in: [row.course?.courseName, row.course?.courseCode].filter(Boolean) },
        targetSemester: { $in: [0, row.semester] },
      })),
    ] }],
  };
}

async function calendar({ identity, access, window, intent }) {
  const dates = range(window);
  const filter = { ...await calendarAudience(identity.role, access), date: dates };
  if (intent.holidays) filter.category = "Holiday";
  const [events, eventCount] = await Promise.all([
    read(CalendarEvent, filter, "title date category customCategory", { date: 1, _id: 1 }, 24),
    count(CalendarEvent, filter),
  ]);
  const eventsList = events.map((event) => ({
    title: text(event.title), date: date(event.date), category: text(event.customCategory || event.category),
  }));
  let courseworkCount = 0;
  if (!intent.holidays && identity.role !== "admin") {
    const scope = await access.coursework();
    const deadlines = { ...scope, dueDate: dates };
    const quizDates = { ...scope, closeDate: dates };
    const [assignments, quizzes, assignmentCount, quizCount] = await Promise.all([
      read(Assignment, deadlines, "title dueDate", { dueDate: 1 }, 12),
      read(Quiz, quizDates, "title closeDate", { closeDate: 1 }, 12),
      count(Assignment, deadlines),
      count(Quiz, quizDates),
    ]);
    eventsList.push(...assignments.map((row) => ({ title: text(row.title), date: date(row.dueDate), category: "Assignment Deadline" })));
    eventsList.push(...quizzes.map((row) => ({ title: text(row.title), date: date(row.closeDate), category: "Quiz Deadline" })));
    courseworkCount = assignmentCount + quizCount;
  }
  eventsList.sort((a, b) => a.date.localeCompare(b.date));
  return section("calendar", "Calendar", (eventCount + courseworkCount) + (intent.holidays ? " holidays " : " calendar items ") + window.label, eventsList.slice(0, 24), eventCount + courseworkCount);
}

async function timetable({ identity, window, intent, now, today }) {
  const effective = [];
  for (let day = window.start; day <= window.end; day = shiftDate(day, 7)) {
    const { week } = await loadWorkspaceWeek(identity, day);
    for (const group of week) if (group.date >= window.start && group.date <= window.end && !effective.some((item) => item.date === group.date)) effective.push(group);
    if (week.at(-1)?.date < window.end && shiftDate(day, 7) > window.end) {
      const tail = await loadWorkspaceWeek(identity, window.end);
      effective.push(...tail.week.filter((group) => group.date >= window.start && group.date <= window.end));
    }
  }
  const items = effective.flatMap((day) => day.entries.filter((entry) => entry.type !== "Break").map((entry) => ({
    title: text(entry.subject?.subjectName || entry.type), date: day.date, start: entry.startTime,
    end: entry.endTime, room: text(entry.room?.roomCode), division: entry.division, status: entry.cancelled ? "Cancelled" : "Scheduled",
  })));
  if (intent.nextClass) {
    const upcoming = items.find((row) => row.status === "Scheduled" && (row.date > today || row.date === today && row.start >= localTime(now)));
    return section("timetable", "Timetable", upcoming ? "Your next scheduled class" : "No further classes in this date range", upcoming ? [upcoming] : []);
  }
  const scheduled = items.filter((row) => row.status === "Scheduled").length;
  return section("timetable", "Timetable", scheduled + " scheduled " + window.label, items.slice(0, 24), items.length);
}

async function notifications({ identity, access, window, intent }) {
  const owner = { recipient: access.id, recipientRole: identity.role };
  const recent = { ...owner, ...(!window.default ? { createdAt: range(window) } : {}), ...(intent.unread ? { isRead: false } : {}) };
  const [items, unread, total] = await Promise.all([
    read(Notification, recent, "title type isRead createdAt", { isRead: 1, createdAt: -1 }),
    count(Notification, { ...owner, isRead: false }),
    count(Notification, recent),
  ]);
  return section("notifications", "Notifications", unread + " unread notifications", items.map((row) => ({
    title: text(row.title), date: date(row.createdAt), type: text(row.type), status: row.isRead ? "Read" : "Unread",
  })), total);
}

async function notices({ identity, access }) {
  if (identity.role === "teacher") {
    const owner = { recipient: access.id, recipientRole: "teacher", type: "CAMPUS_NOTICE" };
    const rows = await read(Notification, owner, "title createdAt isRead", { createdAt: -1 });
    return section("notices", "Notifications", "Campus notices delivered to your faculty inbox", rows.map((row) => ({
      title: text(row.title), date: date(row.createdAt), status: row.isRead ? "Read" : "Unread",
    })));
  }
  const student = identity.role === "student" ? await access.user() : null;
  const filter = student ? {
    audience: { $in: ["students", "all"] }, targetCourse: { $in: ["ALL", student.course, student.department].filter(Boolean) },
    targetSemester: { $in: [0, student.semester || 1] },
  } : { createdBy: access.id };
  const rows = await read(Notice, filter, "title type eventDate createdAt", { createdAt: -1 });
  return section("notices", "Notices", "Recently published notices", rows.map((row) => ({
    title: text(row.title), type: row.type, date: date(row.eventDate || row.createdAt),
  })));
}

async function academic({ identity, access }) {
  if (identity.role === "admin") {
    const [departments, programs, divisions] = await Promise.all([
      read(Department, { status: true }, "name departmentName departmentCode code", { name: 1 }, 18),
      read(Course, {}, "courseName courseCode durationYears", { courseName: 1 }, 18),
      read(Division, { active: true }, "course semester name capacity", { course: 1, semester: 1, name: 1 }, 18),
    ]);
    return section("academic", "Academic Structure", "Active departments, programs and divisions", [
      ...departments.map((row) => ({ title: text(row.name || row.departmentName), category: "Department", code: row.code || row.departmentCode })),
      ...programs.map((row) => ({ title: text(row.courseName), category: "Program", code: row.courseCode, years: row.durationYears })),
      ...divisions.map((row) => ({ title: text(row.course), category: "Division", semester: row.semester, division: row.name, capacity: row.capacity })),
    ]);
  }
  if (identity.role === "student") {
    const student = await access.user();
    return section("academic", "Subjects", "Your current academic enrollment", student ? [{
      title: text(student.course), department: text(student.department), semester: student.semester, division: student.division || "Unassigned",
    }] : []);
  }
  const rows = await access.subjects();
  return section("academic", "My Classes", "Programs and divisions you teach", rows.map((row) => ({
    title: text(row.subjectName), program: text(row.course?.courseName), semester: row.semester, divisions: row.divisions,
  })));
}

async function subjectDirectory({ identity, access }) {
  const rows = identity.role === "admin"
    ? await Subject.find({}).select("subjectName subjectCode course semester divisions teacher").populate("course", "courseName").populate("teacher", "name").sort({ subjectCode: 1 }).limit(24).maxTimeMS(4500).lean()
    : await access.subjects();
  return section("subjects", identity.role === "teacher" ? "My Classes" : "Subjects", "Subjects in your workspace", rows.map((row) => ({
    title: text(row.subjectName), code: row.subjectCode, program: text(row.course?.courseName), semester: row.semester,
    divisions: row.divisions, faculty: row.teacher?.name,
  })));
}

async function faculty() {
  const rows = await read(User, { role: "teacher", status: { $ne: false } }, "name department", { name: 1 }, 16);
  return section("faculty", "Faculty", "Active faculty directory", rows.map((row) => ({ title: text(row.name), department: text(row.department) })));
}

async function teacherAssignments({ access, now }) {
  const scope = await access.coursework();
  const rows = await read(Assignment, scope, "title subject divisions dueDate publishDate", { dueDate: 1 });
  return section("assignments", "Assignments", "Assignments for your allocated subjects", rows.map((row) => ({
    title: text(row.title), date: date(row.dueDate), time: localTime(row.dueDate), divisions: row.divisions,
    status: row.publishDate > now ? "Scheduled" : row.dueDate < now ? "Closed" : "Open",
  })));
}

async function feedback({ identity, access, now }) {
  const scope = await access.coursework();
  const rows = await read(Assignment, { ...scope, publishDate: { $lte: now } }, "title subject divisions", { dueDate: -1 }, 24);
  const byId = new Map(rows.map((row) => [String(row._id), row]));
  const filter = { assignment: { $in: rows.map((row) => row._id) } };
  if (identity.role === "student") filter.student = access.id;
  const submissions = await read(Submission, filter, "assignment student submittedAt evaluation", { submittedAt: -1 }, 18);
  const subjects = new Map((await access.subjects()).map((row) => [String(row._id), row]));
  let byStudent = new Map();
  if (identity.role === "teacher") {
    const learners = await read(User, { _id: { $in: submissions.map((row) => row.student) }, role: "student", status: { $ne: false } },
      "course departmentId semester division", { _id: 1 }, 18);
    byStudent = new Map(learners.map((row) => [String(row._id), row]));
  }
  const visible = submissions.filter((row) => {
    if (identity.role === "student") return true;
    const student = byStudent.get(String(row.student));
    const assignment = byId.get(String(row.assignment));
    return student && assignment && visibleToDivision(assignment, student) && matchesEnrollment(student, subjects.get(String(assignment.subject)));
  });
  return section("feedback", "Assignments", "Recent authorized submissions and evaluation feedback", visible.map((row) => ({
    title: text(byId.get(String(row.assignment))?.title), date: date(row.submittedAt),
    status: row.evaluation?.evaluatedAt ? "Evaluated" : "Submitted", recordId: identity.role === "teacher" ? String(row.assignment) : undefined,
    score: row.evaluation?.marks, maximum: row.evaluation?.maxMarks, feedback: text(row.evaluation?.feedback, 400),
  })));
}

async function attempts({ identity, access, now }) {
  const scope = { ...await access.coursework(), openDate: { $lte: now } };
  const quizzes = await read(Quiz, scope, "title subject divisions", { closeDate: -1 }, 24);
  const byId = new Map(quizzes.map((row) => [String(row._id), row]));
  const filter = { quiz: { $in: quizzes.map((row) => row._id) } };
  if (identity.role === "student") filter.student = access.id;
  const rows = await read(QuizAttempt, filter, "quiz student score totalQuestions status submittedAt", { submittedAt: -1 }, 24);
  let learners;
  let subjects;
  if (identity.role === "teacher") {
    subjects = new Map((await access.subjects()).map((row) => [String(row._id), row]));
    learners = new Map((await read(User, { _id: { $in: rows.map((row) => row.student) }, role: "student", status: { $ne: false } },
      "course departmentId semester division", { _id: 1 }, 24)).map((row) => [String(row._id), row]));
  }
  const visible = rows.filter((row) => {
    const quiz = byId.get(String(row.quiz));
    const learner = learners?.get(String(row.student));
    return identity.role === "student" || (quiz && learner && matchesEnrollment(learner, subjects.get(String(quiz.subject))) && visibleToDivision(quiz, learner));
  });
  return section("attempts", "Quizzes", "Recent authorized quiz attempts", visible.map((row) => ({
    title: text(byId.get(String(row.quiz))?.title), date: date(row.submittedAt), status: row.status === "submitted" ? "Submitted" : "In progress",
    score: row.status === "submitted" ? row.score : undefined, maximum: row.totalQuestions,
  })));
}

async function materials({ access, identity }) {
  const scope = await access.coursework();
  if (identity.role === "teacher") {
    delete scope.teacher;
    scope.uploadedBy = access.id;
  }
  const rows = await read(Material, scope, "title subject createdAt", { createdAt: -1 });
  const subjects = new Map((await access.subjects()).map((row) => [String(row._id), row.subjectName]));
  return section("materials", "Study Materials", "Recently uploaded authorized resources", rows.map((row) => ({
    title: text(row.title), subject: text(subjects.get(String(row.subject))), date: date(row.createdAt),
  })));
}

async function receipts({ access }) {
  const rows = await read(FeePayment, { student: access.id, status: "paid", gatewayProvider: "razorpay" }, "receiptNumber amount paidAt submittedAt", { paidAt: -1 });
  return section("receipts", "Fees", "Your verified payments and receipts", rows.map((row) => ({
    title: row.receiptNumber ? "Fee receipt" : "Verified fee payment", receipt: text(row.receiptNumber), amount: row.amount, date: date(row.paidAt || row.submittedAt),
  })));
}

async function rewards({ access }) {
  const rows = await read(Reward, { student_id: access.id }, "points badge updatedAt", { updatedAt: -1 });
  return section("rewards", "Rewards", "Your recorded points and achievements", rows.map((row) => ({
    title: text(row.badge || "Reward points"), points: row.points, date: date(row.updatedAt),
  })));
}

async function studyplan({ access, today, window }) {
  const [plan] = await read(StudyPlan, { student: access.id, status: "generated" },
    "mode planStartDate planEndDate planDays dailyStudyMinutes completedTasks plan updatedAt generator", { updatedAt: -1 }, 1);
  if (!plan) return section("studyplan", "Study Planner", "No current saved study plan", []);
  const items = (Array.isArray(plan.plan) ? plan.plan : []).flatMap((day, index) => {
    const dayKey = date(plan.planStartDate) ? shiftDate(date(plan.planStartDate), index) : today;
    return (day.tasks || []).filter((_, taskIndex) => !plan.completedTasks?.includes(index + "-" + taskIndex)).map((task) => ({
      title: text(task.topic), subject: text(task.subject), date: dayKey, minutes: task.minutes,
      status: dayKey < today ? "Overdue" : "Pending",
    }));
  });
  const planItems = window.default ? items : items.filter((row) => row.date >= window.start && row.date <= window.end);
  return section("studyplan", "Study Planner", planItems.length + " unfinished saved study tasks", planItems.slice(0, 16), planItems.length);
}

async function tickets({ identity, access, now, intent }) {
  const staff = identity.role === "staff";
  const owner = staff ? { assignedStaff: access.id } : identity.role === "student" ? { student: access.id } : {};
  const statuses = ["Pending Review", "Assigned", "In Progress", "Awaiting Verification"];
  const active = { ...owner, status: { $in: statuses } };
  const reference = intent.ticketReference?.toLowerCase();
  const match = reference ? { ...owner, $expr: { $eq: [
    { $substrBytes: [{ $toString: "$_id" }, 24 - reference.length, reference.length] }, reference,
  ] } } : owner;
  const [activeCount, recent, activeRows] = await Promise.all([
    count(ServiceRequest, active),
    read(ServiceRequest, match, "category status assignedAt createdAt updatedAt fixedAt", { updatedAt: -1 }),
    reference ? [] : read(ServiceRequest, active, "category status assignedAt createdAt updatedAt fixedAt", { assignedAt: 1, createdAt: 1 }),
  ]);
  const unique = new Map([...activeRows, ...recent].map((row) => [String(row._id), row]));
  const rows = [...unique.values()].map((row) => {
    const elapsed = Math.max(0, Math.floor((now - new Date(row.assignedAt || row.createdAt)) / 86400000));
    const priority = statuses.includes(row.status) && elapsed >= 2 ? "High" : statuses.includes(row.status) ? "Normal" : undefined;
    return {
      title: text(row.category), reference: "HD-" + String(row._id).slice(-6).toUpperCase(), status: row.status,
      date: date(row.fixedAt || row.updatedAt), openDays: elapsed, priority, recordId: String(row._id),
    };
  });
  const summary = reference ? rows.length ? "Matching authorized support request" : "No matching request in your authorized queue" : activeCount + " active service requests";
  return section("tickets", staff ? "Assigned Requests" : "Helpdesk", summary, rows.slice(0, 16), reference ? rows.length : Math.max(rows.length, activeCount));
}

async function adminResults() {
  const rows = await Result.aggregate([{ $match: { status: "published" } },
    { $group: { _id: { semester: "$semester", year: "$academicYear" }, published: { $sum: 1 }, average: { $avg: "$percentage" } } },
    { $sort: { "_id.year": -1, "_id.semester": 1 } }, { $limit: 16 },
  ]).option({ maxTimeMS: 4000 });
  return section("results", "Results", "Published academic results by semester", rows.map((row) => ({
    title: "Semester " + row._id.semester, academicYear: row._id.year, published: row.published, average: typeof row.average === "number" ? Math.round(row.average * 100) / 100 : undefined,
  })));
}

async function rooms() {
  const rows = await read(Classroom, { active: true }, "roomCode roomName building roomType capacity", { roomCode: 1 });
  return section("rooms", "Timetable", "Active rooms and teaching spaces", rows.map((row) => ({
    title: text(row.roomName || row.roomCode), code: row.roomCode, building: row.building, type: row.roomType, capacity: row.capacity,
  })));
}

const loaders = { calendar, timetable, notifications, notices, academic, subjects: subjectDirectory, faculty, feedback, attempts, materials, receipts, rewards, studyplan, tickets, rooms };
function sourceFor(key, role) {
  if (key === "assignments" && role === "teacher") return teacherAssignments;
  if (key === "results" && role === "admin") return adminResults;
  return loaders[key];
}

module.exports = { sourceFor, scopedLoaders, catalogLabels, campusModuleDate: date, campusModuleTime: localTime };
