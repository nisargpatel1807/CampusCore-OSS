const { visibleToDivision } = require("../utils/courseworkAudience");
const Assignment = require("../models/Assignment");
const Material = require("../models/Material");
const Submission = require("../models/Submission");
const Subject = require("../models/Subject");
const User = require("../models/user");
const ServiceRequest = require("../models/ServiceRequest");
const Notice = require("../models/Notice");
const Notification = require("../models/Notification");
const jwt = require("jsonwebtoken");
const auth = require("./authMiddleware");
const staffAuth = require("./helpdeskStaffAuth");
const { studentSubjects } = require("../utils/courseworkEnrollment");

const privatePrefix = "coursework-";

async function protectCourseworkUpload(req, res, next) {
  try {
    const requested = decodeURIComponent(req.path);
    if (!/^\/(?:helpdesk-proofs\/)?[a-zA-Z0-9_.-]+$/.test(requested) ||
        requested.endsWith(".") || /(?:^|\/)\.{1,2}(?:\/|$)/.test(requested)) {
      return res.sendStatus(404);
    }

    const fileUrl = "/uploads" + requested;
    res.set("Cache-Control", "private, no-store");
    res.vary("Authorization");
    const bearer = req.get("Authorization")?.replace(/^Bearer /, "");
    // The unverified claim only selects a verifier. Both verifiers check signature and role.
    const verify = bearer && jwt.decode(bearer)?.role === "helpdesk_staff" ? staffAuth : auth;
    return verify(req, res, () => {
      authorizeFile(req, fileUrl).then((allowed) => {
        if (!allowed) return res.sendStatus(404);
        if (!/\.(?:jpe?g|png|webp)$/i.test(requested)) res.attachment(requested.split("/").pop());
        next();
      }).catch(next);
    });
  } catch (error) {
    if (error instanceof URIError) return res.sendStatus(404);
    next(error);
  }
}

async function authorizeFile(req, fileUrl) {
  const ticket = {
    $or: [{ photoUrl: fileUrl }, { photoUrls: fileUrl }, { resolutionPhotos: fileUrl }],
  };
  if (req.helpdeskStaff) {
    return ServiceRequest.exists({ ...ticket, assignedStaff: req.helpdeskStaff._id });
  }

  const { id, role } = req.user;
  if (role === "admin" || role === "student") {
    if (await ServiceRequest.exists({ ...ticket, ...(role === "student" && { student: id }) })) return true;
  }
  if (fileUrl.startsWith("/uploads/helpdesk-proofs/")) return false;
  const lookup = { fileUrl };
  const [assignment, material, submission] = await Promise.all([
    Assignment.findOne(lookup).select("subject divisions teacher uploadedBy publishDate").lean(),
    Material.findOne(lookup).select("subject divisions teacher uploadedBy").lean(),
    Submission.findOne(lookup).select("assignment student").lean(),
  ]);
  const coursework = assignment || material || submission;
  if (coursework) return authorize(req.user, coursework, submission);
  if (fileUrl.startsWith("/uploads/" + privatePrefix)) return false;

  if (await User.exists({ profilePhoto: fileUrl, ...(role !== "admin" && { _id: id }) })) return true;
  const notice = await Notice.findOne({ attachmentUrl: fileUrl }).lean();
  if (notice) {
    if (role === "admin") return String(notice.createdBy) === id;
    if (notice.audience !== "all" && notice.audience !== role + "s") return false;
    const user = await User.findById(id).select("course department semester").lean();
    return Boolean(user && [user.course, user.department, "ALL"].includes(notice.targetCourse) &&
      (notice.targetSemester === 0 || Number(user.semester) === notice.targetSemester));
  }
  return Notification.exists({ attachmentUrl: fileUrl, recipient: id, recipientRole: role });
}

async function authorize(session, record, submission) {
  const user = await User.findById(session.id).select("role status course departmentId semester division").lean();
  if (!user || user.status === false || user.role !== session.role) return false;
  const assignment = submission && await Assignment.findById(submission.assignment).select("subject divisions teacher uploadedBy").lean();
  const subjectId = assignment?.subject || record.subject;
  if (!subjectId) return false;

  if (user.role === "student") {
    if (submission) return String(submission.student) === String(user._id);
    if (new Date(record.publishDate) > new Date() || !visibleToDivision(record, user)) return false;
    return (await studentSubjects(user)).some((subject) => String(subject._id) === String(subjectId));
  }
  if (user.role === "teacher") {
    if (submission) return String(assignment?.teacher) === String(user._id);
    return Boolean(await Subject.exists({ _id: subjectId, teacher: user._id }));
  }
  return false;
}

module.exports = { protectCourseworkUpload, privatePrefix };
