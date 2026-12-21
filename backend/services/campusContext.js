const TimetableEntry = require("../models/TimetableEntry");
const { timetableConflicts } = require("../utils/timetableConflicts");
const User = require("../models/user");
const Subject = require("../models/Subject");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const Quiz = require("../models/Quiz");
const QuizAttempt = require("../models/QuizAttempt");
const Attendance = require("../models/Attendance");
const FeeInvoice = require("../models/FeeInvoice");
const Result = require("../models/Result");
const CounselingAppointment = require("../models/CounselingAppointment");
const CourseTracker = require("../models/CourseTracker");
const FeePayment = require("../models/FeePayment");
const { sourceFor, scopedLoaders, catalogLabels, campusModuleTime } = require("./campusModuleSources");
const { campusWindow, shiftDate, roleTopics } = require("./campusIntents");
const CourseProgress = require("../models/CourseProgress");
const { matchesEnrollment } = require("../utils/courseworkEnrollment");
const { divisionAudience, visibleToDivision } = require("../utils/courseworkAudience");
const { attendanceStats } = require("../utils/attendanceStats");
const { campusDay, getDefaultAcademicYear } = require("../routes/timetable");

const forKeys = (keys) => (names, work, empty = []) =>
  names.some((name) => keys.includes(name)) ? work() : empty;

const label = (value, max = 160) => String(value ?? "").replace(/[\r\n\t]/g, " ").slice(0, max);
const recordDate = (value) => value ? campusDay(new Date(value)) : null;
const section = (key, module, summary, items = [], count = items.length) => ({ key, module, summary, items, count });
const sample = (model, filter, fields, sort, limit = 8) => model.find(filter).select(fields).sort(sort).limit(limit).maxTimeMS(4000).lean();

function trackerRows(trackers, subjects, studentProgress) {
  const subjectsById = new Map(subjects.map((subject) => [String(subject._id), subject]));
  return trackers.map((tracker) => {
    const units = (tracker.units || []).flatMap((unit, unitIndex) =>
      (unit.subUnits || []).map((part, partIndex) => ({ ...part, key: unitIndex + "-" + partIndex })));
    const completed = new Set((studentProgress ? studentProgress.get(String(tracker.subject)) : tracker.completedSubUnits) || []);
    const pending = units.filter((unit) => !completed.has(unit.key) && !completed.has(String(unit._id)));
    return {
      title: label(subjectsById.get(String(tracker.subject))?.subjectName),
      total: units.length,
      completed: units.length - pending.length,
      upcoming: pending.slice(0, 3).map((unit) => label(unit.title)),
    };
  });
}

async function studentContext(identity, today, now, keys, access, window, intent, plan) {
  const use = forKeys(keys);
  const student = await access.user();
  if (!student) return { sections: [], tasks: [], briefing: [] };
  const subjects = await use(["assignments","quizzes","attendance","tracker","results"], () => access.subjects());
  const scope = { subject: { $in: subjects.map(({ _id }) => _id) } };
  const visible = { ...scope, ...divisionAudience(student) };
  const owner = { student: student._id };
  const counselingUpcoming = { ...owner, $or: [{ scheduledStart: { $gte: now } }, { scheduledStart: null, requestedEnd: { $gte: now } }] };
  const [submitted, attempts, attendance, fees, results, appointments, trackers, progress, paid] = await Promise.all([
    use(["assignments"], () => Submission.distinct("assignment", owner).maxTimeMS(4000)),
    use(["quizzes"], () => QuizAttempt.distinct("quiz", { ...owner, status: "submitted" }).maxTimeMS(4000)),
    use(["attendance"], () => Attendance.aggregate([
      { $match: { ...scope, "records.student": student._id } },
      { $unwind: "$records" },
      { $match: { "records.student": student._id } },
      { $group: { _id: "$subject", total: { $sum: 1 }, attended: { $sum: { $cond: [{ $eq: ["$records.status", "present"] }, 1, 0] } } } },
    ]).option({ maxTimeMS: 4000 })),
    use(["fees"], () => sample(FeeInvoice, owner, "description totalAmount installments.title installments.dueDate installments.amount installments.paidAmount", { createdAt: -1 })),
    use(["results"], () => sample(Result, { ...owner, status: "published" }, "subject grade total maxTotal publishedAt", { publishedAt: -1 })),
    use(["counseling"], () => sample(CounselingAppointment, counselingUpcoming, "status requestedStart scheduledStart", { requestedStart: 1 })),
    use(["tracker"], () => sample(CourseTracker, { ...scope, published: true }, "subject units", { subject: 1 }, 30)),
    use(["tracker"], () => sample(CourseProgress, { ...scope, ...owner }, "subject completedSubUnits", { subject: 1 }, 30)),
    use(["fees"], () => FeePayment.aggregate([
      { $match: { ...owner, gatewayProvider: "razorpay", status: "paid" } },
      { $group: { _id: "$invoice", paid: { $sum: "$amount" } } },
    ]).option({ maxTimeMS: 4000 })),
  ]);
  const assignmentFilter = { $and: [visible, { $or: [{ publishDate: { $lte: now } }, { publishDate: null }] }], _id: { $nin: submitted } };
  if (!plan && (!window.default || intent.nextAssignment || intent.overdue)) {
    const first = new Date(window.start + "T00:00:00+05:30");
    const end = new Date(shiftDate(window.end, 1) + "T00:00:00+05:30");
    if (intent.overdue) assignmentFilter.dueDate = { $lt: now, ...(!window.default ? { $gte: first } : {}) };
    else if (intent.nextAssignment) assignmentFilter.dueDate = { $gte: now, ...(!window.default ? { $lt: end } : {}) };
    else assignmentFilter.dueDate = { $gte: first, $lt: end };
  }
  const quizFilter = { ...visible, _id: { $nin: attempts }, closeDate: { $gte: now } };
  if (!plan && !window.default) {
    quizFilter.openDate = { $lt: new Date(shiftDate(window.end, 1) + "T00:00:00+05:30") };
    quizFilter.closeDate.$gte = new Date(window.start + "T00:00:00+05:30");
  }
  const [assignments, assignmentCount, quizzes, quizCount, totals] = await Promise.all([
    use(["assignments"], () => sample(Assignment, assignmentFilter, "title subject dueDate", { dueDate: 1 }, intent.nextAssignment && !plan ? 1 : 8)),
    use(["assignments"], () => Assignment.countDocuments(assignmentFilter).maxTimeMS(4000), 0),
    use(["quizzes"], () => sample(Quiz, quizFilter, "title openDate closeDate", { closeDate: 1 })),
    use(["quizzes"], () => Quiz.countDocuments(quizFilter).maxTimeMS(4000), 0),
    use(["fees"], () => FeeInvoice.aggregate([{ $match: owner }, { $group: { _id: null, invoiced: { $sum: "$totalAmount" } } }]).option({ maxTimeMS: 4000 })),
  ]);
  const subjectNames = new Map(subjects.map((item) => [String(item._id), item.subjectName]));
  const due = assignments.map((item) => ({
    title: label(item.title), subject: label(subjectNames.get(String(item.subject))), date: recordDate(item.dueDate),
    time: campusModuleTime(item.dueDate), status: item.dueDate < now ? "Overdue" : "Pending", recordId: String(item._id),
  }));
  const paidByInvoice = new Map(paid.map((row) => [String(row._id), row.paid]));
  const feeBalance = Math.max(0, (totals[0]?.invoiced || 0) - paid.reduce((sum, row) => sum + row.paid, 0));
  const attendanceRows = attendance.map((row) => {
    const stats = attendanceStats(row.total, row.attended);
    return {
      title: label(subjects.find((subject) => String(subject._id) === String(row._id))?.subjectName),
      attended: row.attended, total: row.total, percentage: stats.percentage,
      required: stats.requiredPercent, additionalClasses: stats.requiredPercent === 100 && row.attended < row.total ? null : stats.lecturesNeeded,
    };
  }).sort((a, b) => a.percentage - b.percentage);
  const attendanceConcerns = attendanceRows.filter((row) => row.percentage < row.required).length;
  const tracker = trackerRows(trackers, subjects, new Map(progress.map((row) => [String(row.subject), row.completedSubUnits])));
  const sections = [
    section("assignments", "Assignments", assignmentCount + " pending assignments", due, assignmentCount),
    section("quizzes", "Quizzes", quizCount + " open or upcoming quizzes", quizzes.map((item) => ({
      title: label(item.title), date: recordDate(item.closeDate), time: campusModuleTime(item.closeDate),
      opens: recordDate(item.openDate), status: item.openDate > now ? "Scheduled" : "Open",
    })), quizCount),
    section("attendance", "Attendance", attendanceRows.length ? attendanceConcerns + " subjects below required attendance" : "No attendance recorded in current subjects", attendanceRows),
    section("tracker", "Course Tracker", "Published course tracker progress", tracker),
    section("fees", "Fees", "Outstanding balance ₹" + feeBalance.toLocaleString("en-IN"), fees.map((item) => ({
      title: label(item.description), balance: Math.max(0, item.totalAmount - (paidByInvoice.get(String(item._id)) || 0)),
      dueDates: (item.installments || []).filter((part) => part.amount > part.paidAmount).slice(0, 6).map((part) => recordDate(part.dueDate)).filter(Boolean),
    }))),
    section("results", "Results", "Recent published results", results.map((item) => ({
      title: label(subjectNames.get(String(item.subject)) || "Published subject"),
      grade: item.grade, score: item.total, maximum: item.maxTotal, date: recordDate(item.publishedAt),
    }))),
    section("counseling", "Counseling", "Upcoming counseling requests and appointments", appointments.map((item) => ({
      status: item.status, date: recordDate(item.scheduledStart || item.requestedStart), time: campusModuleTime(item.scheduledStart || item.requestedStart),
    }))),
  ].filter((row) => keys.includes(row.key));
  return { sections };
}

async function teacherContext(identity, today, now, keys, access) {
  const use = forKeys(keys);
  const subjects = await use(["tracker","evaluations","quizzes","attendance","results"], () => access.subjects());
  const scope = { subject: { $in: subjects.map(({ _id }) => _id) } };
  const teacher = { teacher: identity.id };
  const [trackers, assignments, quizzes, appointments, attendance, marks] = await Promise.all([
    use(["tracker"], () => sample(CourseTracker, { ...scope, published: true }, "subject units completedSubUnits", { updatedAt: -1 }, 30)),
    use(["evaluations"], () => Assignment.find({ ...scope, ...teacher }).select("title subject divisions dueDate").maxTimeMS(4000).lean()),
    use(["quizzes"], () => sample(Quiz, { ...scope, ...teacher, closeDate: { $gte: now } }, "title openDate closeDate", { closeDate: 1 })),
    use(["counseling"], () => sample(CounselingAppointment, { ...teacher, $or: [{ scheduledStart: { $gte: now } }, { scheduledStart: null, requestedEnd: { $gte: now } }] }, "status requestedStart scheduledStart", { requestedStart: 1 })),
    use(["attendance"], () => Attendance.aggregate([
      { $match: scope }, { $unwind: "$records" },
      { $group: { _id: { subject: "$subject", student: "$records.student" }, total: { $sum: 1 }, attended: { $sum: { $cond: [{ $eq: ["$records.status", "present"] }, 1, 0] } } } },
    ]).option({ maxTimeMS: 4000 })),
    use(["results"], () => Result.aggregate([
      { $match: { ...scope, status: "published", percentage: { $ne: null } } },
      { $group: { _id: { subject: "$subject", student: "$student" }, average: { $avg: "$percentage" }, count: { $sum: 1 } } },
    ]).option({ maxTimeMS: 4000 })),
  ]);
  const pending = await use(["evaluations"], () => Submission.aggregate([
    { $match: { assignment: { $in: assignments.map(({ _id }) => _id) }, "evaluation.evaluatedAt": null } },
    { $group: { _id: { assignment: "$assignment", student: "$student" }, count: { $sum: 1 } } },
  ]).option({ maxTimeMS: 4000 }));
  const learners = await use(["attendance","results","evaluations"], () => User.find({
    _id: { $in: [...new Set([...attendance, ...marks, ...pending].map((row) => String(row._id.student)))] },
    role: "student", status: { $ne: false },
  }).select("course departmentId semester division").maxTimeMS(4000).lean());
  const roster = new Map(learners.map((learner) => [String(learner._id), learner]));
  const allocated = new Map(subjects.map((subject) => [String(subject._id), subject]));
  const assignmentMap = new Map(assignments.map((item) => [String(item._id), item]));
  const evaluationCounts = new Map();
  for (const entry of pending) {
    const assignment = assignmentMap.get(String(entry._id.assignment));
    const learner = roster.get(String(entry._id.student));
    if (!learner || !visibleToDivision(assignment, learner) || !matchesEnrollment(learner, allocated.get(String(assignment.subject)))) continue;
    const id = String(assignment._id);
    evaluationCounts.set(id, (evaluationCounts.get(id) || 0) + entry.count);
  }
  const evaluations = [...evaluationCounts].map(([id, count]) => ({ title: label(assignmentMap.get(id).title), pending: count, date: recordDate(assignmentMap.get(id).dueDate), recordId: id }))
    .sort((a, b) => b.pending - a.pending);
  const pendingCount = evaluations.reduce((sum, row) => sum + row.pending, 0);
  const allowedRow = (row) => {
    const learner = roster.get(String(row._id.student));
    return learner && matchesEnrollment(learner, allocated.get(String(row._id.subject)));
  };
  const lowAttendance = attendance.filter(allowedRow).map((row) => {
    const learner = roster.get(String(row._id.student));
    const subject = allocated.get(String(row._id.subject));
    const stats = attendanceStats(row.total, row.attended);
    return { title: "Attendance concern", subject: label(subject.subjectName), division: learner.division, percentage: stats.percentage, required: stats.requiredPercent };
  }).filter((item) => item.percentage < item.required).sort((a, b) => a.percentage - b.percentage);
  const bySubject = new Map();
  for (const row of marks.filter(allowedRow)) {
    const subjectId = String(row._id.subject);
    const stats = bySubject.get(subjectId) || { count: 0, sum: 0 };
    stats.count += row.count;
    stats.sum += row.average * row.count;
    bySubject.set(subjectId, stats);
  }
  const performance = [...bySubject].map(([id, item]) => ({
    title: label(allocated.get(id)?.subjectName), publishedResults: item.count, averagePercentage: Math.round(item.sum / item.count * 100) / 100,
  }));
  const sections = [
    section("evaluations", "Assignments", pendingCount + " submissions awaiting review", evaluations.slice(0, 8), pendingCount),
    section("tracker", "Course Tracker", "Syllabus tracking for allocated subjects", trackerRows(trackers, subjects)),
    section("attendance", "Attendance", lowAttendance.length + " student-subject attendance concerns", lowAttendance.slice(0, 16), lowAttendance.length),
    section("results", "Results", "Published performance for allocated classes", performance),
    section("quizzes", "Quizzes", "Open and upcoming quizzes", quizzes.map((item) => ({ title: label(item.title), date: recordDate(item.closeDate) }))),
    section("counseling", "Counseling", "Upcoming counseling requests and appointments", appointments.map((item) => ({ status: item.status, date: recordDate(item.scheduledStart || item.requestedStart) }))),
  ];
  return { sections: sections.filter((row) => keys.includes(row.key)) };
}

async function adminContext(_identity, _today, _now, keys) {
  const use = forKeys(keys);
  const [enrollment, allocations, fees, calendar, trackers, attendance, unmapped] = await Promise.all([
    use(["enrollment"], () => User.aggregate([{ $match: { role: "student", status: { $ne: false } } }, { $group: { _id: "$course", count: { $sum: 1 }, missingDivision: { $sum: { $cond: [{ $in: [{ $ifNull: ["$division", ""] }, [""]] }, 1, 0] } } } }, { $sort: { count: -1 } }]).option({ maxTimeMS: 4000 })),
    use(["allocations", "unmapped"], () => Subject.aggregate([{ $group: { _id: { course: "$course", semester: "$semester" }, subjects: { $sum: 1 }, unallocated: { $sum: { $cond: [{ $eq: [{ $ifNull: ["$teacher", null] }, null] }, 1, 0] } } } }, { $lookup: { from: "courses", localField: "_id.course", foreignField: "_id", as: "course" } }, { $sort: { "_id.semester": 1 } }]).option({ maxTimeMS: 4000 })),
    // Aggregate totals stay complete even when the individual rows shown in the chat are capped.
    use(["fees"], () => FeeInvoice.aggregate([{ $group: { _id: null, paid: { $sum: "$paidAmount" }, outstanding: { $sum: "$balance" } } }]).option({ maxTimeMS: 4000 })),
    use(["conflicts"], () => TimetableEntry.find({ academicYear: getDefaultAcademicYear(), active: true })
      .select("course semester division room teacher dayOfWeek startTime endTime").maxTimeMS(4000).lean()),
    use(["tracker"], () => CourseTracker.find({ published: true }).select("units completedSubUnits").maxTimeMS(4000).lean()),
    use(["attendance"], () => Attendance.aggregate([
      { $unwind: "$records" },
      { $group: { _id: null, attended: { $sum: { $cond: [{ $eq: ["$records.status", "present"] }, 1, 0] } }, total: { $sum: 1 } } },
    ]).option({ maxTimeMS: 4000 })),
    use(["unmapped"], () => Subject.find({ teacher: null }).select("subjectName subjectCode course semester")
      .populate("course", "courseCode").sort({ subjectCode: 1 }).limit(16).maxTimeMS(4000).lean()),
  ]);
  const students = enrollment.reduce((sum, row) => sum + row.count, 0);
  const missingDivision = enrollment.reduce((sum, row) => sum + row.missingDivision, 0);
  const missingFaculty = allocations.reduce((sum, row) => sum + row.unallocated, 0);
  const conflicts = timetableConflicts(calendar);
  const conflictCount = Object.values(conflicts).reduce((total, value) => total + value, 0);
  const progress = trackerRows(trackers, []).reduce((acc, row) => ({ total: acc.total + row.total, completed: acc.completed + row.completed }), { total: 0, completed: 0 });
  const campusAttendance = attendance[0] || { attended: 0, total: 0 };
  const sections = [
    section("enrollment", "Students", students + " enrolled students · " + missingDivision + " missing division", enrollment.slice(0, 18).map((row) => ({ program: label(row._id), students: row.count, missingDivision: row.missingDivision }))),
    section("unmapped", "Subjects", missingFaculty + (missingFaculty === 1 ? " subject without a faculty allocation" : " subjects without faculty allocations"),
      unmapped.map((item) => ({ title: label(item.subjectName), code: item.subjectCode, program: item.course?.courseCode, semester: item.semester })), missingFaculty),
    section("allocations", "Subjects", "Faculty allocations by program and semester", allocations.slice(0, 24).map((row) => ({ program: row.course[0]?.courseCode || "Program", semester: row._id.semester, subjects: row.subjects, missingFaculty: row.unallocated }))),
    section("fees", "Fees", "Outstanding balance ₹" + (fees[0]?.outstanding || 0).toLocaleString("en-IN"), [{ collected: fees[0]?.paid || 0, outstanding: fees[0]?.outstanding || 0 }]),
    section("conflicts", "Timetable", conflictCount + " overlapping resource bookings in the recurring timetable", [conflicts], conflictCount),
    section("tracker", "Course Tracker", trackers.length + " published course trackers", [progress], trackers.length),
    section("attendance", "Attendance", campusAttendance.total ? "Attendance across recorded sessions" : "No campus attendance records", campusAttendance.total ? [{
      attended: campusAttendance.attended, total: campusAttendance.total, percentage: attendanceStats(campusAttendance.total, campusAttendance.attended).percentage,
    }] : []),
  ];
  return { sections: sections.filter((row) => keys.includes(row.key)) };
}

const plans = {
  student: ["timetable","assignments","quizzes","calendar","notifications","studyplan","counseling","fees","materials","attendance"],
  teacher: ["timetable","evaluations","calendar","notifications","counseling","materials","quizzes"],
  admin: ["calendar","notifications","unmapped","conflicts","enrollment","tickets"],
  staff: ["tickets","notifications"],
};
const reportTopics = {
  student: ["attendance","results","tracker"], teacher: ["attendance","results","evaluations"],
  admin: ["enrollment","results","fees","attendance","conflicts"], staff: ["tickets"],
};

function priorityPlan(sections, today, window) {
  const tasks = [];
  function add(group, item, reason, urgency, deadline, minutes) {
    tasks.push({ id: group.key + ":" + (item.recordId || [item.title, deadline, item.start, item.status].join(":")),
      module: group.module, recordId: item.recordId, title: item.title, reason, priority: urgency,
      deadline, time: item.time || item.start, minutes });
  }
  for (const group of sections) {
    for (const item of group.items.slice(0, 12)) {
      const deadline = item.date;
      if (["assignments","quizzes","studyplan"].includes(group.key) && item.title &&
          !["Closed","Submitted","Evaluated"].includes(item.status) && (!deadline || deadline <= window.end)) {
        const urgency = item.status === "Overdue" ? "Overdue" : deadline === today ? "High" : "Normal";
        add(group, item, item.status || "Upcoming deadline", urgency, deadline, item.minutes);
      } else if (group.key === "evaluations" && item.pending > 0) {
        add(group, { ...item, title: "Review " + item.title }, item.pending + " submissions awaiting review", "High", null);
      } else if (group.key === "tickets" && ["Pending Review","Assigned","In Progress","Awaiting Verification"].includes(item.status)) {
        add(group, { ...item, title: item.reference + " · " + item.title }, item.status + (item.openDays ? " · " + item.openDays + " days open" : ""), item.priority || "Normal", null);
      } else if (group.key === "fees" && item.balance > 0) {
        const due = [...(item.dueDates || [])].sort()[0];
        if (due && due <= window.end) add(group, item, "Outstanding installment", due < today ? "Overdue" : due === today ? "High" : "Normal", due);
      } else if (group.key === "attendance" && item.percentage < item.required) {
        add(group, { ...item, title: item.title || "Review attendance" }, "Below required attendance", "Normal", null);
      } else if (group.key === "unmapped") {
        add(group, item, "Faculty allocation missing", "High", null);
      } else if (group.key === "timetable" && item.status === "Scheduled" && deadline >= today && deadline <= window.end) {
        add(group, item, "Scheduled class", "Normal", deadline);
      } else if ((group.key === "calendar" && !["Holiday","Assignment Deadline","Quiz Deadline"].includes(item.category) || group.key === "counseling") && deadline >= today && deadline <= window.end) {
        add(group, { ...item, title: item.title || "Counseling appointment" }, item.category || item.status || "Upcoming activity", deadline === today ? "High" : "Normal", deadline);
      }
    }
  }
  const rank = { Overdue: 0, High: 1, Normal: 2 };
  return [...new Map(tasks.sort((a, b) => rank[a.priority] - rank[b.priority] ||
    (a.deadline || "9999").localeCompare(b.deadline || "9999") || (a.time || "99").localeCompare(b.time || "99")).map((task) => [task.id, task])).values()].slice(0, 12);
}

async function campusContext(identity, now = new Date(), options = {}) {
  const today = campusDay(now);
  const { plan = !options.keys, intent = {}, window = campusWindow("today", today) } = options;
  const authorized = (options.keys || []).filter((key) => roleTopics[identity.role]?.includes(key));
  const selected = [...new Set([...authorized, ...(plan ? plans[identity.role] || [] : [])])];
  const reports = selected.includes("reports");
  const categories = [...new Set(selected.flatMap((key) => key === "reports" ? reportTopics[identity.role] || [] : key === "allocations" ? ["unmapped", key] : key === "conflicts" && !plan ? [key, "rooms"] : key))];
  const access = scopedLoaders(identity);
  const build = { student: studentContext, teacher: teacherContext, admin: adminContext }[identity.role];
  const params = { identity, access, today, now, window, intent };
  let allocations;
  const jobs = categories.map((key) => {
    const source = sourceFor(key, identity.role);
    if (source) return Promise.resolve().then(() => source(params));
    if (identity.role === "admin" && ["allocations","unmapped"].includes(key) && categories.includes("allocations")) {
      allocations ??= build(identity, today, now, ["allocations","unmapped"], access, window, intent, plan);
      return allocations.then(({ sections }) => sections.find((item) => item.key === key));
    }
    return build ? build(identity, today, now, [key], access, window, intent, plan).then(({ sections }) => sections[0]) : Promise.resolve(null);
  });
  const reads = await Promise.allSettled(jobs);
  const failures = reads.flatMap((result, index) => {
    if (result.status !== "rejected") return [];
    const key = categories[index];
    if (key === "timetable" && result.reason?.status === 404) return [];
    console.warn("CampusCore assistant source unavailable:", key, result.reason?.name || "Error");
    return [catalogLabels[key] || key];
  });
  const facts = reads.flatMap((result, index) => {
    if (result.status === "fulfilled" && result.value) return [result.value];
    if (categories[index] === "timetable" && result.reason?.status === 404) return [section("timetable", "Timetable", "No timetable is configured for your enrollment", [])];
    return [];
  });
  if (reports && facts.length) facts.unshift(section("reports", "Reports", "Reporting sources in your workspace",
    facts.map((fact) => ({ title: fact.module, records: fact.count }))));
  const briefing = ["timetable","assignments","evaluations","calendar","notifications","unmapped","tickets"].map((key) => facts.find((row) => row.key === key)).filter(Boolean).slice(0, 5).map((row) => row.summary);
  return { date: today, asOf: now.toISOString(), sections: facts, tasks: plan ? priorityPlan(facts, today, window) : [], briefing, failures, reports };
}

module.exports = { campusContext, priorityPlan };