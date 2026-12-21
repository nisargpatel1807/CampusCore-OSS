const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
require("dotenv").config({ quiet: true });
const { readRuntime } = require("./config/runtime");
const { port, allowedOrigins } = readRuntime();
const presentation = process.env.CAMPUSCORE_PRESENTATION === "1";
if (presentation) {
  const target = new URL(process.env.MONGO_URI);
  if (target.protocol !== "mongodb:" || !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
      !["/campuscore_presentation_20261210", "/campuscore_presentation_qa_20261210"].includes(target.pathname) ||
      target.username || target.password || target.search) {
    throw new Error("Presentation mode requires an isolated loopback MongoDB database.");
  }
  if (process.env.CAMPUSCORE_PRESENTATION_GEMINI !== "1") process.env.GEMINI_API_KEY = "";
  for (const key of ["BREVO_API_KEY", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"]) {
    process.env[key] = "";
  }
}
const mongoose = require("mongoose");
const connectDB = require("./db");
const ensureSubmissionIndexes = require("./utils/submissionIndex");
const feesRoutes = require("./routes/fees");
const { protectCourseworkUpload } = require("./middleware/courseworkUploads");

const app = express();
const uploadDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  next();
});
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.use(cors({ origin: (origin, done) => done(null, Boolean(origin && allowedOrigins.has(origin))) }));
// Razorpay signs the exact raw request body. This route must run before express.json().
app.post("/api/fees/razorpay/webhook", express.raw({ type: "application/json" }), feesRoutes.handleRazorpayWebhook);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use("/uploads", protectCourseworkUpload, express.static(uploadDir, { cacheControl: false, index: false, redirect: false }));

app.use("/api/auth", require("./routes/auth"));
app.use("/api/admin", require("./routes/admin"));
app.use("/api/divisions", require("./routes/divisions"));
app.use("/api/attendance-reports", require("./routes/attendanceReports"));
app.use("/api/results", require("./routes/results"));
app.use("/api/timetable", require("./routes/timetable"));
app.use("/api/teacher", require("./routes/teacher"));
app.use("/api/student", require("./routes/student"));
app.use("/api/notifications", require("./routes/notifications"));
app.use("/api/fees", feesRoutes);
app.use("/api/counseling", require("./routes/counseling"));
app.use("/api/study-planner", require("./routes/studyPlanner"));
app.use("/api/campus-ai", require("./routes/campusAI"));
app.use("/api/campus-notices", require("./routes/campusNotices"));
app.use("/api/helpdesk-staff", require("./routes/helpdeskStaff"));

if (!presentation) app.get("/", (req, res) => res.json({ message: "CampusCore Backend API Running 🚀" }));
app.get("/healthz", (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.set("Cache-Control", "no-store").status(ready ? 200 : 503).json({
    status: ready ? "ok" : "unavailable",
    ...(presentation && ready ? { database: mongoose.connection.name, presentationResultImport: true } : {}),
  });
});
if (presentation) {
  const frontend = path.join(__dirname, "../frontend/build");
  app.use(express.static(frontend));
  app.get(/^(?!\/(?:api|uploads)(?:\/|$)).*$/, (_req, res) => res.sendFile(path.join(frontend, "index.html")));
}
app.use((req, res) => res.status(404).json({ message: "API route not found" }));
app.use((err, req, res, next) => {
  if (err.code === "LIMIT_FILE_SIZE") return res.status(400).json({ message: "Uploaded file is larger than the allowed size." });
  if (err.code === "LIMIT_FILE_COUNT") return res.status(400).json({ message: "Too many files uploaded." });
  if (err.name === "MulterError") return res.status(400).json({ message: err.message || "File upload failed." });
  const status = Number(err.status);
  if (status >= 400 && status < 500) return res.status(status).json({ message: err.message || "Invalid request." });
  console.error("Unhandled request error:", err.name);
  return res.status(500).json({ message: "Internal Server Error" });
});

connectDB()
  .then(() => ensureSubmissionIndexes())
  .then(() => {
    const onListen = (error) => {
      if (error) {
        console.error("CampusCore could not listen:", error.code || error.name);
        mongoose.disconnect().finally(() => { process.exitCode = 1; });
        return;
      }
      console.log(`CampusCore Server running on port ${port}`);
    };
    const host = presentation ? "127.0.0.1" : process.env.HOST;
    const server = host ? app.listen(port, host, onListen) : app.listen(port, onListen);
    const shutdown = () => {
      const timeout = setTimeout(() => process.exit(1), 10000);
      timeout.unref();
      server.close(async (error) => {
        try { await mongoose.disconnect(); }
        catch { process.exitCode = 1; }
        if (error) process.exitCode = 1;
        clearTimeout(timeout);
      });
    };
    process.once("SIGTERM", shutdown);
    process.once("SIGINT", shutdown);
    if (!presentation) Promise.resolve().then(() => feesRoutes.startReminderScheduler())
      .catch((error) => console.error("Fees reminder scheduler could not start:", error.message));
  })
  .catch((error) => {
    console.error("CampusCore startup failed:", error.message);
    process.exit(1);
  });
