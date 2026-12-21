const { readRuntime } = require("../config/runtime");
const { findAccount } = require("../utils/studentEnrollment");
const router = require("express").Router();
const bcrypt = require("bcryptjs");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const User = require("../models/user");
const OtpChallenge = require("../models/OtpChallenge");
const authMiddleware = require("../middleware/authMiddleware");
const requireRole = require("../middleware/roleMiddleware");
const { validateNewPassword, isVerifiablePassword } = require("../utils/passwordPolicy");
const { signAccountToken, passwordVersion } = require("../utils/accountSession");
const reserveAttempt = require("../utils/authAttempts");
const { sendAccountOtpEmail, sendPasswordChangedEmail } = require("../services/emailService");

const JWT_SECRET = readRuntime().jwtSecret;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_TTL_MS = 10 * 60 * 1000;
const RESEND_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const clean = (v) => String(v ?? "").trim();
const normalizeEmail = (v) => clean(v).toLowerCase();
const otpHash = (otp) => crypto.createHash("sha256").update(`${otp}:${process.env.OTP_PEPPER || JWT_SECRET}`).digest("hex");
const publicUser = (u) => ({ id: u._id, name: u.name, id_no: u.id_no, email: u.email, phone: u.phone || "", role: u.role, department: u.department, course: u.course, semester: u.semester, year: u.year, division: u.division, status: u.status, profilePhoto: u.profilePhoto || "" });
const uploadDir = path.join(__dirname, "../uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
const photoStorage = multer.diskStorage({ destination: (_req, _file, cb) => cb(null, uploadDir), filename: (_req, file, cb) => cb(null, `profile-${Date.now()}-${crypto.randomBytes(5).toString("hex")}${path.extname(file.originalname).toLowerCase()}`) });
const photoUpload = multer({ storage: photoStorage, limits: { fileSize: 5 * 1024 * 1024, files: 1 }, fileFilter: (_req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const allowed = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
  if (!allowed[ext] || allowed[ext] !== file.mimetype) return cb(new Error("Profile photo must be a valid JPG, PNG or WEBP image (maximum 5 MB)."));
  cb(null, true);
} });
const makeOtp = () => String(crypto.randomInt(100000, 1000000));

router.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

function replyAuthError(res, error, fallback) {
  if (error.retryAfter) res.set("Retry-After", String(error.retryAfter));
  return res.status(error.status || 503).json({ message: error.status ? error.message : fallback });
}

function expectedError(status, message) {
  return Object.assign(new Error(message), { status });
}

async function sendOtpFor(user, purpose, targetEmail) {
  const otp = makeOtp();
  const sentAt = new Date();
  const challenge = {
    userId: user._id, purpose, targetEmail, otpHash: otpHash(otp),
    expiresAt: new Date(sentAt.getTime() + OTP_TTL_MS), sentAt, attempts: 0,
    verifiedAt: null, consumedAt: null, resetGrantHash: null,
    credentialVersion: purpose === "password-reset" ? passwordVersion(user.password) : null,
  };
  try {
    await OtpChallenge.findOneAndUpdate({
      userId: user._id, purpose, sentAt: { $lte: new Date(sentAt.getTime() - RESEND_MS) },
    }, { $set: challenge }, { upsert: true, new: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
    throw Object.assign(expectedError(429, "Wait at least 60 seconds between OTP requests."), { retryAfter: 60 });
  }
  try { await sendAccountOtpEmail({ to: targetEmail, otp, purpose }); }
  catch (error) {
    await OtpChallenge.deleteOne({ userId: user._id, purpose, sentAt, otpHash: challenge.otpHash });
    throw error;
  }
}

const grantHash = (grant, password) => otpHash("reset:" + grant + ":" + passwordVersion(password));

async function verifyChallenge(user, purpose, otp, targetEmail) {
  if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) throw expectedError(400, "Enter a six-digit verification code.");
  const query = {
    userId: user._id, purpose, ...(targetEmail && { targetEmail }),
    ...(purpose === "password-reset" && { credentialVersion: passwordVersion(user.password) }),
    expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_ATTEMPTS }, consumedAt: null, verifiedAt: null,
  };
  const next = { verifiedAt: new Date() };
  const resetToken = purpose === "password-reset" ? crypto.randomBytes(32).toString("hex") : null;
  if (resetToken) next.resetGrantHash = grantHash(resetToken, user.password);
  const challenge = await OtpChallenge.findOneAndUpdate(
    { ...query, otpHash: otpHash(otp) }, { $set: next }, { new: true },
  );
  if (!challenge) {
    await OtpChallenge.updateOne(query, { $inc: { attempts: 1 } });
    throw expectedError(400, "Invalid or expired OTP, or attempt limit reached.");
  }
  return { challenge, resetToken };
}

function validatePasswordPair(next, confirm) {
  const error = validateNewPassword(next);
  if (error) throw expectedError(400, error);
  if (next !== confirm) throw expectedError(400, "Passwords do not match.");
}

async function savePassword(user, next, accountFilter = {}, profile = {}) {
  const password = await bcrypt.hash(next, 10);
  const result = await User.updateOne(
    { _id: user._id, password: user.password, status: { $ne: false }, ...accountFilter },
    { $set: { ...profile, password, passwordSessionsRevoked: true } },
    { runValidators: true },
  );
  if (!result.modifiedCount) throw expectedError(409, "The account changed. Please start again.");
  return password;
}

async function changePassword(req, user, profile = {}) {
  if (!user || user.status === false || passwordVersion(user.password) !== req.accountCredentialVersion) throw expectedError(401, "Your session has ended. Please sign in again.");
  const { currentPassword, newPassword } = req.body;
  if (!isVerifiablePassword(currentPassword)) throw expectedError(400, "Enter a valid current password.");
  validatePasswordPair(newPassword, req.body.confirmPassword);
  await reserveAttempt("current-password", String(user._id), 5, 15 * 60 * 1000);
  if (!(await bcrypt.compare(currentPassword, user.password))) throw expectedError(400, "Current password is incorrect.");
  if (newPassword === currentPassword) throw expectedError(400, "New password must be different from your current password.");
  const password = await savePassword(user, newPassword, {}, profile);
  const token = signAccountToken(user, password);
  let notificationSent = false;
  try {
    await sendPasswordChangedEmail({ to: user.email });
    notificationSent = true;
  } catch {
    // The new credential has already committed. Email is independent.
  }
  return { message: "Password updated successfully.", token, notificationSent };
}

router.post("/login", async (req, res) => {
  try {
    const id_no = clean(req.body.id_no), password = req.body.password, role = clean(req.body.role).toLowerCase();
    if (!id_no || !password || !role) return res.status(400).json({ message: "ID, password and role are required." });
    if (!["admin", "teacher", "student"].includes(role)) return res.status(400).json({ message: "Invalid login role." });
    if (!/^[A-Za-z0-9_-]{3,30}$/.test(id_no)) return res.status(400).json({ message: "ID must be 3 to 30 characters and contain only letters, numbers, hyphens or underscores." });
    if (!isVerifiablePassword(password)) return res.status(400).json({ message: "Invalid credentials format." });
    await reserveAttempt("login-ip", req.ip, 150, 15 * 60 * 1000);
    await reserveAttempt("login-account-ip", JSON.stringify([req.ip, role, id_no.toUpperCase()]), 15, 15 * 60 * 1000);
    const user = await findAccount(id_no, role);
    if (!user || !(await bcrypt.compare(password, user.password))) return res.status(401).json({ message: "Invalid credentials." });
    if (user.status === false) return res.status(403).json({ message: "Your account is inactive. Please contact Admin." });
    const token = signAccountToken(user);
    return res.json({ message: "Login successful", token, user: publicUser(user) });
  } catch (error) { return replyAuthError(res, error, "Unable to sign in right now."); }
});

const recoveryWindow = 15 * 60 * 1000;
const recoveryDetails = (body) => ({
  id_no: clean(body.id_no), email: normalizeEmail(body.email), role: clean(body.role).toLowerCase(),
});

async function recoveryAccount(req, stage) {
  await reserveAttempt("recovery-ip:" + stage, req.ip, stage === "send" ? 15 : 60, recoveryWindow);
  const { id_no, email, role } = recoveryDetails(req.body);
  if (!/^[A-Za-z0-9_-]{3,30}$/.test(id_no) || email.length > 160 || !EMAIL_RE.test(email) ||
      !["admin", "teacher", "student"].includes(role)) throw expectedError(400, "Enter your ID, registered email and role.");
  const user = await findAccount(id_no, role, { email, status: true });
  if (!user) throw expectedError(400, "Unable to verify these details.");
  return { user, email };
}

router.post("/forgot-password/request-otp", async (req, res) => {
  try {
    const { user, email } = await recoveryAccount(req, "send");
    await reserveAttempt("recovery-account", String(user._id), 5, recoveryWindow);
    await sendOtpFor(user, "password-reset", email);
    return res.json({ message: "OTP sent to your registered email. It expires in 10 minutes." });
  } catch (error) {
    return replyAuthError(res, error, "Unable to send the verification code.");
  }
});

router.post("/forgot-password/verify-otp", async (req, res) => {
  try {
    const { user, email } = await recoveryAccount(req, "verify");
    const { resetToken } = await verifyChallenge(user, "password-reset", req.body.otp, email);
    return res.json({ message: "OTP verified. Set your new password.", resetToken });
  } catch (error) {
    return replyAuthError(res, error, "OTP verification failed.");
  }
});

router.post("/forgot-password/reset", async (req, res) => {
  try {
    const { user, email } = await recoveryAccount(req, "reset");
    const { resetToken, newPassword, confirmPassword } = req.body;
    validatePasswordPair(newPassword, confirmPassword);
    if (typeof resetToken !== "string" || !/^[a-f0-9]{64}$/.test(resetToken)) {
      throw expectedError(403, "Verify a fresh OTP before resetting the password.");
    }
    const proof = {
      userId: user._id, purpose: "password-reset", targetEmail: email,
      expiresAt: { $gt: new Date() }, verifiedAt: { $ne: null }, consumedAt: null,
      resetGrantHash: grantHash(resetToken, user.password),
    };
    if (!await OtpChallenge.exists(proof)) throw expectedError(403, "Verify a fresh OTP before resetting the password.");
    if (await bcrypt.compare(newPassword, user.password)) throw expectedError(400, "New password must be different from your current password.");
    const claimed = await OtpChallenge.findOneAndUpdate(proof, { $set: { consumedAt: new Date(), resetGrantHash: null } });
    if (!claimed) throw expectedError(403, "Verify a fresh OTP before resetting the password.");
    await savePassword(user, newPassword, { email, role: user.role });
    return res.json({ message: "Password reset successful. You can now log in." });
  } catch (error) {
    return replyAuthError(res, error, "Failed to reset password.");
  }
});

router.get("/me", authMiddleware, async (req, res) => {
  try { const user = await User.findById(req.user.id).select("-password"); if (!user) return res.status(404).json({ message: "User not found." }); if (user.status === false) return res.status(403).json({ message: "Your account is inactive." }); return res.json(user); }
  catch (_err) { return res.status(500).json({ message: "Failed to load profile." }); }
});

router.post("/change-password", authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    return res.json(await changePassword(req, user));
  } catch (error) {
    return replyAuthError(res, error, "Failed to change password.");
  }
});

router.post("/email/request-otp", authMiddleware, requireRole("admin"), async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email); if (!EMAIL_RE.test(email) || email.length > 160) return res.status(400).json({ message: "Enter a valid email address." });
    const user = await User.findById(req.user.id); if (!user) return res.status(404).json({ message: "User not found." });
    if (email === user.email) return res.status(400).json({ message: "This is already your registered email." });
    if (await User.findOne({ email, _id: { $ne: user._id } })) return res.status(409).json({ message: "This email address is already registered." });
    await sendOtpFor(user, "email-change", email);
    return res.json({ message: "OTP sent to your new email address. Your registered email has not changed yet." });
  } catch (err) { return res.status(err.status || 503).json({ message: err.message || "Unable to send verification OTP." }); }
});
router.post("/email/verify-otp", authMiddleware, requireRole("admin"), async (req, res) => {
  try {
    const user = await User.findById(req.user.id); if (!user) return res.status(404).json({ message: "User not found." });
    const target = req.body.email === undefined ? undefined : normalizeEmail(req.body.email);
    if (target !== undefined && !EMAIL_RE.test(target)) return res.status(400).json({ message: "Enter a valid email address." });
    const { challenge } = await verifyChallenge(user, "email-change", req.body.otp, target);
    if (await User.findOne({ email: challenge.targetEmail, _id: { $ne: user._id } })) return res.status(409).json({ message: "This email address is already registered." });
    const result = await User.updateOne(
      { _id: user._id, role: "admin", email: user.email },
      { $set: { email: challenge.targetEmail } },
      { runValidators: true },
    );
    if (!result.modifiedCount) return res.status(409).json({ message: "The registered email changed. Request a new code." });
    return res.json({ message: "Email verified and updated successfully.", user: { ...publicUser(user), email: challenge.targetEmail } });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: "This email address is already registered." });
    return replyAuthError(res, err, "Email verification failed.");
  }
});

router.post("/profile-photo", authMiddleware, requireRole("admin"), (req, res, next) => photoUpload.single("profilePhoto")(req, res, (err) => {
  if (err) return res.status(err.code === "LIMIT_FILE_SIZE" ? 400 : 400).json({ message: err.message || "Profile photo upload failed." });
  next();
}), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: "Choose a JPG, PNG or WEBP photo up to 5 MB." });
    const user = await User.findById(req.user.id); if (!user) { fs.unlink(req.file.path, () => {}); return res.status(404).json({ message: "User not found." }); }
    const oldPhoto = user.profilePhoto;
    user.profilePhoto = `/uploads/${req.file.filename}`; await user.save();
    if (oldPhoto && oldPhoto.startsWith("/uploads/profile-") && oldPhoto !== user.profilePhoto) fs.unlink(path.join(uploadDir, path.basename(oldPhoto)), () => {});
    return res.json({ message: "Profile photo updated successfully.", user: publicUser(user) });
  } catch (_err) { if (req.file?.path) fs.unlink(req.file.path, () => {}); return res.status(500).json({ message: "Failed to update profile photo." }); }
});

// The Admin profile still calls this endpoint. Other roles use the dedicated password route.
router.put("/update-profile", authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "User not found." });
    const profile = {};
    if (req.body.name !== undefined) {
      if (req.user.role !== "admin") return res.status(403).json({ message: "Only Admin can change a registered name." });
      const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
      if (name.length < 2 || name.length > 100) return res.status(400).json({ message: "Full name must be 2 to 100 characters." });
      if (name !== user.name) profile.name = name;
    }
    const requestedEmail = normalizeEmail(req.body.email);
    if (requestedEmail && requestedEmail !== normalizeEmail(user.email)) {
      if (req.user.role !== "admin") return res.status(403).json({ message: "Only Admin can change a registered email address." });
      return res.status(400).json({ message: "Email changes require OTP verification." });
    }
    if (req.body.profilePhoto !== undefined || req.body.password !== undefined) {
      return res.status(403).json({ message: "Use the dedicated account security settings." });
    }
    const wantsPasswordChange = ["newPassword", "currentPassword", "confirmPassword"].some((field) => req.body[field] !== undefined && req.body[field] !== "");
    if (!wantsPasswordChange) {
      if (profile.name) await User.updateOne({ _id: user._id, role: "admin" }, { $set: profile }, { runValidators: true });
      return res.json({ message: profile.name ? "Profile updated successfully." : "Profile is up to date.", user: { ...publicUser(user), ...profile } });
    }
    if (req.user.role !== "admin") return res.status(403).json({ message: "Use Change Password to update your password." });
    const result = await changePassword(req, user, profile);
    return res.json({ ...result, user: { ...publicUser(user), ...profile } });
  } catch (error) {
    return replyAuthError(res, error, "Failed to update profile.");
  }
});
module.exports = router;
