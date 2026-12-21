const summarizeRegistrations = require("../utils/workspaceRegistrations");
const workspaceNotification = require("../utils/workspaceNotification");
const { allocateEnrollment, previewEnrollment, enrollmentPrefix, currentAdmissionYear, FIRST_ADMISSION_YEAR } = require("../utils/studentEnrollment");
const Division = require("../models/Division");
const { idOf, validateFacultyPrograms, facultyHasProgram, requireFacultyProgram, protectFacultyDependencies, validateAllocationDivisions, protectAllocationTimetable } = require("../utils/facultyPrograms");
const router = require("express").Router();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const User = require("../models/user");
const Course = require("../models/course.JS");
const Department = require("../models/Department");
const Subject = require("../models/Subject");
const ServiceRequest = require("../models/ServiceRequest");
const CalendarEvent = require("../models/CalendarEvent");
const CourseTracker = require("../models/CourseTracker");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/roleMiddleware");
const Notification = require("../models/Notification");
const HelpdeskStaff = require("../models/HelpdeskStaff");
const { sendHelpdeskAssignmentEmail } = require("../services/emailService");
const { validatePassword: validateStrongPassword, validateRegistrationPassword } = require("../utils/passwordPolicy");

const uploadDir = path.join(__dirname, "../uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const imageStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100);
    cb(null, `${Date.now()}-${safeName}`);
  },
});

const profileUpload = multer({
  storage: imageStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const allowed = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
    if (!allowed[ext] || allowed[ext] !== file.mimetype) {
      return cb(Object.assign(new Error("Choose a JPG, PNG or WEBP profile photo."), { code: "PROFILE_PHOTO_TYPE" }));
    }
    cb(null, true);
  },
});
const announcementUpload = multer({
  storage: imageStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.mimetype)) return cb(new Error("Only PDF, JPG, PNG and WEBP attachments are allowed."));
    cb(null, true);
  },
});


router.use(authMiddleware, requireRole("admin"));
const { correctAttendance, setCorrectionLock, getAttendanceSettings, adminAttendance, updateCorrectionDays,
  setPeriodLock, activeAttendanceAdmin } = require("../utils/attendanceCorrection");
router.get("/attendance/records", activeAttendanceAdmin, adminAttendance);
router.get("/attendance/settings", activeAttendanceAdmin, getAttendanceSettings);
router.patch("/attendance/settings", activeAttendanceAdmin, updateCorrectionDays);
router.patch("/attendance/period-lock", activeAttendanceAdmin, setPeriodLock);
router.patch("/attendance/:id/students/:studentId", correctAttendance());
router.patch("/attendance/:id/correction-lock", setCorrectionLock);

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const validatePhone = (value) => {
  const phone = clean(value);
  if (!phone) return null;
  if (phone.length > 30 || !/^[0-9+().\s-]+$/.test(phone) || !/\d/.test(phone)) {
    return "Enter a valid phone number using digits and optional +, spaces, parentheses or hyphens.";
  }
  return null;
};
const idRegex = /^[A-Za-z0-9_-]+$/;
const codeRegex = /^[A-Z0-9-]+$/;

const clean = (value) => String(value ?? "").trim();
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const findUserByEmail = (email, excludeId) => User.findOne({
  email: { $regex: `^${escapeRegex(email)}$`, $options: "i" },
  ...(excludeId ? { _id: { $ne: excludeId } } : {}),
});
const isValidId = (id) => mongoose.isValidObjectId(id);

const validateName = (value, label = "Name") => {
  const v = clean(value);
  if (v.length < 2 || v.length > 100) return `${label} must be between 2 and 100 characters.`;
  if (!/[A-Za-z]/.test(v)) return `${label} must contain letters.`;
  return null;
};

const validateCode = (value, label) => {
  const v = clean(value).toUpperCase();
  if (v.length < 2 || v.length > 20) return `${label} must be between 2 and 20 characters.`;
  if (!codeRegex.test(v)) return `${label} may contain only letters, numbers and hyphens.`;
  return null;
};

const validateUserId = (value, label) => {
  const v = clean(value);
  if (v.length < 3 || v.length > 30) return `${label} must be between 3 and 30 characters.`;
  if (!idRegex.test(v)) return `${label} may contain only letters, numbers, hyphens and underscores.`;
  return null;
};

const validatePassword = (value) => validateStrongPassword(value);

const validateStaffId = (value) => {
  const v = clean(value).toUpperCase();
  if (v.length < 3 || v.length > 30) return "Staff ID must be between 3 and 30 characters.";
  if (!idRegex.test(v)) return "Staff ID may contain only letters, numbers, hyphens and underscores.";
  return null;
};

const sanitizeStaff = (staff) => {
  if (!staff) return staff;
  const value = typeof staff.toObject === "function" ? staff.toObject() : { ...staff };
  delete value.password;
  return value;
};

const getCourseByName = async (courseName) => {
  const v = clean(courseName);
  return Course.findOne({ courseName: v }).populate("department", "departmentName departmentCode status");
};

const getTotalSemesters = (course) => Math.max(1, Number(course?.durationYears || 3) * 2);

const calculateYear = (semester) => {
  const year = Math.ceil(Number(semester) / 2);
  const suffix = ["st", "nd", "rd", "th"][Math.min(year - 1, 3)] || "th";
  return `${year}${suffix} Year`;
};

const removeUploadedFile = (file) => {
  if (!file?.path) return;
  try { fs.unlinkSync(file.path); } catch {}
};

// ======================= DASHBOARD =======================
router.get("/dashboard", async (req, res) => {
  try {
    const [students, teachers, courses, subjects] = await Promise.all([
      User.countDocuments({ role: "student" }),
      User.countDocuments({ role: "teacher" }),
      Course.countDocuments(),
      Subject.countDocuments(),
    ]);
    res.json({ students, teachers, courses, subjects });
  } catch (error) {
    console.error("Admin Dashboard:", error);
    res.status(500).json({ message: "Failed to load dashboard metrics." });
  }
});

router.get("/workspace-insights", async (_req, res) => {
  try {
    const courses = await Course.find().select("courseName courseCode").lean();
    const students = User.find({ role: "student" }).select("course department admissionCourseId createdAt").lean().cursor();
    const report = await summarizeRegistrations(students, courses);
    const catalog = new Map(courses.map((course) => [course.courseName.toLowerCase(), course]));
    report.categories = report.categories.map((entry) => {
      const course = catalog.get(entry.label.toLowerCase());
      return course ? { ...entry, code: course.courseCode, courseId: course._id } : entry;
    });
    res.json(report);
  } catch (error) {
    console.error("Admin workspace insights:", error.name, error.code || "");
    res.status(500).json({ message: "Failed to load workspace insights." });
  }
});

router.get("/workspace-course-detail", async (req, res) => {
  const label = typeof req.query.course === "string" ? req.query.course.trim().slice(0, 100) : "";
  if (!label) return res.status(400).json({ message: "Choose a course from the distribution." });
  try {
    const courses = await Course.find().select("courseName courseCode").lean();
    const lookup = summarizeRegistrations.courseLookup(courses);
    const catalog = courses.find((course) => course.courseName.toLowerCase() === label.toLowerCase());
    const semesters = new Map(), divisions = new Map(), students = [];
    let total = 0;
    const increment = (map, value) => map.set(value, (map.get(value) || 0) + 1);
    const key = label.toLowerCase();
    const records = User.find({ role: "student" }).select("name id_no course admissionCourseId semester division").sort({ id_no: 1 }).lean().cursor();
    for await (const student of records) {
      if (lookup(student).trim().toLowerCase() !== key) continue;
      total++;
      increment(semesters, student.semester || "Unspecified");
      increment(divisions, student.division || "Unassigned");
      if (students.length < 50) students.push({ id: student._id, name: student.name, enrollment: student.id_no, semester: student.semester, division: student.division });
    }
    if (!total) return res.status(404).json({ message: "No eligible students match this course." });
    const breakdown = (map) => [...map].map(([label,value]) => ({ label, value }));
    res.json({ label: catalog?.courseName || label, code: catalog?.courseCode, total, semesters: breakdown(semesters), divisions: breakdown(divisions), students });
  } catch (error) {
    console.error("Admin course detail:", error.name);
    res.status(500).json({ message: "Could not load course details." });
  }
});

router.get("/workspace-activity", async (req, res) => {
  try {
    const limit = Math.min(100, Math.max(10, Number.parseInt(req.query.limit, 10) || 20));
    const [students, teachers, courses, notices, fixed] = await Promise.all([
      User.find({ role: "student", createdAt: { $type: "date" } }).select("name course createdAt").sort({ createdAt: -1 }).limit(limit).lean(),
      User.find({ role: "teacher", createdAt: { $type: "date" } }).select("name department createdAt").sort({ createdAt: -1 }).limit(limit).lean(),
      Course.find({ createdAt: { $type: "date" } }).select("courseName createdAt updatedAt").sort({ updatedAt: -1 }).limit(limit).lean(),
      Notification.find({ recipient: req.user.id, recipientRole: "admin" })
        .select("type title message createdAt link").sort({ createdAt: -1 }).limit(limit).lean(),
      ServiceRequest.find({ status: "Fixed", fixedAt: { $type: "date" } }).select("category fixedAt").sort({ fixedAt: -1 }).limit(limit).lean(),
    ]);
    const record = (type, title, context, link, row) => ({ id: type + ":" + row._id, type, title, context, link, createdAt: row.createdAt });
    const entries = [
      ...students.map((row) => record("Student", "Student enrolled", [row.name, row.course].filter(Boolean).join(" · "), "/admin/dashboard?open=students", row)),
      ...teachers.map((row) => record("Teacher", "Teacher added", [row.name, row.department].filter(Boolean).join(" · "), "/admin/dashboard?open=teachers", row)),
      ...courses.map((row) => {
        const changed = row.updatedAt > row.createdAt;
        return record("Course", changed ? "Degree course updated" : "Degree course created", row.courseName, "/admin/dashboard?open=courses", changed ? { ...row, createdAt: row.updatedAt } : row);
      }),
      ...fixed.map((row) => record("Helpdesk", "Helpdesk request resolved", row.category, "/admin/dashboard?open=helpdesk&ticketId=" + row._id, { ...row, createdAt: row.fixedAt })),
      ...notices.map((row) => record(row.type, row.title, row.message, row.link === "/admin/fees" ? "/admin/dashboard?open=fees" : row.link, row)),
    ].filter((row) => row.createdAt instanceof Date && Number.isFinite(row.createdAt.getTime()));
    res.json(entries.sort((a, b) => b.createdAt - a.createdAt).slice(0, limit));
  } catch (error) {
    console.error("Admin workspace activity:", error.name, error.code || "");
    res.status(500).json({ message: "Failed to load recent activity." });
  }
});

router.get("/workspace-search", async (req, res) => {
  const terms = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80).split(/\s+/).filter(Boolean).slice(0, 6) : [];
  if (terms.join("").length < 2) return res.json([]);
  try {
    const fields = (list) => ({ $and: terms.map((term) => ({ $or: list.map((field) => ({
      [field]: { $regex: escapeRegex(term), $options: "i" },
    })) })) });
    const [people, courses, subjects] = await Promise.all([
      User.find({ role: { $in: ["student", "teacher"] }, ...fields(["name", "id_no"]) })
        .select("_id name id_no role").sort({ name: 1 }).limit(8).lean(),
      Course.find(fields(["courseName", "courseCode"])).select("_id courseName courseCode").sort({ courseName: 1 }).limit(5).lean(),
      Subject.find(fields(["subjectName", "subjectCode"])).select("_id subjectName subjectCode").sort({ subjectName: 1 }).limit(5).lean(),
    ]);
    res.json([
      ...people.map(({ _id, name, id_no, role }) => ({ id: _id, label: name, detail: id_no, kind: role })),
      ...courses.map(({ _id, courseName, courseCode }) => ({ id: _id, label: courseName, detail: courseCode, kind: "course" })),
      ...subjects.map(({ _id, subjectName, subjectCode }) => ({ id: _id, label: subjectName, detail: subjectCode, kind: "subject" })),
    ]);
  } catch (error) {
    console.error("Admin workspace search:", error);
    res.status(500).json({ message: "Failed to search campus records." });
  }
});

router.get("/academic-meta", async (req, res) => {
  try {
    const [courses, teachers, subjects] = await Promise.all([
      Course.find().populate("department", "departmentName departmentCode status").sort({ courseCode: 1 }).lean(),
      User.find({ role: "teacher" }).select("_id name id_no department status profilePhoto").sort({ name: 1 }).lean(),
      Subject.find()
        .populate("course", "courseName courseCode durationYears")
        .populate("teacher", "name id_no department")
        .sort({ subjectCode: 1 })
        .lean(),
    ]);
    res.json({ courses, teachers, subjects });
  } catch (error) {
    console.error("Admin Academic Meta:", error);
    res.status(500).json({ message: "Failed to fetch dropdown datasets." });
  }
});

// ======================= DEPARTMENT CRUD =======================
router.get("/departments", async (req, res) => {
  try {
    res.json(await Department.find().sort({ departmentName: 1 }).lean());
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch departments." });
  }
});

router.post("/departments", async (req, res) => {
  try {
    const departmentCode = clean(req.body.departmentCode).toUpperCase();
    const departmentName = clean(req.body.departmentName);
    const description = clean(req.body.description);
    const status = req.body.status !== false;
    const codeError = validateCode(departmentCode, "Department code");
    const nameError = validateName(departmentName, "Department name");
    if (codeError || nameError) return res.status(400).json({ message: codeError || nameError });
    if (description.length > 500) return res.status(400).json({ message: "Description cannot exceed 500 characters." });
    const existingDepartments = await Department.find().select("_id departmentCode departmentName").lean();
    const duplicate = existingDepartments.find((item) =>
      item.departmentCode.toUpperCase() === departmentCode ||
      item.departmentName.trim().toLowerCase() === departmentName.toLowerCase()
    );
    if (duplicate) return res.status(409).json({ message: "A department with this name or code already exists." });
    const department = await Department.create({ departmentCode, departmentName, description, status });
    res.status(201).json({ message: "Department created successfully.", department });
  } catch (error) {
    console.error("Create Department:", error);
    res.status(500).json({ message: "Failed to create department." });
  }
});

router.put("/departments/:id", async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid department ID." });
    const departmentCode = clean(req.body.departmentCode).toUpperCase();
    const departmentName = clean(req.body.departmentName);
    const description = clean(req.body.description);
    const status = req.body.status !== false;
    const codeError = validateCode(departmentCode, "Department code");
    const nameError = validateName(departmentName, "Department name");
    if (codeError || nameError) return res.status(400).json({ message: codeError || nameError });
    if (description.length > 500) return res.status(400).json({ message: "Description cannot exceed 500 characters." });
    const existingDepartments = await Department.find({ _id: { $ne: req.params.id } }).select("_id departmentCode departmentName").lean();
    const duplicate = existingDepartments.find((item) =>
      item.departmentCode.toUpperCase() === departmentCode ||
      item.departmentName.trim().toLowerCase() === departmentName.toLowerCase()
    );
    if (duplicate) return res.status(409).json({ message: "Another department already uses this name or code." });
    const department = await Department.findByIdAndUpdate(req.params.id, { departmentCode, departmentName, description, status }, { new: true, runValidators: true });
    if (!department) return res.status(404).json({ message: "Department not found." });
    res.json({ message: "Department updated successfully.", department });
  } catch (error) {
    console.error("Update Department:", error);
    res.status(500).json({ message: "Failed to update department." });
  }
});

router.delete("/departments/:id", async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid department ID." });
    const department = await Department.findById(req.params.id);
    if (!department) return res.status(404).json({ message: "Department not found." });
    const [linkedCourse, linkedTeacher] = await Promise.all([
      Course.findOne({ department: department._id }),
      User.findOne({ role: "teacher", departmentId: department._id })
    ]);
    if (linkedCourse || linkedTeacher) return res.status(409).json({ message: "This department is assigned to a course or teacher. Reassign them before deleting it." });
    await Department.findByIdAndDelete(req.params.id);
    res.json({ message: "Department deleted successfully." });
  } catch (error) {
    console.error("Delete Department:", error);
    res.status(500).json({ message: "Failed to delete department." });
  }
});

// ======================= COURSE CRUD =======================
router.post("/course", async (req, res) => {
  try {
    const departmentId = clean(req.body.departmentId || req.body.department);
    const name = clean(req.body.courseName);
    const code = clean(req.body.courseCode).toUpperCase();
    const durationYears = Number(req.body.durationYears);

    const nameError = validateName(name, "Course name");
    const codeError = /^[A-Z0-9]{2,20}$/.test(code) ? null : "Course code must contain 2–20 letters or digits.";
    if (nameError) return res.status(400).json({ message: nameError });
    if (codeError) return res.status(400).json({ message: codeError });
    if (!Number.isInteger(durationYears) || durationYears < 1 || durationYears > 5) {
      return res.status(400).json({ message: "Duration must be between 1 and 5 whole years." });
    }

    if (!isValidId(departmentId)) return res.status(400).json({ message: "Please select a valid department." });
    const department = await Department.findOne({ _id: departmentId, status: true });
    if (!department) return res.status(400).json({ message: "Selected department is invalid or inactive." });

    const duplicate = await Course.findOne({
      $or: [{ courseCode: new RegExp("^" + code + "$", "i") }, { courseName: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }],
    });
    if (duplicate) return res.status(409).json({ message: "A course with this name or code already exists." });

    const course = await Course.create({ courseName: name, courseCode: code, durationYears, department: department._id });
    res.status(201).json({ message: "Course created successfully.", course });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "A course with this name or code already exists." });
    console.error("Create Course:", error);
    res.status(500).json({ message: "Failed to create course." });
  }
});

router.get("/courses", async (req, res) => {
  try { res.json(await Course.find().populate("department", "departmentName departmentCode status").sort({ courseCode: 1 }).lean()); }
  catch (error) { res.status(500).json({ message: "Failed to fetch courses." }); }
});

router.put("/course/:id", async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid course ID." });

    const name = clean(req.body.courseName);
    const code = clean(req.body.courseCode).toUpperCase();
    const durationYears = Number(req.body.durationYears);
    const departmentId = clean(req.body.departmentId || req.body.department);

    const nameError = validateName(name, "Course name");
    const codeError = /^[A-Z0-9]{2,20}$/.test(code) ? null : "Course code must contain 2–20 letters or digits.";
    if (nameError) return res.status(400).json({ message: nameError });
    if (codeError) return res.status(400).json({ message: codeError });
    if (!Number.isInteger(durationYears) || durationYears < 1 || durationYears > 5) {
      return res.status(400).json({ message: "Duration must be between 1 and 5 whole years." });
    }

    if (!isValidId(departmentId)) return res.status(400).json({ message: "Please select a valid department." });
    const department = await Department.findOne({ _id: departmentId, status: true });
    if (!department) return res.status(400).json({ message: "Selected department is invalid or inactive." });

    const duplicate = await Course.findOne({
      _id: { $ne: req.params.id },
      $or: [{ courseCode: new RegExp("^" + code + "$", "i") }, { courseName: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }],
    });
    if (duplicate) return res.status(409).json({ message: "Another course already uses this name or code." });

    const updated = await Course.findByIdAndUpdate(
      req.params.id,
      { courseName: name, courseCode: code, durationYears, department: department._id },
      { new: true, runValidators: true }
    );
    if (!updated) return res.status(404).json({ message: "Course not found." });
    res.json({ message: "Course updated successfully.", course: updated });
  } catch (error) {
    console.error("Update Course:", error);
    res.status(500).json({ message: "Failed to update course." });
  }
});

// ======================= SUBJECT CRUD =======================
router.post("/subject", async (req, res) => {
  try {
    const subjectName = clean(req.body.subjectName);
    const subjectCode = clean(req.body.subjectCode).toUpperCase();
    const courseId = clean(req.body.courseId);
    const semester = Number(req.body.semester);
    const credits = Number(req.body.credits);
    const teacherId = clean(req.body.teacherId);

    const nameError = validateName(subjectName, "Subject name");
    const codeError = validateCode(subjectCode, "Subject code");
    if (nameError) return res.status(400).json({ message: nameError });
    if (codeError) return res.status(400).json({ message: codeError });
    if (!isValidId(courseId)) return res.status(400).json({ message: "Please select a valid course." });

    const course = await Course.findById(courseId);
    if (!course) return res.status(404).json({ message: "Selected course was not found." });

    if (!Number.isInteger(semester) || semester < 1 || semester > 20) {
      return res.status(400).json({ message: "Semester must be between 1 and 20." });
    }
    if (!Number.isInteger(credits) || credits < 1 || credits > 20) {
      return res.status(400).json({ message: "Credits must be between 1 and 20." });
    }

    const duplicate = await Subject.findOne({
      $or: [
        { subjectCode },
        { subjectName: new RegExp(`^${subjectName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), course: courseId, semester },
      ],
    });
    if (duplicate) return res.status(409).json({ message: "A subject with this code, or the same name in this course/semester, already exists." });

    let teacher = null;
    if (teacherId) {
      if (!isValidId(teacherId)) return res.status(400).json({ message: "Invalid teacher selected." });
      teacher = await User.findOne({ _id: teacherId, role: "teacher", status: true });
      if (!teacher) return res.status(400).json({ message: "Selected teacher is invalid or inactive." });
      await requireFacultyProgram(teacher, course);
    }

    const divisions = await validateAllocationDivisions({ semester }, course, req.body.divisions ?? [], {
      requireSelection: Boolean(teacher),
    });
    const subject = await Subject.create({
      subjectName,
      subjectCode,
      course: courseId,
      semester,
      credits,
      teacher: teacher?._id || null,
      divisions,
    });
    res.status(201).json({ message: "Subject registered successfully.", subject });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error("Create Subject:", error);
    res.status(500).json({ message: "Failed to create subject." });
  }
});

router.get("/subjects", async (req, res) => {
  try {
    const subjects = await Subject.find()
      .populate("course", "courseName courseCode durationYears")
      .populate("teacher", "name id_no department")
      .sort({ subjectCode: 1 })
      .lean();
    res.json(subjects);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch subjects." });
  }
});

router.put("/subject/:id", async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid subject ID." });

    const existing = await Subject.findById(req.params.id).lean();
    if (!existing) return res.status(404).json({ message: "Subject not found." });
    const subjectName = clean(req.body.subjectName);
    const subjectCode = clean(req.body.subjectCode).toUpperCase();
    const courseId = clean(req.body.courseId);
    const semester = Number(req.body.semester);
    const credits = Number(req.body.credits);
    const teacherId = clean(req.body.teacherId);

    const nameError = validateName(subjectName, "Subject name");
    const codeError = validateCode(subjectCode, "Subject code");
    if (nameError) return res.status(400).json({ message: nameError });
    if (codeError) return res.status(400).json({ message: codeError });
    if (!isValidId(courseId)) return res.status(400).json({ message: "Please select a valid course." });

    const course = await Course.findById(courseId);
    if (!course) return res.status(404).json({ message: "Selected course was not found." });
    if (!Number.isInteger(semester) || semester < 1 || semester > 20) {
      return res.status(400).json({ message: "Semester must be between 1 and 20." });
    }
    if (!Number.isInteger(credits) || credits < 1 || credits > 20) {
      return res.status(400).json({ message: "Credits must be between 1 and 20." });
    }

    const duplicate = await Subject.findOne({
      _id: { $ne: req.params.id },
      $or: [
        { subjectCode },
        { subjectName: new RegExp(`^${subjectName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), course: courseId, semester },
      ],
    });
    if (duplicate) return res.status(409).json({ message: "Another subject already uses this code or name in this course/semester." });

    let teacher = null;
    if (teacherId) {
      if (!isValidId(teacherId)) return res.status(400).json({ message: "Invalid teacher selected." });
      teacher = await User.findOne({ _id: teacherId, role: "teacher", status: true });
      if (!teacher) return res.status(400).json({ message: "Selected teacher is invalid or inactive." });
      const sameAllocation = idOf(existing.teacher) === teacherId && idOf(existing.course) === courseId && existing.semester === semester;
      await requireFacultyProgram(teacher, course, { preserveExisting: sameAllocation });
      if (!sameAllocation) await validateAllocationDivisions({ semester }, course, existing.divisions || []);
    }

    await protectAllocationTimetable(existing, { teacher: teacher?._id, course: courseId, semester, divisions: existing.divisions });
    if ((idOf(existing.course) !== courseId || existing.semester !== semester) && existing.divisions?.length) {
      return res.status(409).json({ message: "Resolve this subject’s division allocation before changing program or semester." });
    }
    const updated = await Subject.findByIdAndUpdate(
      req.params.id,
      { subjectName, subjectCode, course: courseId, semester, credits, teacher: teacher?._id || null },
      { new: true, runValidators: true }
    ).populate("course", "courseName courseCode durationYears").populate("teacher", "name id_no department");

    if (!updated) return res.status(404).json({ message: "Subject not found." });
    res.json({ message: "Subject updated successfully.", subject: updated });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error("Update Subject:", error);
    res.status(500).json({ message: "Failed to update subject." });
  }
});

router.delete("/subject/:id", async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid subject ID." });
    const subject = await Subject.findById(req.params.id);
    if (!subject) return res.status(404).json({ message: "Subject not found." });
    await Subject.findByIdAndDelete(req.params.id);
    res.json({ message: "Subject deleted successfully." });
  } catch (error) {
    console.error("Delete Subject:", error);
    res.status(500).json({ message: "Failed to delete subject." });
  }
});

router.put("/assign-subject", async (req, res) => {
  try {
    const subjectId = clean(req.body.subjectId);
    const teacherId = clean(req.body.teacherId);
    if (!isValidId(subjectId) || !isValidId(teacherId)) {
      return res.status(400).json({ message: "Please select a valid subject and teacher." });
    }

    const subject = await Subject.findById(subjectId).populate({ path: "course", select: "courseName courseCode department", populate: { path: "department", select: "departmentName departmentCode" } });
    if (!subject) return res.status(404).json({ message: "Subject not found." });

    const teacher = await User.findOne({ _id: teacherId, role: "teacher", status: true });
    if (!teacher) return res.status(400).json({ message: "Selected teacher is invalid or inactive." });
    const course = subject.course;
    if (!course) return res.status(409).json({ message: "The subject’s program is missing." });
    if ((req.body.courseId !== undefined && req.body.courseId !== idOf(course)) ||
        (req.body.semester !== undefined && Number(req.body.semester) !== subject.semester) ||
        (req.body.departmentId !== undefined && req.body.departmentId !== idOf(course.department))) {
      return res.status(400).json({ message: "Subject does not match the selected department, program and semester." });
    }
    const divisions = await validateAllocationDivisions(subject, course, req.body.divisions ?? subject.divisions, {
      requireSelection: idOf(subject.teacher) !== teacherId || req.body.divisions !== undefined,
    });
    const sameFaculty = idOf(subject.teacher) === teacherId;
    const sameDivisions = JSON.stringify([...subject.divisions].sort()) === JSON.stringify([...divisions].sort());
    if (sameFaculty && sameDivisions) return res.json({ message: "Allocation already saved.", subject });
    await requireFacultyProgram(teacher, course);
    await protectAllocationTimetable(subject, { teacher: teacherId, course: course._id, semester: subject.semester, divisions });
    const assigned = await Subject.findOneAndUpdate(
      { _id: subjectId, updatedAt: subject.updatedAt }, { teacher: teacherId, divisions },
      { new: true, runValidators: true }
    ).populate("course", "courseName courseCode durationYears").populate("teacher", "name id_no department");
    if (!assigned) return res.status(409).json({ message: "The allocation changed. Reload and retry." });

    await workspaceNotification({ event: "subject:" + subject._id + ":" + (subject.updatedAt?.getTime() || Date.now()), recipient: teacher._id, recipientRole: "teacher", type: "SUBJECT_ALLOCATION", title: "Subject allocation updated", message: subject.subjectName + " was allocated to you.", link: "/teacher/dashboard?open=subjects" });
    res.json({ message: "Teacher assigned successfully.", subject: assigned });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    res.status(500).json({ message: "Failed to assign teacher." });
  }
});

// ======================= TEACHER MANAGEMENT =======================
router.get("/teacher-next-id", async (_req, res) => {
  try {
    const ids = await User.find({ role: "teacher" }).select("id_no").lean();
    let max = 0;
    ids.forEach(({ id_no }) => { const match = /^TEA(\d+)$/i.exec(String(id_no || "").trim()); if (match) max = Math.max(max, Number(match[1])); });
    res.json({ suggestedId: `TEA${String(max + 1).padStart(3, "0")}` });
  } catch (_error) { res.status(500).json({ message: "Failed to generate suggested Faculty ID." }); }
});

const uploadRegistrationPhoto = (req, res, next) => {
  profileUpload.single("profilePhoto")(req, res, (error) => {
    if (!error) return next();
    if (error.code === "PROFILE_PHOTO_TYPE") return res.status(400).json({ field: "photo", message: error.message });
    if (!(error instanceof multer.MulterError)) return next(error);
    const message = error.code === "LIMIT_FILE_SIZE" ? "Profile photo must be 5 MB or smaller." : "Upload a single profile photo.";
    return res.status(400).json({ field: "photo", message });
  });
};

const registrationFieldError = (req, res) =>
  (field, message, status = 400) => {
    removeUploadedFile(req.file);
    return res.status(status).json({ field, message });
  };

router.post("/teacher", uploadRegistrationPhoto, async (req, res) => {
  const rejectField = registrationFieldError(req, res);
  try {
    const name = clean(req.body.name);
    const id_no = clean(req.body.id_no);
    const password = String(req.body.password ?? "");
    const departmentId = clean(req.body.departmentId);
    const email = clean(req.body.email).toLowerCase();
    const phone = String(req.body.phone ?? "");

    const nameError = validateName(name, "Faculty name");
    const idError = validateUserId(id_no, "Faculty ID");
    const passError = validateRegistrationPassword(password);
    if (nameError) return rejectField("name", nameError);
    if (idError) return rejectField("id_no", idError);
    if (!emailRegex.test(email) || email.length > 160) return rejectField("email", "Enter a valid faculty email address.");
    if (phone && !/^[0-9]{10}$/.test(phone)) return rejectField("phone", "Enter a 10-digit phone number.");
    if (passError) return rejectField("password", passError);
    if (!isValidId(departmentId)) return rejectField("department", "Select a valid department.");
    const selectedDepartment = await Department.findOne({ _id: departmentId, status: true });
    if (!selectedDepartment) return rejectField("department", "Selected department is invalid or inactive.");

    let facultyProgramIds;
    try {
      facultyProgramIds = await validateFacultyPrograms(req.body.facultyProgramIds, selectedDepartment._id);
    } catch (error) {
      if (error.status === 400) return rejectField("programIds", error.message);
      throw error;
    }

    if (await User.findOne({ id_no })) return rejectField("id_no", "This faculty ID is already in use.", 409);
    if (await findUserByEmail(email)) return rejectField("email", "This email address is already in use.", 409);

    const teacher = await User.create({
      name,
      id_no,
      email,
      phone,
      password: await bcrypt.hash(password, 10),
      role: "teacher",
      department: selectedDepartment.departmentName,
      departmentId: selectedDepartment._id,
      course: selectedDepartment.departmentName,
      facultyProgramIds,
      profilePhoto: req.file ? `/uploads/${req.file.filename}` : "",
      status: true,
    });

    res.status(201).json({ message: "Teacher registered successfully.", teacher: { ...teacher.toObject(), password: undefined } });
  } catch (error) {
    removeUploadedFile(req.file);
    if (error.status) return res.status(error.status).json({ message: error.message });
    if (error?.code === 11000) {
      if (error.keyPattern?.email || error.keyValue?.email) return res.status(409).json({ field: "email", message: "This email address is already in use." });
      if (error.keyPattern?.id_no || error.keyValue?.id_no) return res.status(409).json({ field: "id_no", message: "This faculty ID is already in use." });
      return res.status(409).json({ message: "This email address or ID is already in use." });
    }
    console.error("Create Teacher:", error);
    res.status(500).json({ message: "Failed to create teacher account." });
  }
});

router.get("/teachers", async (req, res) => {
  try {
    const [teachers, allocations, courses] = await Promise.all([
      User.find({ role: "teacher" }).select("-password").sort({ id_no: 1 }).lean(),
      Subject.find({ teacher: { $ne: null } }).select("teacher course").lean(),
      Course.find().select("department").lean(),
    ]);
    const byCourse = new Map(courses.map((course) => [idOf(course), course]));
    res.json(teachers.map((teacher) => {
      const derived = [...new Set(allocations.filter((item) => idOf(item.teacher) === idOf(teacher))
        .map((item) => idOf(item.course)))]
        .filter((id) => byCourse.has(id) && facultyHasProgram(teacher, byCourse.get(id), [id]));
      return { ...teacher, eligibleProgramIds: teacher.facultyProgramIds ?? derived,
        programMapping: teacher.facultyProgramIds?.length ? "configured" : derived.length ? "derived" : "unconfigured" };
    }));
  } catch (error) { res.status(500).json({ message: "Failed to fetch teachers." }); }
});

router.put("/teacher/:id", profileUpload.single("profilePhoto"), async (req, res) => {
  try {
    if (!isValidId(req.params.id)) { removeUploadedFile(req.file); return res.status(400).json({ message: "Invalid teacher ID." }); }

    const teacher = await User.findOne({ _id: req.params.id, role: "teacher" });
    if (!teacher) { removeUploadedFile(req.file); return res.status(404).json({ message: "Teacher not found." }); }

    const name = clean(req.body.name);
    const id_no = clean(req.body.id_no);
    const department = clean(req.body.departmentName || req.body.department);
    const departmentId = clean(req.body.departmentId);
    const email = clean(req.body.email).toLowerCase() || teacher.email;
    const phone = req.body.phone === undefined ? (teacher.phone || "") : clean(req.body.phone);
    const phoneError = validatePhone(phone);

    const nameError = validateName(name, "Teacher name");
    const idError = validateUserId(id_no, "Faculty ID");
    if (nameError || idError) { removeUploadedFile(req.file); return res.status(400).json({ message: nameError || idError }); }
    if (!emailRegex.test(email) || email.length > 160) { removeUploadedFile(req.file); return res.status(400).json({ message: "Please enter a valid teacher email address." }); }
    if (phoneError) { removeUploadedFile(req.file); return res.status(400).json({ message: phoneError }); }
    if (await findUserByEmail(email, teacher._id)) { removeUploadedFile(req.file); return res.status(409).json({ message: "This email address is already in use." }); }
    if (!isValidId(departmentId)) { removeUploadedFile(req.file); return res.status(400).json({ message: "Please select a valid department." }); }
    const selectedDepartment = await Department.findOne({ _id: departmentId, status: true });
    if (!selectedDepartment) { removeUploadedFile(req.file); return res.status(400).json({ message: "Selected department is invalid or inactive." }); }

    const departmentChanged = idOf(teacher.departmentId) !== idOf(selectedDepartment);
    if (req.body.facultyProgramIds !== undefined || departmentChanged) {
      const ids = await validateFacultyPrograms(req.body.facultyProgramIds, selectedDepartment._id);
      await protectFacultyDependencies(teacher, ids, selectedDepartment._id);
      teacher.facultyProgramIds = ids;
    }

    const duplicate = await User.findOne({ id_no, _id: { $ne: teacher._id } });
    if (duplicate) { removeUploadedFile(req.file); return res.status(409).json({ message: "This Faculty ID is already in use." }); }

    teacher.name = name;
    teacher.id_no = id_no;
    teacher.email = email;
    teacher.phone = phone;
    teacher.department = selectedDepartment.departmentName;
    teacher.departmentId = selectedDepartment._id;
    teacher.course = selectedDepartment.departmentName;
    if (req.file) teacher.profilePhoto = `/uploads/${req.file.filename}`;
    await teacher.save();

    res.json({ message: "Teacher updated successfully.", teacher: { ...teacher.toObject(), password: undefined } });
  } catch (error) {
    removeUploadedFile(req.file);
    if (error.status) return res.status(error.status).json({ message: error.message });
    if (error?.code === 11000) return res.status(409).json({ message: "This email address or Faculty ID is already in use." });
    console.error("Update Teacher:", error);
    res.status(500).json({ message: "Failed to update teacher." });
  }
});

// ======================= STUDENT MANAGEMENT =======================
router.get("/student-admission-years", (_req, res) => {
  res.set("Cache-Control", "no-store").json({ currentYear: currentAdmissionYear(), firstYear: FIRST_ADMISSION_YEAR });
});

router.get("/student-next-id", async (req, res) => {
  try {
    const courseId = clean(req.query.courseId);
    const departmentId = clean(req.query.departmentId);
    const admissionYear = clean(req.query.admissionYear);

    if (!isValidId(courseId) || !isValidId(departmentId)) {
      return res.status(400).json({
        message: "Select a valid course and department."
      });
    }

    const course = await Course.findById(courseId)
      .populate("department");

    if (!course?.department?.status ||
        String(course.department._id) !== departmentId) {
      return res.status(400).json({
        message: "Invalid course or department."
      });
    }

    const suggestedId = await previewEnrollment(
      course,
      admissionYear
    );

    res.set("Cache-Control", "no-store").json({
      suggestedId
    });

  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({
        message: error.message
      });
    }

    console.error("Enrollment Preview:", error);

    res.status(500).json({
      message: "Failed to generate enrollment preview."
    });
  }
});
router.post("/student", uploadRegistrationPhoto, async (req, res) => {
  const rejectField = registrationFieldError(req, res);
  try {
    const surname = clean(req.body.surname).toUpperCase();
    const firstName = clean(req.body.firstName).toUpperCase();
    const secondName = clean(req.body.secondName).toUpperCase();
    const lastName = clean(req.body.lastName).toUpperCase();
    const name = [surname, firstName, secondName].filter(Boolean).join(" ");
    const { courseId, departmentId, admissionYear = currentAdmissionYear() } = req.body;
    const password = String(req.body.password ?? "");
    const semester = Number(req.body.semester);
    const email = clean(req.body.email).toLowerCase();
    const phone = String(req.body.phone ?? "");
    const passError = validateRegistrationPassword(password);
    if (!surname || !/\p{L}/u.test(surname) || surname.length > 50) return rejectField("surname", "Enter a surname with letters, up to 50 characters.");
    if (!firstName || !/\p{L}/u.test(firstName) || firstName.length > 50) return rejectField("firstName", "Enter a first name with letters, up to 50 characters.");
    if (secondName && (!/\p{L}/u.test(secondName) || secondName.length > 50)) return rejectField("secondName", "Enter a second name with letters, up to 50 characters.");
    if (name.length > 100) return rejectField("firstName", "The full name must be 100 characters or fewer.");
    if (!emailRegex.test(email) || email.length > 160) return rejectField("email", "Enter a valid student email address.");
    if (phone && !/^[0-9]{10}$/.test(phone)) return rejectField("phone", "Enter a 10-digit phone number.");
    if (passError) return rejectField("password", passError);
    if (!isValidId(departmentId)) return rejectField("department", "Select an active department.");
    if (!isValidId(courseId)) return rejectField("course", "Select a degree program in this department.");

    const course = await Course.findById(courseId).populate("department");
    if (!course?.department?.status || String(course.department._id) !== departmentId) {
      return rejectField("course", "Select a degree program in this department.");
    }
    try {
      enrollmentPrefix(admissionYear, course.courseCode);
    } catch (error) {
      if (error.status === 400) return rejectField("admissionYear", error.message);
      throw error;
    }

    const maxSem = getTotalSemesters(course);
    if (!Number.isInteger(semester) || semester < 1 || semester > maxSem) return rejectField("semester", "Select a valid semester for this program.");
    if (await findUserByEmail(email)) return rejectField("email", "This email address is already in use.", 409);

    const division = clean(req.body.division).toUpperCase();
    if (division && !await Division.exists({ course: course.courseName, semester, name: division, active: true })) {
      return rejectField("division", "Select an active division for this program and semester.");
    }
    const id_no = await allocateEnrollment(course, admissionYear);
    const year = calculateYear(semester);
    const student = await User.create({
      name,
      surname,
      firstName,
      secondName,
      lastName,
      id_no,
      admissionYear: Number(admissionYear),
      admissionCourseId: course._id,
      enrollmentAudit: [{ action: "registered", actor: req.user.id, at: new Date(), semester, division }],
      email,
      phone,
      password: await bcrypt.hash(password, 10),
      role: "student",
      division,
      course: course.courseName,
      department: course.department?.departmentName || course.courseName,
      departmentId: course.department?._id || null,
      semester,
      year,
      profilePhoto: req.file ? `/uploads/${req.file.filename}` : "",
      status: true,
    });

    await workspaceNotification({ event: "enrollment:" + student._id, recipient: student._id, recipientRole: "student", type: "ENROLLMENT", title: "Enrollment confirmed", message: "Your campus enrollment is active. Review your academic profile.", link: "/student/dashboard?open=profile" });
    res.status(201).json({ message: "Student enrolled successfully.", student: { ...student.toObject(), password: undefined, enrollmentAudit: undefined } });
  } catch (error) {
    if (error?.code === 11000 && error.keyPattern?.email) return rejectField("email", "This email address is already in use.", 409);
    removeUploadedFile(req.file);
    if (error?.code === 11000) return res.status(409).json({ message: "This email address or enrollment number is already in use." });
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error("Create Student:", error);
    res.status(500).json({ message: "Failed to enroll student." });
  }
});

router.get("/students", async (req, res) => {
  try {
    const course = clean(req.query.course);
    const semester = clean(req.query.semester);
    const filter = { role: "student" };
    if (course && course !== "ALL") {
      filter.$or = [
        { course },
        { course: { $in: ["", null] }, department: course },
      ];
    }
    if (semester && semester !== "ALL") {
      const sem = Number(semester);
      if (!Number.isInteger(sem) || sem < 1 || sem > 20) return res.status(400).json({ message: "Invalid semester filter." });
      filter.semester = sem;
    }
    res.json(await User.find(filter).select("-password").sort({ id_no: 1 }).lean());
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch students." });
  }
});

router.put("/student/:id", profileUpload.single("profilePhoto"), async (req, res) => {
  try {
    if (!isValidId(req.params.id)) { removeUploadedFile(req.file); return res.status(400).json({ message: "Invalid student ID." }); }

    const student = await User.findOne({ _id: req.params.id, role: "student" }).select("+enrollmentAudit");
    if (!student) { removeUploadedFile(req.file); return res.status(404).json({ message: "Student not found." }); }

    const surname = req.body.surname !== undefined ? clean(req.body.surname).toUpperCase() : student.surname;
    const firstName = req.body.firstName !== undefined ? clean(req.body.firstName).toUpperCase() : student.firstName;
    const secondName = req.body.secondName !== undefined ? clean(req.body.secondName).toUpperCase() : student.secondName;
    const name = [surname, firstName, secondName].filter(Boolean).join(" ") || clean(req.body.name || student.name).toUpperCase();
    if (req.body.id_no !== undefined && clean(req.body.id_no) !== student.id_no) {
      removeUploadedFile(req.file);
      return res.status(400).json({ message: "Enrollment numbers cannot be changed." });
    }
    if (req.body.admissionYear !== undefined && Number(req.body.admissionYear) !== student.admissionYear) {
      removeUploadedFile(req.file);
      return res.status(400).json({ message: "The original admission year cannot be changed." });
    }
    const courseName = req.body.course === undefined ? student.course : clean(req.body.course);
    if (courseName !== student.course) {
      removeUploadedFile(req.file);
      return res.status(409).json({ message: "Course transfers require a separate academic review." });
    }
    const semester = Number(req.body.semester);
    const email = clean(req.body.email).toLowerCase() || student.email;
    const phone = req.body.phone === undefined ? (student.phone || "") : clean(req.body.phone);
    const phoneError = validatePhone(phone);

    const nameError = (!firstName || !surname) ? "Surname and first name are required." : validateName(name, "Student name");
    if (nameError) { removeUploadedFile(req.file); return res.status(400).json({ message: nameError }); }
    if (!emailRegex.test(email) || email.length > 160) { removeUploadedFile(req.file); return res.status(400).json({ message: "Please enter a valid student email address." }); }
    if (phoneError) { removeUploadedFile(req.file); return res.status(400).json({ message: phoneError }); }
    if (await findUserByEmail(email, student._id)) { removeUploadedFile(req.file); return res.status(409).json({ message: "This email address is already in use." }); }

    const course = await getCourseByName(courseName);
    if (!course) { removeUploadedFile(req.file); return res.status(400).json({ message: "Selected course does not exist." }); }

    const maxSem = getTotalSemesters(course);
    if (!Number.isInteger(semester) || semester < 1 || semester > maxSem) {
      removeUploadedFile(req.file);
      return res.status(400).json({ message: `Semester must be between 1 and ${maxSem}.` });
    }

    student.surname = surname;
    student.firstName = firstName;
    student.secondName = secondName;
    student.name = name;
    student.email = email;
    student.phone = phone;
    student.course = course.courseName;
    student.department = course.department?.departmentName || course.courseName;
    student.departmentId = course.department?._id || null;
    if (student.semester !== semester) {
      student.$where = { course: student.course, semester: student.semester, division: student.division || { $in: ["", null] } };
      if (student.division && !await Division.exists({ course: courseName, semester, name: student.division, active: true })) {
        student.division = "";
      }
      student.enrollmentAudit ??= [];
      student.enrollmentAudit.push({ action: "semester_changed", actor: req.user.id, at: new Date(), semester, division: student.division });
    }
    student.semester = semester;
    student.year = calculateYear(semester);
    if (req.file) student.profilePhoto = `/uploads/${req.file.filename}`;
    await student.save();

    res.json({ message: "Student record updated successfully.", student: { ...student.toObject(), password: undefined, enrollmentAudit: undefined } });
  } catch (error) {
    removeUploadedFile(req.file);
    if (error?.code === 11000) return res.status(409).json({ message: "This email address or enrollment number is already in use." });
    if (error.name === "DocumentNotFoundError") return res.status(409).json({ message: "Enrollment changed. Refresh and try again." });
    console.error("Update Student:", error);
    res.status(500).json({ message: "Failed to update student record." });
  }
});

// ======================= STATUS =======================
router.put("/toggle/:id", async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid user ID." });
    const user = await User.findById(req.params.id).select("+enrollmentAudit");
    if (!user) return res.status(404).json({ message: "User not found." });
    if (user.role === "admin" && user._id.toString() === req.user.id) {
      return res.status(400).json({ message: "You cannot deactivate your own admin account." });
    }
    user.$where = { status: user.status };
    user.status = !user.status;
    if (user.role === "student") {
      user.enrollmentAudit ??= [];
      user.enrollmentAudit.push({ action: "status_changed", actor: req.user.id, at: new Date(), active: user.status });
    }
    await user.save();
    res.json({ message: `${user.name} is now ${user.status ? "Active" : "Inactive"}.`, status: user.status, user: { ...user.toObject(), password: undefined, enrollmentAudit: undefined } });
  } catch (error) {
    if (error.name === "DocumentNotFoundError") return res.status(409).json({ message: "Status changed. Refresh and try again." });
    res.status(500).json({ message: "Failed to toggle user status." });
  }
});

// ======================= HELPDESK =======================
const pushHelpdeskHistory = ({ request, action, fromStatus, toStatus, actorType, actorName, staffId = null, note = "" }) => {
  if (!Array.isArray(request.history)) request.history = [];
  request.history.push({ action, fromStatus: fromStatus || "", toStatus: toStatus || "", actorType, actorName: actorName || "System", staffId, note: note || "", createdAt: new Date() });
};

router.get("/service-requests", async (req, res) => {
  try {
    const requests = await ServiceRequest.find()
      .populate({ path: "student", model: User, select: "name id_no course semester email profilePhoto" })
      .populate({ path: "assignedTo", model: User, select: "name id_no role department profilePhoto" })
      .populate({ path: "assignedStaff", model: HelpdeskStaff, select: "name staffId email mobile department active" })
      .sort({ createdAt: -1 })
      .lean();
    res.json(requests || []);
  } catch (error) {
    console.error("Fetch Helpdesk Requests:", error);
    res.status(500).json({ message: "Failed to load campus requests." });
  }
});

router.get("/service-staff", async (req, res) => {
  try {
    const filter = req.query.all === "true" ? {} : { active: true };
    const staff = await HelpdeskStaff.find(filter).sort({ active: -1, name: 1 }).lean();
    res.json(staff.map(sanitizeStaff));
  } catch (error) {
    console.error("Helpdesk Staff Fetch:", error);
    res.status(500).json({ message: "Failed to load helpdesk staff." });
  }
});

router.post("/service-staff", async (req, res) => {
  try {
    const name = clean(req.body.name);
    const staffId = clean(req.body.staffId).toUpperCase();
    const email = clean(req.body.email).toLowerCase();
    const password = String(req.body.password ?? "");
    const mobile = clean(req.body.mobile);
    const department = clean(req.body.department);

    if (name.length < 2 || name.length > 100) return res.status(400).json({ message: "Staff name must be between 2 and 100 characters." });
    const staffIdError = validateStaffId(staffId);
    if (staffIdError) return res.status(400).json({ message: staffIdError });
    if (!emailRegex.test(email)) return res.status(400).json({ message: "Please provide a valid staff email address." });
    const passError = validatePassword(password);
    if (passError) return res.status(400).json({ message: passError });
    if (mobile && !/^[0-9+()\-\s]{7,20}$/.test(mobile)) return res.status(400).json({ message: "Please provide a valid mobile number." });
    if (department.length < 2 || department.length > 100) return res.status(400).json({ message: "Department / type must be between 2 and 100 characters." });

    const [emailExisting, idExisting] = await Promise.all([
      HelpdeskStaff.findOne({ email }),
      HelpdeskStaff.findOne({ staffId }),
    ]);

    if (emailExisting) {
      if (!emailExisting.active) {
        if (idExisting && String(idExisting._id) !== String(emailExisting._id)) {
          return res.status(409).json({ message: "The Staff ID is already in use." });
        }
        emailExisting.name = name;
        emailExisting.staffId = staffId;
        emailExisting.mobile = mobile;
        emailExisting.department = department;
        emailExisting.password = await bcrypt.hash(password, 10);
        emailExisting.active = true;
        await emailExisting.save();
        return res.status(200).json({ message: "Inactive helpdesk staff reactivated and login credentials updated.", staff: sanitizeStaff(emailExisting) });
      }
      return res.status(409).json({ message: "A helpdesk staff member with this email already exists." });
    }

    if (idExisting) return res.status(409).json({ message: "This Staff ID is already in use." });

    const staff = await HelpdeskStaff.create({
      name,
      staffId,
      email,
      password: await bcrypt.hash(password, 10),
      mobile,
      department,
      active: true,
    });
    res.status(201).json({ message: "Helpdesk staff added successfully.", staff: sanitizeStaff(staff) });
  } catch (error) {
    console.error("Create Helpdesk Staff:", error);
    if (error?.code === 11000) return res.status(409).json({ message: "Staff ID or email is already in use." });
    res.status(500).json({ message: "Failed to add helpdesk staff." });
  }
});

router.put("/service-staff/:id", async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid staff ID." });
    const staff = await HelpdeskStaff.findById(req.params.id).select("+password");
    if (!staff) return res.status(404).json({ message: "Helpdesk staff member not found." });

    const name = clean(req.body.name);
    const staffId = clean(req.body.staffId).toUpperCase();
    const email = clean(req.body.email).toLowerCase();
    const password = String(req.body.password ?? "");
    const mobile = clean(req.body.mobile);
    const department = clean(req.body.department);

    if (name.length < 2 || name.length > 100) return res.status(400).json({ message: "Staff name must be between 2 and 100 characters." });
    const staffIdError = validateStaffId(staffId);
    if (staffIdError) return res.status(400).json({ message: staffIdError });
    if (!emailRegex.test(email)) return res.status(400).json({ message: "Please provide a valid staff email address." });
    if (password) {
      const passError = validatePassword(password);
      if (passError) return res.status(400).json({ message: passError });
    }
    if (mobile && !/^[0-9+()\-\s]{7,20}$/.test(mobile)) return res.status(400).json({ message: "Please provide a valid mobile number." });
    if (department.length < 2 || department.length > 100) return res.status(400).json({ message: "Department / type must be between 2 and 100 characters." });

    const [emailDuplicate, idDuplicate] = await Promise.all([
      HelpdeskStaff.findOne({ email, _id: { $ne: staff._id } }),
      HelpdeskStaff.findOne({ staffId, _id: { $ne: staff._id } }),
    ]);
    if (emailDuplicate) return res.status(409).json({ message: "Another helpdesk staff member already uses this email." });
    if (idDuplicate) return res.status(409).json({ message: "Another helpdesk staff member already uses this Staff ID." });

    staff.name = name;
    staff.staffId = staffId;
    staff.email = email;
    staff.mobile = mobile;
    staff.department = department;
    if (password) staff.password = await bcrypt.hash(password, 10);
    await staff.save();

    res.json({ message: "Helpdesk staff updated successfully.", staff: sanitizeStaff(staff) });
  } catch (error) {
    console.error("Update Helpdesk Staff:", error);
    if (error?.code === 11000) return res.status(409).json({ message: "Staff ID or email is already in use." });
    res.status(500).json({ message: "Failed to update helpdesk staff." });
  }
});

router.patch("/service-staff/:id/status", async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid staff ID." });
    const staff = await HelpdeskStaff.findById(req.params.id);
    if (!staff) return res.status(404).json({ message: "Helpdesk staff member not found." });
    const active = Boolean(req.body.active);
    if (!active) {
      const activeAssignments = await ServiceRequest.countDocuments({
        assignedStaff: staff._id,
        status: { $in: ["Assigned", "In Progress", "Awaiting Verification"] },
      });
      if (activeAssignments > 0) return res.status(409).json({ message: "This staff member has active helpdesk assignments. Reassign those tickets before deactivation." });
    }
    staff.active = active;
    await staff.save();
    res.json({ message: active ? "Staff member activated." : "Staff member deactivated.", staff });
  } catch (error) {
    console.error("Staff Status:", error);
    res.status(500).json({ message: "Failed to update staff status." });
  }
});

router.delete("/service-staff/:id", async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid staff ID." });
    const staff = await HelpdeskStaff.findById(req.params.id);
    if (!staff) return res.status(404).json({ message: "Helpdesk staff member not found." });
    const activeAssignments = await ServiceRequest.countDocuments({ assignedStaff: staff._id, status: { $in: ["Assigned", "In Progress", "Awaiting Verification"] } });
    if (activeAssignments > 0) return res.status(409).json({ message: "This staff member has active assignments. Reassign the tickets first." });
    staff.active = false;
    await staff.save();
    res.json({ message: "Staff member deactivated successfully." });
  } catch (error) {
    console.error("Deactivate Staff:", error);
    res.status(500).json({ message: "Failed to deactivate staff member." });
  }
});

const getHelpdeskRequestForAdmin = async (id) => ServiceRequest.findById(id)
  .populate("student", "name id_no course semester email")
  .populate("assignedStaff", "name staffId email mobile department active");

router.put("/service-requests/:id/assign", async (req, res) => {
  try {
    if (!isValidId(req.params.id) || !isValidId(req.body.staffId)) return res.status(400).json({ message: "Invalid request or staff ID." });
    const [request, staff] = await Promise.all([
      getHelpdeskRequestForAdmin(req.params.id),
      HelpdeskStaff.findOne({ _id: req.body.staffId, active: true }).lean(),
    ]);
    if (!request) return res.status(404).json({ message: "Helpdesk request not found." });
    if (!staff) return res.status(404).json({ message: "Selected helpdesk staff member was not found or is inactive." });
    if (request.assignedStaff) return res.status(409).json({ message: "This request is already assigned. Use Reassign Staff to change the assigned person." });

    const previousStatus = request.status;
    request.assignedStaff = staff._id;
    request.assignedAt = new Date();
    request.acceptedAt = null;
    request.verificationSubmittedAt = null;
    request.fixedAt = null;
    request.status = "Assigned";
    pushHelpdeskHistory({ request, action: "Request assigned", fromStatus: previousStatus, toStatus: "Assigned", actorType: "admin", actorName: req.user.id, staffId: staff._id, note: `Assigned to ${staff.name}.` });
    await request.save();

    const freshRequest = await getHelpdeskRequestForAdmin(request._id);
    let emailResult = { sent: false, skipped: false, failed: false };
    try { emailResult = await sendHelpdeskAssignmentEmail({ staff, request: freshRequest }); }
    catch (emailError) { console.error("Helpdesk assignment email error:", emailError); emailResult = { sent: false, skipped: false, failed: true, error: emailError.message }; }

    const admins = await User.find({ role: "admin", status: true }).select("_id").lean();
    if (admins.length) await Notification.insertMany(admins.map((admin) => ({ recipient: admin._id, recipientRole: "admin", type: "HELPDESK", title: "Helpdesk Request Assigned", message: `${request.category} request ${request._id} assigned to ${staff.name}.`, link: `/admin/dashboard?open=helpdesk&ticketId=${request._id}` })));

    await workspaceNotification({ event: "helpdesk:" + request._id + ":" + request.history.length + ":" + request.status, recipient: staff._id, recipientRole: "staff", type: "HELPDESK", title: "Helpdesk update", message: "A request has been assigned to you.", link: "/staff/helpdesk?ticketId=" + request._id });
    res.json({ message: "Helpdesk request assigned successfully.", emailSent: Boolean(emailResult.sent), emailSkipped: Boolean(emailResult.skipped), emailFailed: Boolean(emailResult.failed), emailError: emailResult.error || "", staff, request: freshRequest });
  } catch (error) {
    console.error("Assign Helpdesk Request:", error);
    res.status(500).json({ message: error.message || "Failed to assign helpdesk request." });
  }
});

router.put("/service-requests/:id/reassign", async (req, res) => {
  try {
    if (!isValidId(req.params.id) || !isValidId(req.body.staffId)) return res.status(400).json({ message: "Invalid request or staff ID." });
    const reason = clean(req.body.reason);
    if (reason.length < 5 || reason.length > 500) return res.status(400).json({ message: "Reassignment reason must be between 5 and 500 characters." });

    const [request, newStaff] = await Promise.all([
      getHelpdeskRequestForAdmin(req.params.id),
      HelpdeskStaff.findOne({ _id: req.body.staffId, active: true }).lean(),
    ]);
    if (!request) return res.status(404).json({ message: "Helpdesk request not found." });
    if (!request.assignedStaff) return res.status(400).json({ message: "This request has not been assigned yet. Use Assign Staff first." });
    if (!newStaff) return res.status(404).json({ message: "Selected helpdesk staff member was not found or is inactive." });
    if (String(request.assignedStaff._id) === String(newStaff._id)) return res.status(400).json({ message: "Please choose a different staff member." });

    const previousStaff = request.assignedStaff;
    const previousStatus = request.status;
    request.assignedStaff = newStaff._id;
    request.assignedAt = new Date();
    request.acceptedAt = null;
    request.verificationSubmittedAt = null;
    request.status = "Assigned";
    pushHelpdeskHistory({ request, action: "Request reassigned", fromStatus: previousStatus, toStatus: "Assigned", actorType: "admin", actorName: req.user.id, staffId: newStaff._id, note: `${previousStaff.name} → ${newStaff.name}. Reason: ${reason}` });
    await request.save();

    const freshRequest = await getHelpdeskRequestForAdmin(request._id);
    let emailResult = { sent: false, skipped: false, failed: false };
    try { emailResult = await sendHelpdeskAssignmentEmail({ staff: newStaff, request: freshRequest, reassigned: true, reason }); }
    catch (emailError) { console.error("Helpdesk reassign email error:", emailError); emailResult = { sent: false, skipped: false, failed: true, error: emailError.message }; }

    const admins = await User.find({ role: "admin", status: true }).select("_id").lean();
    if (admins.length) await Notification.insertMany(admins.map((admin) => ({ recipient: admin._id, recipientRole: "admin", type: "HELPDESK", title: "Helpdesk Request Reassigned", message: `${request._id} was reassigned from ${previousStaff.name} to ${newStaff.name}.`, link: `/admin/dashboard?open=helpdesk&ticketId=${request._id}` })));

    await workspaceNotification({ event: "helpdesk:" + request._id + ":" + request.history.length + ":" + request.status, recipient: newStaff._id, recipientRole: "staff", type: "HELPDESK", title: "Helpdesk update", message: "A request has been reassigned to you.", link: "/staff/helpdesk?ticketId=" + request._id });
    res.json({ message: "Helpdesk request reassigned successfully.", emailSent: Boolean(emailResult.sent), emailSkipped: Boolean(emailResult.skipped), emailFailed: Boolean(emailResult.failed), emailError: emailResult.error || "", previousStaff, staff: newStaff, request: freshRequest });
  } catch (error) {
    console.error("Reassign Helpdesk Request:", error);
    res.status(500).json({ message: error.message || "Failed to reassign helpdesk request." });
  }
});

router.put("/service-requests/:id/verify", async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid request ID." });
    const action = clean(req.body.action).toLowerCase();
    const request = await getHelpdeskRequestForAdmin(req.params.id);
    if (!request) return res.status(404).json({ message: "Helpdesk request not found." });

    if (action === "approve") {
      if (request.status !== "Awaiting Verification") return res.status(409).json({ message: "Only requests awaiting verification can be approved." });
      const previousStatus = request.status;
      request.status = "Fixed";
      request.fixedAt = new Date();
      pushHelpdeskHistory({ request, action: "Admin approved completion", fromStatus: previousStatus, toStatus: "Fixed", actorType: "admin", actorName: req.user.id, staffId: request.assignedStaff?._id || null, note: "Admin verified the submitted resolution and proof." });
      await request.save();
      await Notification.create({ recipient: request.student._id, recipientRole: "student", type: "HELPDESK", title: "Helpdesk Request Resolved", message: `Your ${request.category} request ${request._id} has been resolved and closed.`, link: `/student/dashboard?open=helpdesk&ticketId=${request._id}` });
    await workspaceNotification({ event: "helpdesk:" + request._id + ":" + request.history.length + ":" + request.status, recipient: request.assignedStaff?._id, recipientRole: "staff", type: "HELPDESK", title: "Helpdesk update", message: "Your completion proof was verified.", link: "/staff/helpdesk?ticketId=" + request._id });
      return res.json({ message: "Request approved and closed.", request: await getHelpdeskRequestForAdmin(request._id) });
    }

    if (action === "return") {
      if (request.status !== "Awaiting Verification") return res.status(409).json({ message: "Only requests awaiting verification can be returned." });
      const note = clean(req.body.note);
      if (note.length < 5 || note.length > 1000) return res.status(400).json({ message: "Return note must be between 5 and 1000 characters." });
      const previousStatus = request.status;
      request.status = "In Progress";
      request.adminNote = note;
      request.verificationSubmittedAt = null;
      pushHelpdeskHistory({ request, action: "Admin returned for more work", fromStatus: previousStatus, toStatus: "In Progress", actorType: "admin", actorName: req.user.id, staffId: request.assignedStaff?._id || null, note });
      await request.save();
      if (request.assignedStaff) await Notification.create({ recipient: request.student._id, recipientRole: "student", type: "HELPDESK", title: "More Helpdesk Work Required", message: `Your ${request.category} request needs additional work before it can be closed.`, link: `/student/dashboard?open=helpdesk&ticketId=${request._id}` });
    await workspaceNotification({ event: "helpdesk:" + request._id + ":" + request.history.length + ":" + request.status, recipient: request.assignedStaff?._id, recipientRole: "staff", type: "HELPDESK", title: "Helpdesk update", message: "A request was returned for further work.", link: "/staff/helpdesk?ticketId=" + request._id });
      return res.json({ message: "Request returned to staff for more work.", request: await getHelpdeskRequestForAdmin(request._id) });
    }

    return res.status(400).json({ message: "Invalid verification action." });
  } catch (error) {
    console.error("Verify Helpdesk Request:", error);
    res.status(500).json({ message: error.message || "Failed to verify helpdesk request." });
  }
});

// Backward-compatible status endpoint retained for existing admin UI/clients.
router.put("/service-requests/:id/status", async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid request ID." });
    const allowed = ["Pending Review", "Assigned", "In Progress", "Awaiting Verification", "Fixed", "Rejected"];
    const status = clean(req.body.status);
    if (!allowed.includes(status)) return res.status(400).json({ message: "Invalid status value." });
    const request = await ServiceRequest.findById(req.params.id).populate("student", "name id_no");
    if (!request) return res.status(404).json({ message: "Helpdesk request not found." });
    const previousStatus = request.status;
    request.status = status;
    if (req.body.adminNote !== undefined) request.adminNote = clean(req.body.adminNote);
    if (status === "Rejected") request.rejectionReason = clean(req.body.rejectionReason);
    pushHelpdeskHistory({ request, action: "Admin changed status", fromStatus: previousStatus, toStatus: status, actorType: "admin", actorName: req.user.id, staffId: request.assignedStaff || null, note: request.adminNote || request.rejectionReason || "" });
    await request.save();
    if (request.student) await Notification.create({ recipient: request.student._id, recipientRole: "student", type: "HELPDESK", title: "Helpdesk Updated", message: `Your ${request.category || "campus"} request is now ${status}.`, link: `/student/dashboard?open=helpdesk&ticketId=${request._id}` });
    res.json({ message: "Helpdesk status updated successfully.", request });
  } catch (error) {
    console.error("Update Helpdesk Status:", error);
    res.status(500).json({ message: error.message || "Failed to update helpdesk status." });
  }
});

// ======================= ANNOUNCEMENTS =======================
router.post("/announcements", announcementUpload.single("attachment"), async (req,res)=>{
  try {
    const title=clean(req.body.title); const message=clean(req.body.message); const audience=clean(req.body.audience)||"all";
    const type=clean(req.body.type)||"Announcement"; const targetCourse=clean(req.body.targetCourse)||"ALL";
    const targetSemester=Number(req.body.targetSemester||0); const eventDate=clean(req.body.eventDate); const eventTime=clean(req.body.eventTime);
    if(title.length<2||title.length>160) return res.status(400).json({message:"Announcement title must be 2–160 characters."});
    if(message.length<2||message.length>1000) return res.status(400).json({message:"Announcement message must be 2–1000 characters."});
    if(!["all","students","teachers"].includes(audience)) return res.status(400).json({message:"Invalid audience."});
    if(!Number.isInteger(targetSemester)||targetSemester<0||targetSemester>20) return res.status(400).json({message:"Invalid semester target."});
    if(targetCourse!=="ALL" && !(await Course.findOne({courseName:targetCourse}))) return res.status(400).json({message:"Selected target course does not exist."});
    if(eventDate && Number.isNaN(new Date(`${eventDate}T${eventTime||"09:00"}`).getTime())) return res.status(400).json({message:"Please provide a valid calendar date."});
    const roles = audience==="all"?["student","teacher"]:audience==="students"?["student"]:["teacher"];
    const users = await User.find({ role:{ $in:roles }, status:true }).select("_id role course department semester").lean();
    const normalize=(v)=>String(v||"").toLowerCase().replace(/[^a-z0-9]/g,"");
    const filtered=users.filter(u=>{ if(targetSemester && Number(u.semester)!==targetSemester) return false; if(targetCourse==="ALL") return true; return [u.course,u.department].map(normalize).includes(normalize(targetCourse)); });
    const attachmentUrl=req.file?`/uploads/${req.file.filename}`:""; const attachmentName=req.file?.originalname||"";
    const notifications=filtered.map(u=>({ recipient:u._id, recipientRole:u.role, type:type.toUpperCase().replace(/[^A-Z0-9]+/g,"_").slice(0,50), title, message, link:u.role==="student"?"/student/dashboard?open=calendar":"/teacher/dashboard?open=calendar", attachmentUrl, attachmentName }));
    if(notifications.length) await Notification.insertMany(notifications);
    if(eventDate){
      const d=new Date(`${eventDate}T${eventTime||"09:00"}`);
      let category="General Event"; if(type==="Holiday") category="Holiday"; else if(type==="Exam") category="Internal Exam";
      await CalendarEvent.create({ title, date:d, category, targetCourse, targetSemester, targetRoles:roles });
    }
    res.status(201).json({message:`Announcement sent to ${notifications.length} recipient(s).`, recipients:notifications.length});
  }catch(err){ if(req.file?.path) removeUploadedFile(req.file); console.error("Announcement Error:",err); res.status(500).json({message:err.message||"Failed to send announcement."}); }
});

// ======================= CALENDAR =======================
router.get("/calendar-events", async (req, res) => {
  try { res.json(await CalendarEvent.find().sort({ date: 1 }).lean()); }
  catch (error) { res.status(500).json({ message: "Failed to fetch calendar events." }); }
});

router.post("/calendar-event", async (req, res) => {
  try {
    const title = clean(req.body.title);
    const date = clean(req.body.date);
    const category = clean(req.body.category);
    const customCategory = clean(req.body.customCategory);
    const color = clean(req.body.color) || "#3B82F6";
    const targetCourse = clean(req.body.targetCourse) || "ALL";
    const targetSemester = Number(req.body.targetSemester || 0);

    const allowedCategories = [
      "Holiday",
      "Internal Exam",
      "External Exam",
      "Event",
      "Seminar",
      "Sports Event",
      "Hackathon",
      "Workshop",
      "Assignment Deadline",
      "Quiz",
      "Other",
    ];

    if (title.length < 2 || title.length > 160) {
      return res.status(400).json({ message: "Event title must be between 2 and 160 characters." });
    }

    const parsed = new Date(date);
    if (!date || Number.isNaN(parsed.getTime())) {
      return res.status(400).json({ message: "Please provide a valid event date." });
    }

    if (!allowedCategories.includes(category)) {
      return res.status(400).json({ message: "Invalid calendar category." });
    }

    if (category === "Other" && (customCategory.length < 2 || customCategory.length > 80)) {
      return res.status(400).json({ message: "Custom event type must be between 2 and 80 characters." });
    }

    if (!/^#[0-9A-Fa-f]{6}$/.test(color)) {
      return res.status(400).json({ message: "Please provide a valid 6-digit hex color." });
    }

    if (!Number.isInteger(targetSemester) || targetSemester < 0 || targetSemester > 20) {
      return res.status(400).json({ message: "Invalid target semester." });
    }

    if (targetCourse !== "ALL") {
      const course = await Course.findOne({ courseName: targetCourse });
      if (!course) return res.status(400).json({ message: "Selected target course does not exist." });
      const maxSem = getTotalSemesters(course);
      if (targetSemester > maxSem) {
        return res.status(400).json({ message: `Target semester must be 0 or between 1 and ${maxSem}.` });
      }
    }

    const event = await CalendarEvent.create({
      title,
      date: parsed,
      category,
      customCategory: category === "Other" ? customCategory : "",
      color,
      targetCourse,
      targetSemester,
      targetRoles: ["admin", "teacher", "student"],
    });

    // A manually created student-facing calendar event also creates a notification.
    const recipients = await User.find({
      role: { $in: ["student", "teacher"] },
      status: true,
      ...(targetCourse === "ALL" ? {} : {
        $or: [{ course: targetCourse }, { department: targetCourse }],
      }),
      ...(targetSemester === 0 ? {} : { semester: targetSemester }),
    }).select("_id role").lean();

    if (recipients.length) {
      const displayCategory = category === "Other" && customCategory ? customCategory : category;
      await Notification.create(
        recipients.map((recipient) => ({
          recipient: recipient._id,
          recipientRole: recipient.role,
          type: "CALENDAR_EVENT",
          title,
          message: `${displayCategory} scheduled for ${parsed.toLocaleDateString()}.`,
          link: recipient.role === "student" ? "/student/dashboard?open=calendar" : "/teacher/dashboard",
          isRead: false,
        })),
      );
    }

    res.status(201).json({ message: "Calendar event published successfully.", event });
  } catch (error) {
    console.error("Create Calendar Event:", error);
    res.status(500).json({ message: error.message || "Failed to create calendar event." });
  }
});

router.delete("/calendar-event/:id", async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid event ID." });
    const deleted = await CalendarEvent.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: "Calendar event not found." });
    res.json({ message: "Event removed successfully." });
  } catch (error) { res.status(500).json({ message: "Failed to delete calendar event." }); }
});


// ==========================================
// 8. COURSE TRACKER MANAGER (ADMIN)
// ==========================================
router.get("/course-trackers", authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Admins only." });
    }

    const trackers = await CourseTracker.find()
      .populate("subject", "subjectName subjectCode semester course")
      .sort({ updatedAt: -1 })
      .lean();

    res.status(200).json(trackers || []);
  } catch (err) {
    console.error("Fetch Course Trackers Error:", err);
    res.status(500).json({ message: "Failed to load course trackers." });
  }
});

router.get("/course-trackers/:subjectId", authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Admins only." });
    }

    const tracker = await CourseTracker.findOne({ subject: req.params.subjectId })
      .populate("subject", "subjectName subjectCode semester course")
      .lean();

    res.status(200).json(tracker || null);
  } catch (err) {
    console.error("Fetch Course Tracker Error:", err);
    res.status(500).json({ message: "Failed to load course tracker." });
  }
});

router.put("/course-trackers/:subjectId", authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Admins only." });
    }

    const { units, published } = req.body;
    const subject = await Subject.findById(req.params.subjectId).populate("course", "courseName durationYears").lean();

    if (!subject) return res.status(404).json({ message: "Subject not found." });

    if (!Array.isArray(units) || units.length === 0) {
      return res.status(400).json({ message: "Add at least one unit." });
    }
    if (units.length > 50) {
      return res.status(400).json({ message: "Maximum 50 units are allowed." });
    }

    const cleanedUnits = units.map((unit, unitIndex) => {
      const title = String(unit?.title || "").trim();
      if (title.length < 2 || title.length > 150) {
        throw new Error(`Unit ${unitIndex + 1} title must be 2-150 characters.`);
      }

      const subUnits = Array.isArray(unit?.subUnits) ? unit.subUnits : [];
      if (subUnits.length > 100) {
        throw new Error(`Unit ${unitIndex + 1} cannot contain more than 100 subunits.`);
      }

      return {
        title,
        order: unitIndex,
        subUnits: subUnits.map((sub, subIndex) => {
          const subTitle = String(sub?.title || "").trim();
          if (subTitle.length < 2 || subTitle.length > 150) {
            throw new Error(`Subunit ${unitIndex + 1}.${subIndex + 1} title must be 2-150 characters.`);
          }
          return { title: subTitle, order: subIndex };
        }),
      };
    });

    const existingTracker = await CourseTracker.findOne({ subject: subject._id }).lean();
    const validKeys = new Set();
    cleanedUnits.forEach((unit, unitIndex) => {
      (unit.subUnits || []).forEach((_, subIndex) => validKeys.add(`${unitIndex}-${subIndex}`));
    });
    const preservedCompleted = (existingTracker?.completedSubUnits || []).filter((key) => validKeys.has(key));

    const tracker = await CourseTracker.findOneAndUpdate(
      { subject: subject._id },
      { $set: { units: cleanedUnits, completedSubUnits: preservedCompleted, published: Boolean(published) } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    ).populate("subject", "subjectName subjectCode semester course");

    res.status(200).json({ message: published ? "Course tracker published successfully." : "Course tracker saved as draft.", tracker });
  } catch (err) {
    console.error("Save Course Tracker Error:", err);
    res.status(400).json({ message: err.message || "Failed to save course tracker." });
  }
});

module.exports = router;
