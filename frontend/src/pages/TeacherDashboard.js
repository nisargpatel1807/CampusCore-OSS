import { PrivateUploadImage } from "../components/PrivateUpload";
import { clearSession, saveAccount, useAccountSession } from "../utils/session";
import { useWorkspaceRefresh } from "../utils/workspaceSync";
import { useCampusDate } from "../components/prism/campusDate";
import WorkspaceInsights, { TimetablePreview } from "../components/prism/WorkspaceInsights";
import ChangePassword, { PasswordUpdated } from "../components/prism/ChangePassword";
import AttendanceRoster from "../components/prism/AttendanceRoster";
import AcademicMonth from "../components/prism/AcademicMonth";
import SyllabusProgress from "../components/prism/SyllabusProgress";
import CloseButton from "../components/prism/CloseButton";
import { scrollWorkspace, WorkspaceBar, WorkspaceBrand, WorkspaceDialog, WorkspaceGlyph, WorkspaceHero, WorkspaceMetric, WorkspaceNav, WorkspaceShell, WorkspaceSidebar } from "../components/prism/Workspace";
import { API_ORIGIN } from "../utils/apiOrigin";
import CourseworkDownload from "../components/CourseworkDownload";
import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import NotificationBell from "../components/NotificationBell";
import TeacherTimetablePanel from "../components/TeacherTimetablePanel";
import TeacherAttendanceReportPanel from "../components/TeacherAttendanceReportPanel";
import TeacherCounselingPanel from "../components/TeacherCounselingPanel";
import { useNavigate, useLocation } from "react-router-dom";
import "../index.css";

const toLocalDateTimeInput = (date) => {
  const d = new Date(date);
  const offset = d.getTimezoneOffset();
  return new Date(d.getTime() - offset * 60000).toISOString().slice(0, 16);
};
const getCurrentLocalDateTime = () => toLocalDateTimeInput(new Date(Math.ceil(Date.now() / 60000) * 60000));
const getDefaultQuizCloseDate = () => toLocalDateTimeInput(new Date(Date.now() + 60 * 60 * 1000));

export default function TeacherDashboard() {
  const [audiences, setAudiences] = useState({});
  const [insightsOpen, setInsightsOpen] = useState(false);
  const navigate = useNavigate();
  const { search } = useLocation();
  useEffect(() => {
    const params = new URLSearchParams(search);
    const open = params.get("open");
    if (open === "submissions" && params.get("assignmentId")) { handleOpenSubmissions(params.get("assignmentId")); return; }
    if (open === "subjects" || open === "assignments") setActiveModal(open);
    if (open === "calendar") setActiveModal("teacherCalendar");
    if (open === "timetable") setShowTeacherTimetable(true);
    if (open === "counseling") setShowTeacherCounseling(true);
  }, [search]);
  const { token, user } = useAccountSession();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => window.matchMedia("(max-width: 767px)").matches);

  // Dashboard Metrics & Lists
  const [stats, setStats] = useState({
    totalStudents: 0,
    totalAssignments: 0,
    totalSubjects: 0,
    recentAssignments: [],
    studentList: [],
    subjects: [],
  });

  // Modal selector: null | "assignments" | "viewAssignment" | "submissionsList" | "subjects" | "attendance" | "attendanceHistory" | "profile" | "viewMaterials" | "manageQuizzes" | "createQuiz" | "quizResults"
  const [activeModal, setActiveModal] = useState(null);
  const [selectedAssignment, setSelectedAssignment] = useState(null);
  const [showTeacherTimetable, setShowTeacherTimetable] = useState(false);
  const [showTeacherAttendanceReport, setShowTeacherAttendanceReport] = useState(false);
  const [showTeacherCounseling, setShowTeacherCounseling] = useState(false);

  // Submissions State
  const [submissionModalData, setSubmissionModalData] = useState(null);
  const [evaluation, setEvaluation] = useState(null);
  const [evaluationBusy, setEvaluationBusy] = useState(false);
  const [evaluationError, setEvaluationError] = useState("");
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);

  // Study Materials State
  const [materialTitle, setMaterialTitle] = useState("");
  const [materialSubject, setMaterialSubject] = useState("");
  const [materialFile, setMaterialFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [materialsList, setMaterialsList] = useState([]);
  const [materialSearch, setMaterialSearch] = useState("");

  // Assignment Creation State
  const { key: campusToday } = useCampusDate();
  const [assignmentForm, setAssignmentForm] = useState({
    title: "",
    description: "",
    subject: "",
    dueDate: "",
    publishDate: "",
  });
  const assignmentPublishDate = assignmentForm.publishDate || campusToday;
  const [assignmentPdf, setAssignmentPdf] = useState(null);
  const [publishing, setPublishing] = useState(false);

  // Attendance Form State

  const [attendanceSubject, setAttendanceSubject] = useState("");
  const [attendanceDate, setAttendanceDate] = useState(campusToday);
  const [attendanceRecords, setAttendanceRecords] = useState({});
  const [attendanceSaving, setAttendanceSaving] = useState(false);
  const [attendanceError, setAttendanceError] = useState("");

  // Attendance History State
  const [historySubject, setHistorySubject] = useState("");
  const [historyMode, setHistoryMode] = useState("byDate");
  const [historyDate, setHistoryDate] = useState("");
  const [historyStudentId, setHistoryStudentId] = useState("");
  const [historyResults, setHistoryResults] = useState(null);
  const correctionDialog = useRef(null);
  const correctionSaving = useRef(false);
  const [correction, setCorrection] = useState(null);
  const [correctionBusy, setCorrectionBusy] = useState(false);
  const [correctionError, setCorrectionError] = useState("");
  const [correctionMessage, setCorrectionMessage] = useState("");
  useEffect(() => {
    const dialog = correctionDialog.current;
    if (correction && dialog && !dialog.open) dialog.showModal();
  }, [correction]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Quiz Management States
  const [teacherQuizzes, setTeacherQuizzes] = useState([]);
  const [quizResultsData, setQuizResultsData] = useState(null);
  const [loadingQuizResults, setLoadingQuizResults] = useState(false);
  const [quizForm, setQuizForm] = useState({
    title: "",
    subject: "",
    openDate: getCurrentLocalDateTime(),
    closeDate: getDefaultQuizCloseDate(),
    timeLimitMinutes: "10",
    shuffleQuestions: true,
    shuffleOptions: true,
    questionCount: 0,
    bulkQuestionsText: "",
    questions: [
      { questionText: "", options: ["", "", "", ""], correctAnswer: 0 }
    ],
  });

  // Faculty-controlled course tracker
  const [courseTrackers, setCourseTrackers] = useState([]);
  const [loadingCourseTrackers, setLoadingCourseTrackers] = useState(false);
  const [savingCourseProgress, setSavingCourseProgress] = useState(false);
  const [courseProgressDrafts, setCourseProgressDrafts] = useState({});
  const [teacherCalendarEvents, setTeacherCalendarEvents] = useState([]);
  const [profileView, setProfileView] = useState(true);
  const [passwordResult, setPasswordResult] = useState(null);

  const authConfig = {
    headers: { Authorization: `Bearer ${token}` },
  };

  // Helper: Filter students who belong specifically to a given subject's course & semester
  const getStudentsForSubject = (subjectId) => {
    if (!subjectId) return [];
    const targetSub = stats.subjects.find((s) => String(s._id) === String(subjectId));
    if (!targetSub) return [];

    const courseName = (targetSub.course?.courseName || "").trim().toLowerCase();
    const courseCode = (targetSub.course?.courseCode || "").trim().toLowerCase();
    const targetSem = Number(targetSub.semester);

    return stats.studentList.filter((stu) => {
      const stuCourse = (stu.course || "").trim().toLowerCase();
      const stuSem = Number(stu.semester);
      const matchesCourse = stuCourse === courseName || stuCourse === courseCode;
      const matchesSem = targetSem ? stuSem === targetSem : true;
      const allocatedDivisions = Array.isArray(targetSub.divisions) ? targetSub.divisions : [];
      const hasDivisionAllocation = allocatedDivisions.length > 0;
      const matchesDivision = !hasDivisionAllocation || allocatedDivisions.includes(String(stu.division || "").toUpperCase());
      const assignedToDivision = Boolean(String(stu.division || "").trim());
      return matchesCourse && matchesSem && matchesDivision && assignedToDivision;
    });
  };

  // 1. Fetch Dashboard Analytics
  const fetchDashboardData = async () => {
    try {
      const res = await axios.get(`${API_ORIGIN}/api/teacher/dashboard-stats`, authConfig);
      const data = res.data;

      const sortedStudents = (data.studentList || []).sort((a, b) =>
        (a.id_no || "").localeCompare(b.id_no || "", undefined, { numeric: true, sensitivity: "base" })
      );

      setStats({
        totalStudents: data.totalStudents || 0,
        totalAssignments: data.totalAssignments || 0,
        totalSubjects: data.totalSubjects || 0,
        recentAssignments: data.recentAssignments || [],
        submissionCount: data.submissionCount,
        studentList: sortedStudents,
        subjects: data.subjects || [],
      });

      const initialSubId = data.subjects[0]?._id || "";
      if (initialSubId) {
        if (!assignmentForm.subject) setAssignmentForm((prev) => ({ ...prev, subject: initialSubId }));
        if (!materialSubject) setMaterialSubject(initialSubId);
        if (!attendanceSubject) setAttendanceSubject(initialSubId);
        if (!historySubject) setHistorySubject(initialSubId);
        if (!quizForm.subject) setQuizForm((prev) => ({ ...prev, subject: initialSubId }));

        const relevantStudents = sortedStudents.filter((stu) => {
          const sub = data.subjects[0];
          const cName = (sub.course?.courseName || "").toLowerCase();
          const cCode = (sub.course?.courseCode || "").toLowerCase();
          const sCourse = (stu.course || "").toLowerCase();
          return (sCourse === cName || sCourse === cCode) && Number(stu.semester) === Number(sub.semester);
        });

        const initialStatus = {};
        relevantStudents.forEach((s) => {
          initialStatus[s._id] = "present";
        });
        setAttendanceRecords((previous) => Object.keys(previous).length ? previous : initialStatus);
      }
    } catch (err) {
      console.error("Dashboard Stats Fetch Error:", err);
    }
  };

  // 2. Fetch Study Materials
  const fetchMaterials = async () => {
    try {
      const res = await axios.get(`${API_ORIGIN}/api/teacher/materials`, authConfig);
      setMaterialsList(res.data || []);
    } catch (err) {
      console.error("Study Materials Fetch Error:", err);
    }
  };

  // 3. Fetch Quizzes for this Teacher
  const fetchTeacherQuizzes = async () => {
    try {
      const res = await axios.get(`${API_ORIGIN}/api/teacher/quizzes`, authConfig);
      setTeacherQuizzes(res.data || []);
    } catch (err) {
      console.error("Fetch Quizzes Error:", err);
    }
  };

  const fetchCourseTrackers = async () => {
    try {
      setLoadingCourseTrackers(true);
      const res = await axios.get(`${API_ORIGIN}/api/teacher/course-trackers`, authConfig);
      setCourseTrackers(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error("Course Tracker Fetch Error:", err);
      alert(err.response?.data?.message || "Failed to load course trackers.");
    } finally {
      setLoadingCourseTrackers(false);
    }
  };

  const handleToggleCourseProgress = (tracker, unitIndex, subIndex) => {
  const subjectId = tracker.subject?._id;
  if (!subjectId) return;

  const subjectKey = String(subjectId);
  const currentValues =
    courseProgressDrafts[subjectKey] ||
    tracker.completedSubUnits ||
    [];

  const current = new Set(currentValues);

  const key = `${unitIndex}-${subIndex}`;

  if (current.has(key)) {
    current.delete(key);
  } else {
    current.add(key);
  }

  const completedSubUnits = Array.from(current);

  setCourseProgressDrafts((prev) => ({
    ...prev,
    [subjectKey]: completedSubUnits,
  }));

  setCourseTrackers((prev) =>
    prev.map((item) =>
      String(item.subject?._id) === subjectKey
        ? {
            ...item,
            completedSubUnits,
          }
        : item
    )
  );
};

const handleSaveCourseProgress = async (tracker) => {
  const subjectId = tracker.subject?._id;

  if (!subjectId) {
    alert("Invalid subject.");
    return;
  }

  const subjectKey = String(subjectId);

  const completedSubUnits =
    courseProgressDrafts[subjectKey] ??
    tracker.completedSubUnits ??
    [];

  try {
    setSavingCourseProgress(true);

    const res = await axios.put(
      `${API_ORIGIN}/api/teacher/course-trackers/${subjectId}/progress`,
      { completedSubUnits },
      authConfig
    );

    const saved = res.data.completedSubUnits || completedSubUnits;

    setCourseTrackers((prev) =>
      prev.map((item) =>
        String(item.subject?._id) === subjectKey
          ? {
              ...item,
              completedSubUnits: saved,
            }
          : item
      )
    );

    setCourseProgressDrafts((prev) => {
      const next = { ...prev };
      delete next[subjectKey];
      return next;
    });

    alert("Course progress updated successfully! ✅");
  } catch (err) {
    alert(
      err.response?.data?.message ||
        "Failed to update syllabus progress."
    );

    await fetchCourseTrackers();
  } finally {
    setSavingCourseProgress(false);
  }
};

    
  const fetchTeacherCalendarEvents = async () => {
    try {
      const res = await axios.get(`${API_ORIGIN}/api/teacher/calendar-events`, authConfig);
      setTeacherCalendarEvents(res.data || []);
    } catch (err) { console.error("Teacher Calendar Fetch Error:", err); }
  };

  const refreshTeacherProfile = async () => {
    try {
      const res = await axios.get(`${API_ORIGIN}/api/auth/me`, authConfig);
      saveAccount(token, { ...user, ...res.data }, token);
    } catch (err) { console.error("Teacher profile refresh error:", err); }
  };

  useEffect(() => {
    if (!token || user.role !== "teacher") {
      navigate("/login/teacher");
      return;
    }
    fetchDashboardData();
    fetchMaterials();
    fetchTeacherQuizzes();
    fetchCourseTrackers();
    fetchTeacherCalendarEvents();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync attendance list when subject changes
  const handleAttendanceSubjectChange = (newSubjectId) => {
    setAttendanceSubject(newSubjectId);
    setAttendanceError("");
    const relevantStudents = getStudentsForSubject(newSubjectId);
    const updatedStatus = {};
    relevantStudents.forEach((s) => {
      updatedStatus[s._id] = "present";
    });
    setAttendanceRecords(updatedStatus);
  };

  // Study Material Upload
  const handleUploadMaterial = async (e) => {
    e.preventDefault();
    const title = materialTitle.trim();
    if (title.length < 3 || title.length > 150) {
      alert("Material title must be between 3 and 150 characters.");
      return;
    }
    if (title.length === 0 || !materialFile || !materialSubject) {
      alert("Validation Error: Title, Subject, and File are required.");
      return;
    }
    if (materialFile.size > 20 * 1024 * 1024) {
      alert("Material file must be 20 MB or smaller.");
      return;
    }

    const allowedTypes = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "text/plain",
      "image/jpeg",
      "image/png",
      "image/webp",
    ];
    if (!allowedTypes.includes(materialFile.type)) {
      alert("Unsupported material file type.");
      return;
    }

    const formData = new FormData();
    formData.append("title", materialTitle.trim());
    formData.append("subjectId", materialSubject);
    formData.append("divisions", audience("material", materialSubject).join(","));
    formData.append("file", materialFile);

    try {
      setUploading(true);
      await axios.post(`${API_ORIGIN}/api/teacher/upload-material`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "multipart/form-data",
        },
      });
      alert("Study Material uploaded successfully! 📄");
      setMaterialTitle("");
      setMaterialFile(null);
      const input = document.getElementById("teacherFileInput");
      if (input) input.value = "";
      fetchMaterials();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to upload study material");
    } finally {
      setUploading(false);
    }
  };

  // Delete Study Material
  const handleDeleteMaterial = async (id) => {
    if (!window.confirm("Are you sure you want to permanently delete this material?")) return;
    try {
      await axios.delete(`${API_ORIGIN}/api/teacher/materials/${id}`, authConfig);
      alert("Material removed successfully! 🗑️");
      fetchMaterials();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to delete material");
    }
  };

  async function saveEvaluation(event) {
    event.preventDefault();
    if (evaluationBusy || !evaluation || !submissionModalData?.assignment) return;
    setEvaluationBusy(true);
    setEvaluationError("");
    try {
      const assignment = submissionModalData.assignment._id;
      const submission = evaluation.id;
      const { data } = await axios.put(API_ORIGIN + "/api/teacher/assignments/" + assignment + "/submissions/" + submission + "/evaluation",
        { marks: Number(evaluation.marks), feedback: evaluation.feedback }, { headers: { Authorization: "Bearer " + token } });
      setSubmissionModalData((current) => current && {
        ...current, submissions: current.submissions.map((item) => item._id === submission ? { ...item, evaluation: data.evaluation } : item),
      });
      setEvaluation(null);
    } catch (error) {
      setEvaluationError(error.response?.data?.message || "Could not save the evaluation.");
    } finally {
      setEvaluationBusy(false);
    }
  }

  // Publish Assignment
  const handleCreateAssignment = async (e) => {
    e.preventDefault();
    const title = assignmentForm.title.trim();
    const description = assignmentForm.description.trim();

    if (title.length < 3 || title.length > 120) {
      alert("Assignment title must be between 3 and 120 characters.");
      return;
    }
    if (!stats.subjects.some((subject) => subject._id === assignmentForm.subject)) {
      alert("Please select an allocated subject.");
      return;
    }
    if (audience("assignment", assignmentForm.subject).some((division) => !stats.subjects.find((subject) => subject._id === assignmentForm.subject)?.divisions?.includes(division))) {
      alert("Division allocation has changed. Please select valid divisions again.");
      return;
    }
    if (assignmentPublishDate < campusToday) {
      alert("Upload date must be today or later.");
      return;
    }
    if (!assignmentForm.dueDate || assignmentForm.dueDate < assignmentPublishDate) {
      alert("Due date cannot be before the upload date.");
      return;
    }
    if (description.length > 3000) {
      alert("Assignment instructions cannot exceed 3000 characters.");
      return;
    }
    if (!assignmentPdf) {
      alert("Please attach an assignment file.");
      return;
    }
    if (assignmentPdf.size > 20 * 1024 * 1024) {
      alert("Assignment file must be 20 MB or smaller.");
      return;
    }
    const allowed = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "text/plain",
    ];
    if (!allowed.includes(assignmentPdf.type)) {
      alert("Only PDF, DOC, DOCX, PPT, PPTX or TXT files are allowed.");
      return;
    }

    const formData = new FormData();
    formData.append("title", title);
    formData.append("subject", assignmentForm.subject);
    formData.append("divisions", audience("assignment", assignmentForm.subject).join(","));
    formData.append("dueDate", assignmentForm.dueDate);
    formData.append("publishDate", assignmentPublishDate);
    formData.append("description", description);
    formData.append("file", assignmentPdf);

    try {
      setPublishing(true);
      await axios.post(`${API_ORIGIN}/api/teacher/assignments`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "multipart/form-data",
        },
      });
      alert(assignmentPublishDate > campusToday ? "Assignment scheduled successfully!" : "Assignment published successfully!");
      setAssignmentForm({
        title: "",
        description: "",
        subject: stats.subjects[0]?._id || "",
        dueDate: "",
        publishDate: "",
      });
      setAssignmentPdf(null);
      const fIn = document.getElementById("assignmentPdfInput");
      if (fIn) fIn.value = "";
      setActiveModal(null);
      fetchDashboardData();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to publish assignment");
    } finally {
      setPublishing(false);
    }
  };

  // View Submissions for an Assignment
  const handleOpenSubmissions = async (assignmentId) => {
    try {
      setLoadingSubmissions(true);
      setActiveModal("submissionsList");
      const res = await axios.get(
        `${API_ORIGIN}/api/teacher/assignments/${assignmentId}/submissions`,
        authConfig
      );
      setSubmissionModalData(res.data);
    } catch (err) {
      alert(err.response?.data?.message || "Failed to load student submissions");
      setActiveModal(null);
    } finally {
      setLoadingSubmissions(false);
    }
  };

  // Allow missed lectures to be recorded on past working dates, never future dates.
  const attendanceDateError = (date) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + "T00:00:00Z")) ||
        new Date(date + "T00:00:00Z").toISOString().slice(0, 10) !== date) return "Please choose a valid lecture date.";
    if (date > campusToday) return "Future dates are not allowed for attendance.";
    if (new Date(date + "T00:00:00Z").getUTCDay() === 0) return "Attendance cannot be recorded on Sundays.";
    return "";
  };
  const handleAttendanceDateChange = (e) => {
    const chosen = e.target.value;
    setAttendanceDate(chosen);
    setAttendanceError(chosen ? attendanceDateError(chosen) : "");
    // A different lecture must start with a fresh roster, not the previous date's marks.
    setAttendanceRecords({});
  };

  const handleSaveAttendance = async (e) => {
    e.preventDefault();
    if (attendanceSaving) return;
    const dateError = attendanceDateError(attendanceDate);
    if (dateError) { setAttendanceError(dateError); return; }
    if (!stats.subjects.some((subject) => subject._id === attendanceSubject)) {
      setAttendanceError("Please select an allocated subject."); return;
    }

    const currentSubjectStudents = getStudentsForSubject(attendanceSubject);
    if (currentSubjectStudents.length === 0) {
      alert("No students enrolled in this subject's course track.");
      return;
    }

    const recordsPayload = currentSubjectStudents.map((stu) => ({
      student: stu._id,
      status: attendanceRecords[stu._id] || "present",
    }));

    try {
      setAttendanceSaving(true);
      setAttendanceError("");
      await axios.post(
        `${API_ORIGIN}/api/teacher/attendance`,
        { subjectId: attendanceSubject, date: attendanceDate, records: recordsPayload },
        authConfig
      );
      alert("Attendance registered successfully! ✅");
      setActiveModal(null);
    } catch (err) {
      setAttendanceError(err.response?.data?.message || "Failed to save attendance sheet");
    } finally {
      setAttendanceSaving(false);
    }
  };

  // Query Attendance History
  const saveAttendanceCorrection = async (event) => {
    event.preventDefault();
    if (correctionSaving.current || !correction?.reason.trim()) return;
    correctionSaving.current = true;
    setCorrectionBusy(true);
    setCorrectionError("");
    try {
      const { student, attendanceId, previous, status, reason } = correction;
      const response = await axios.patch(
        `${API_ORIGIN}/api/teacher/attendance/${attendanceId}/students/${student._id}`,
        { previous, status, reason }, authConfig,
      );
      setCorrectionMessage(response.data.message);
      correctionDialog.current?.close();
      setCorrection(null);
      await fetchAttendanceHistory();
    } catch (error) {
      setCorrectionError(error.response?.data?.message || "Could not save the correction. Try again.");
    } finally {
      correctionSaving.current = false;
      setCorrectionBusy(false);
    }
  };

  const fetchAttendanceHistory = async () => {
    if (!historySubject) {
      alert("Please choose a subject first.");
      return;
    }

    let url = `${API_ORIGIN}/api/teacher/attendance/history?subjectId=${historySubject}`;
    if (historyMode === "byDate") {
      if (!historyDate) {
        alert("Please select a date to review.");
        return;
      }
      url += `&date=${historyDate}`;
    } else {
      if (!historyStudentId) {
        alert("Please select a student to review.");
        return;
      }
      url += `&studentId=${historyStudentId}`;
    }

    try {
      setLoadingHistory(true);
      const res = await axios.get(url, authConfig);
      setHistoryResults(res.data);
    } catch (err) {
      alert(err.response?.data?.message || "Failed to load attendance history.");
    } finally {
      setLoadingHistory(false);
    }
  };

  // Quiz Form Handlers
  const handleAddQuestionToForm = () => {
    if (quizForm.questions.length >= 100) {
      alert("A quiz can contain at most 100 questions.");
      return;
    }
    setQuizForm((prev) => ({
      ...prev,
      questions: [
        ...prev.questions,
        { questionText: "", options: ["", "", "", ""], correctAnswer: 0 },
      ],
    }));
  };

  const handleRemoveQuestionFromForm = (qIndex) => {
    if (quizForm.questions.length === 1) {
      alert("A quiz must contain at least one question.");
      return;
    }
    setQuizForm((prev) => ({
      ...prev,
      questions: prev.questions.filter((_, index) => index !== qIndex),
    }));
  };

  const handleQuestionChange = (qIndex, field, value) => {
    const updated = [...quizForm.questions];
    updated[qIndex][field] = value;
    setQuizForm((prev) => ({ ...prev, questions: updated }));
  };

  const handleOptionChange = (qIndex, optIndex, value) => {
    const updated = [...quizForm.questions];
    updated[qIndex].options[optIndex] = value;
    setQuizForm((prev) => ({ ...prev, questions: updated }));
  };

  const parseBulkQuestions = (raw) => {
    const blocks = String(raw || "").split(/(?=^\s*Q\s*\d+\s*[.)-])/gim).map(v => v.trim()).filter(Boolean);
    const parsed = [];
    for (const block of blocks) {
      const lines = block.split(/\r?\n/).map(v => v.trim()).filter(Boolean);
      const questionLines = [];
      const options = ["", "", "", ""];
      let correctAnswer = -1;
      for (const line of lines) {
        const opt = line.match(/^([A-D])\s*[.)\-:]\s*(.+)$/i);
        const answer = line.match(/^(?:correct\s*)?answer\s*[:\-]\s*([A-D])\b/i);
        if (opt) options[opt[1].toUpperCase().charCodeAt(0) - 65] = opt[2].trim();
        else if (answer) correctAnswer = answer[1].toUpperCase().charCodeAt(0) - 65;
        else questionLines.push(line.replace(/^Q\s*\d+\s*[.)-]\s*/i, ""));
      }
      const questionText = questionLines.join(" ").trim();
      if (questionText && options.every(Boolean) && correctAnswer >= 0) parsed.push({ questionText, options, correctAnswer });
    }
    return parsed;
  };

  const handleBulkPaste = () => {
    const parsed = parseBulkQuestions(quizForm.bulkQuestionsText);
    if (!parsed.length) return alert("Format check karo: Q1. Question, A-D options, Answer: A.");
    if (quizForm.questions.length + parsed.length > 100) return alert("Maximum 100 questions allowed.");
    setQuizForm(prev => ({ ...prev, questions: [...prev.questions.filter(q => q.questionText.trim() || q.options.some(Boolean)), ...parsed], bulkQuestionsText: "" }));
    alert(`${parsed.length} questions added successfully.`);
  };

  const handleCsvImport = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append("file", file);
    try {
      const response = await axios.post(
        `${API_ORIGIN}/api/teacher/quizzes/import-questions`,
        formData,
        { headers: { Authorization: `Bearer ${token}`, "Content-Type": "multipart/form-data" } }
      );
      const imported = response.data.questions || [];
      const currentQuestions = quizForm.questions.filter(q => q.questionText.trim() || q.options.some(Boolean));
      if (currentQuestions.length + imported.length > 100) {
        alert("Maximum 100 questions are allowed in one quiz.");
        return;
      }
      setQuizForm(prev => ({ ...prev, questions: [...prev.questions.filter(q => q.questionText.trim() || q.options.some(Boolean)), ...imported] }));
      const skipped = response.data.skippedCount || 0;
      alert(`${response.data.importedCount} questions imported successfully.${skipped ? ` ${skipped} invalid entries were skipped.` : ""}`);
    } catch (error) {
      const data = error.response?.data;
      const details = Array.isArray(data?.errors) && data.errors.length ? `\n\n${data.errors.slice(0, 5).join("\n")}` : "";
      alert(`${data?.message || "Unable to import this file."}${details}`);
    } finally {
      event.target.value = "";
    }
  };

  const handleCreateQuiz = async (e) => {
    e.preventDefault();
    const title = quizForm.title.trim();
    const openDate = new Date(quizForm.openDate);
    const closeDate = new Date(quizForm.closeDate);
    const now = new Date();

    if (title.length < 3 || title.length > 150) {
      alert("Quiz title must be between 3 and 150 characters.");
      return;
    }
    if (!stats.subjects.some((subject) => subject._id === quizForm.subject)) {
      alert("Please select an allocated subject.");
      return;
    }
    if (audience("quiz", quizForm.subject).some((division) => !stats.subjects.find((subject) => subject._id === quizForm.subject)?.divisions?.includes(division))) {
      alert("Division allocation has changed. Please select valid divisions again.");
      return;
    }
    if (!quizForm.openDate || Number.isNaN(openDate.getTime()) || openDate < now) {
      alert("Quiz open date/time cannot be in the past. Select today or a future date/time.");
      return;
    }
    if (!quizForm.closeDate || Number.isNaN(closeDate.getTime()) || closeDate <= openDate) {
      alert("Quiz close date/time must be after the open date/time.");
      return;
    }
    const time = Number(quizForm.timeLimitMinutes);
    if (!Number.isInteger(time) || time < 1 || time > 180) {
      alert("Time limit must be between 1 and 180 minutes.");
      return;
    }
    if (!Array.isArray(quizForm.questions) || quizForm.questions.length < 1) {
      alert("At least one question is required.");
      return;
    }
    for (let i = 0; i < quizForm.questions.length; i += 1) {
      const q = quizForm.questions[i];
      if (q.questionText.trim().length < 3 || q.questionText.trim().length > 500) {
        alert(`Question ${i + 1} must be 3–500 characters.`);
        return;
      }
      if (!q.options.every((option) => option.trim().length >= 1 && option.trim().length <= 200)) {
        alert(`All options for Question ${i + 1} must be filled (max 200 characters each).`);
        return;
      }
      if (!Number.isInteger(Number(q.correctAnswer)) || Number(q.correctAnswer) < 0 || Number(q.correctAnswer) > 3) {
        alert(`Please choose the correct answer for Question ${i + 1}.`);
        return;
      }
    }

    try {
      await axios.post(`${API_ORIGIN}/api/teacher/quizzes`, {
        ...quizForm,
        divisions: audience("quiz", quizForm.subject).length ? audience("quiz", quizForm.subject) : undefined,
        title,
        dueDate: quizForm.closeDate,
        timeLimitMinutes: time,
        questions: quizForm.questions.map((q) => ({
          ...q,
          questionText: q.questionText.trim(),
          options: q.options.map((option) => option.trim()),
          correctAnswer: Number(q.correctAnswer),
        })),
      }, authConfig);
      alert("Quiz created and scheduled successfully! 🎯");
      setQuizForm({
        title: "",
        subject: stats.subjects[0]?._id || "",
        openDate: getCurrentLocalDateTime(),
        closeDate: getDefaultQuizCloseDate(),
        timeLimitMinutes: "10",
        shuffleQuestions: true, shuffleOptions: true, questionCount: 0, bulkQuestionsText: "",
        questions: [{ questionText: "", options: ["", "", "", ""], correctAnswer: 0 }],
      });
      setActiveModal("manageQuizzes");
      fetchTeacherQuizzes();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to create quiz.");
    }
  };

  const handleViewQuizResults = async (quizId) => {
    try {
      setLoadingQuizResults(true);
      setActiveModal("quizResults");
      const res = await axios.get(`${API_ORIGIN}/api/teacher/quizzes/${quizId}/results`, authConfig);
      setQuizResultsData(res.data);
    } catch (err) {
      alert(err.response?.data?.message || "Failed to load results");
    } finally {
      setLoadingQuizResults(false);
    }
  };

  const audienceKey = (kind, subject) => kind + ":" + subject;
  const audience = (kind, subject) => audiences[audienceKey(kind, subject)] || [];
  const divisionField = (kind, subjectId) => {
    const divisions = [...new Set(stats.subjects.find((item) => item._id === subjectId)?.divisions || [])];
    if (!divisions.length) return null;
    const selected = audience(kind, subjectId).filter((division) => divisions.includes(division));
    const update = (values) => setAudiences((previous) => ({ ...previous, [audienceKey(kind, subjectId)]: values }));
    return <div className="cc-division-field">
      <span className="block text-xs font-semibold text-gray-600 mb-1">Publish to divisions</span>
      <details key={`${kind}:${subjectId}`} className="cc-division-dropdown">
        <summary className="prism-field" aria-label={`Publish ${kind} to divisions: ${selected.length ? selected.join(", ") : "All allocated divisions"}`}>
          <span>{selected.length ? selected.map((division) => `Division ${division}`).join(", ") : "All allocated divisions"}</span>
          <span aria-hidden="true">▾</span>
        </summary>
        <div className="cc-division-options" role="group" aria-label="Allocated divisions">
          <button type="button" className="cc-division-all" onClick={() => update([])}>All allocated divisions {!selected.length && "✓"}</button>
          {divisions.map((division) => <label key={division}>
            <input type="checkbox" checked={selected.includes(division)} onChange={(event) => {
              const values = event.target.checked ? [...selected, division] : selected.filter((item) => item !== division);
              update(values);
            }} /> <span>Division {division}</span>
          </label>)}
        </div>
      </details>
      <small className="workspace82-meta">Select one or more divisions, or leave all allocated divisions selected.</small>
    </div>;
  };

  const handleLogout = () => {
    clearSession();
    navigate("/login/teacher");
  };

  useWorkspaceRefresh({
    academics: fetchDashboardData,
    calendar: fetchTeacherCalendarEvents,
    coursework: () => {
      fetchDashboardData();
      fetchMaterials();
      fetchTeacherQuizzes();
      fetchCourseTrackers();
    },
    attendance: () => {
      if (activeModal === "attendanceHistory" && historyResults && !correction) fetchAttendanceHistory();
    },
  });

  return (
    <WorkspaceShell role="teacher" assistantRecordAction={(module, id) =>
      module === "Assignments" ? () => handleOpenSubmissions(id) : null} assistantToken={localStorage.getItem("token")} className={`cc-teacher-shell flex h-screen font-sans ${isSidebarCollapsed ? "cc-sidebar-is-collapsed" : ""}`}>
      <style>{`
.prism-workspace-shell.cc-teacher-shell {
  height: 100dvh !important;
  min-height: 0 !important;
  overflow: hidden !important;
}
html:has(#root > .cc-teacher-shell), body:has(#root > .cc-teacher-shell), #root:has(> .cc-teacher-shell) {
  height: 100% !important;
  overflow: clip !important;
}
.cc-teacher-shell .cc-main-container { min-height: 0; }
.cc-teacher-shell #workspace-overview { flex: 1 1 0%; min-height: 0; overflow-y: auto !important; overscroll-behavior-y: contain; }
.cc-teacher-shell .cc-topbar { flex-shrink: 0; }
.cc-division-dropdown > summary { display: flex; align-items: center; justify-content: space-between; gap: 8px; cursor: pointer; list-style: none; padding: 10px 12px; width: 100%; }
.cc-division-dropdown > summary::-webkit-details-marker { display: none; }
.cc-division-options { display: grid; gap: 4px; padding: 6px; margin-top: 4px; border: 1px solid #ddd6fe; border-radius: 10px; background: white; max-height: 180px; overflow-y: auto; }
.cc-division-options label, .cc-division-all { display: flex; align-items: center; gap: 8px; padding: 7px 9px; border-radius: 6px; cursor: pointer; text-align: left; }
.cc-division-options label:hover, .cc-division-all:hover { background: #f5f3ff; }
.cc-division-options input[type=checkbox] { accent-color: #6d28d9; width: 16px; height: 16px; flex: none; }
.cc-teacher-shell {
  background: linear-gradient(135deg, #faf5ff 0%, #f5f3ff 48%, #fff7ed 100%);
}
.cc-teacher-shell .cc-main-container {
  background: linear-gradient(135deg, #faf5ff 0%, #f6f4ff 56%, #fff7ed 100%);
  min-width: 0;
}
.cc-teacher-shell .cc-topbar {
  background: rgba(255,255,255,.94);
  backdrop-filter: blur(14px);
  border-bottom: 1px solid rgba(124,58,237,.12);
}
.cc-teacher-sidebar {
  position: relative;
  border-radius: 0 28px 28px 0;
  background: linear-gradient(160deg, #6d20b7 0%, #7e22ce 48%, #5b21b6 100%) !important;
  box-shadow: 8px 0 28px rgba(109,40,217,.18);
  transition: width .32s cubic-bezier(.2,.8,.2,1), flex-basis .32s cubic-bezier(.2,.8,.2,1), border-radius .25s ease;
  overflow: visible !important;
  z-index: 20;
}
.cc-teacher-sidebar.cc-sidebar-expanded { width: 288px; flex-basis: 288px; }
.cc-teacher-sidebar.cc-sidebar-collapsed { width: 86px; flex-basis: 86px; }
.cc-teacher-sidebar .cc-brand-card {
  border-radius: 20px;
  border: 1px solid rgba(255,255,255,.22);
  background: linear-gradient(135deg, rgba(255,255,255,.18), rgba(255,255,255,.07));
  box-shadow: 0 12px 28px rgba(49,15,84,.2);
}
.cc-teacher-sidebar .cc-brand-copy { min-width: 0; transition: opacity .18s ease, width .25s ease; }
.cc-teacher-sidebar .cc-brand-card {
  min-height: 98px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 10px 12px !important;
  transition: padding .25s ease, min-height .25s ease, border-radius .25s ease;
}
.cc-teacher-sidebar .cc-brand-logo-wrap {
  width: 100%;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 50px;
}
.cc-teacher-sidebar .cc-brand-full-logo { background: #fff; border-radius: 10px; padding: 4px 10px;
  display: block;
  width: min(100%, 245px);
  height: 50px;
  object-fit: contain;
  filter: drop-shadow(0 2px 5px rgba(0,0,0,.12));
  transition: opacity .2s ease, transform .25s ease;
}
.cc-teacher-sidebar .cc-brand-icon-logo { background: #fff; border-radius: 10px; padding: 5px;
  display: none;
  width: 43px;
  height: 43px;
  object-fit: contain;
  filter: drop-shadow(0 3px 5px rgba(0,0,0,.12));
}
.cc-teacher-sidebar .cc-brand-workspace {
  margin: 0;
  color: rgba(255,255,255,.88);
  font-size: 11px;
  line-height: 1.2;
  font-weight: 650;
  text-align: center;
  letter-spacing: .01em;
}
.cc-teacher-sidebar.cc-sidebar-collapsed .cc-brand-card {
  min-height: 76px;
  padding: 8px 5px !important;
  gap: 0;
}
.cc-teacher-sidebar.cc-sidebar-collapsed .cc-brand-logo-wrap { min-height: 48px; }
.cc-teacher-sidebar.cc-sidebar-collapsed .cc-brand-full-logo,
.cc-teacher-sidebar.cc-sidebar-collapsed .cc-brand-workspace { display: none !important; }
.cc-teacher-sidebar.cc-sidebar-collapsed .cc-brand-icon-logo { display: block; }
.cc-teacher-sidebar .cc-brand-card > div { justify-content: center; }

.cc-teacher-sidebar.cc-sidebar-collapsed > div { padding-left: .5rem !important; padding-right: .5rem !important; }
.cc-teacher-sidebar.cc-sidebar-collapsed .cc-brand-card { padding: .7rem .25rem !important; }
.cc-teacher-sidebar.cc-sidebar-collapsed .cc-brand-card > div { justify-content: center; }
.cc-teacher-sidebar.cc-sidebar-collapsed .cc-brand-card .cc-brand-copy,
.cc-teacher-sidebar.cc-sidebar-collapsed nav > p,
.cc-teacher-sidebar.cc-sidebar-collapsed nav button > span:not(:first-child) {
  display: none !important;
}
.cc-teacher-sidebar.cc-sidebar-collapsed nav button {
  justify-content: center;
  padding-left: .5rem !important;
  padding-right: .5rem !important;
}
.cc-teacher-sidebar.cc-sidebar-collapsed nav button > span:first-child { margin: 0; }
.cc-teacher-sidebar.cc-sidebar-collapsed button.cc-signout-button > span:not(:first-child) { display: none !important; }
.cc-teacher-sidebar .cc-sidebar-toggle { background: linear-gradient(180deg, #c084fc 0%, #9333ea 55%, #6b21a8 100%); }
.cc-sidebar-toggle {
  position: absolute;
  top: 49px;
  right: -30px;
  z-index: 60;
  width: 34px;
  height: 52px;
  border: 1px solid rgba(255,255,255,.45);
  border-left: 0;
  border-radius: 0 14px 14px 0;
  color: white;
  font-size: 25px;
  line-height: 1;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 5px 6px 14px rgba(15,23,42,.2);
  transition: filter .2s ease, width .2s ease, transform .2s ease;
}
.cc-sidebar-toggle:hover { filter: brightness(1.12); width: 36px; transform: translateX(2px); }
.cc-teacher-sidebar nav {
  scrollbar-width: thin;
  scrollbar-color: rgba(255,255,255,.62) rgba(255,255,255,.10);
}
.cc-teacher-sidebar nav::-webkit-scrollbar { width: 8px; }
.cc-teacher-sidebar nav::-webkit-scrollbar-track { background: rgba(255,255,255,.10); border-radius: 999px; }
.cc-teacher-sidebar nav::-webkit-scrollbar-thumb {
  background: linear-gradient(180deg, #e9d5ff, #c084fc, #9333ea);
  border: 2px solid rgba(255,255,255,.15);
  border-radius: 999px;
  transition: background .25s ease, box-shadow .25s ease;
}
.cc-teacher-sidebar nav::-webkit-scrollbar-thumb:hover { background: linear-gradient(180deg, #f3e8ff, #d8b4fe, #7e22ce); box-shadow: 0 0 10px rgba(192,132,252,.45); }
.cc-teacher-shell .cc-main-container .bg-white.rounded-xl.shadow {
  border: 1px solid rgba(148,163,184,.22);
  box-shadow: 0 7px 20px rgba(15,23,42,.055);
}
.cc-teacher-shell .cc-main-container table tbody tr { transition: background-color .2s ease; }
.cc-teacher-shell .cc-main-container table tbody tr:nth-child(odd) { background: #f5f3ff !important; }
.cc-teacher-shell .cc-main-container table tbody tr:nth-child(even) { background: #f0fdf4 !important; }
.cc-teacher-shell .cc-main-container table tbody tr:hover { background: #ede9fe !important; }
@media (max-width: 700px) {
  .cc-teacher-sidebar.cc-sidebar-expanded { width: 248px; flex-basis: 248px; }
  .cc-teacher-sidebar.cc-sidebar-collapsed { width: 76px; flex-basis: 76px; }
  .cc-teacher-shell .cc-topbar { padding-left: 1rem !important; padding-right: 1rem !important; }
}

/* Keep only the Profile Settings icon visible when the teacher sidebar is collapsed. */
.cc-teacher-sidebar.cc-sidebar-collapsed .cc-profile-settings-button {
  justify-content: center !important;
  gap: 0 !important;
  padding-left: .5rem !important;
  padding-right: .5rem !important;
}
.cc-teacher-sidebar.cc-sidebar-collapsed .cc-profile-settings-button > span:not(:first-child) {
  display: none !important;
}
.cc-teacher-sidebar.cc-sidebar-collapsed .cc-profile-settings-button > span:first-child {
  margin: 0 !important;
  flex: 0 0 2rem;
}


@media (max-width: 767px) {
  .cc-teacher-shell:not(.cc-sidebar-is-collapsed) { flex-direction: column; }
  .cc-teacher-shell .cc-teacher-sidebar.cc-sidebar-expanded {
    position: relative; width: 100%; height: 40vh; flex: 0 0 40vh; border-radius: 0;
  }
  .cc-teacher-sidebar.cc-sidebar-expanded .cc-sidebar-toggle { right: .5rem; top: .5rem; z-index: 1; }
  .cc-teacher-shell .cc-main-container { min-height: 0; }
  .cc-teacher-sidebar.cc-sidebar-collapsed { width: 64px; flex-basis: 64px; }
  .cc-teacher-shell .cc-topbar { position: relative; flex-wrap: wrap; gap: .5rem; padding: .65rem !important; }
  .cc-teacher-shell .cc-topbar .cc-notification-anchor { position: static; }
  .cc-teacher-shell .cc-topbar .cc-notification-panel { left: .5rem; right: .5rem; top: 100%; width: auto; max-width: none; }
  .cc-teacher-shell .cc-topbar > div { min-width: 0; }
  .cc-teacher-shell .cc-topbar h1 { overflow-wrap: anywhere; }
  .cc-teacher-shell .cc-topbar button[aria-label="Notifications"] { flex-shrink: 0; }
  .cc-teacher-shell .cc-main-container > .overflow-y-auto { padding: .75rem; }
  .cc-teacher-shell .cc-main-container .bg-white.rounded-xl.shadow { min-width: 0; overflow-wrap: anywhere; }
  .cc-teacher-shell .cc-main-container .bg-white.rounded-xl.shadow > .flex { flex-wrap: wrap; }
}
`}</style>
      {/* SIDEBAR */}
      <WorkspaceSidebar className={`cc-sidebar cc-teacher-sidebar shrink-0 text-white shadow-2xl flex h-screen flex-col overflow-visible ${isSidebarCollapsed ? "cc-sidebar-collapsed" : "cc-sidebar-expanded"}`}>
        <button type="button" className="cc-sidebar-toggle" aria-label={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} title={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setIsSidebarCollapsed((value) => !value)}>{isSidebarCollapsed ? "›" : "‹"}</button>
        <div className="flex min-h-0 flex-1 flex-col px-4 pt-5">
          <WorkspaceBrand title="Faculty Workspace" />

          <WorkspaceNav className="min-h-0 flex-1 overflow-y-auto pr-1" style={{ scrollbarWidth: "thin" }}>
            <p className="px-2 pb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-purple-100/60">Faculty Menu</p>
            <div className="space-y-1.5 text-sm">
              <button aria-label="Dashboard" title="Dashboard" type="button" onClick={() => setActiveModal(null)} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === null && !showTeacherTimetable && !showTeacherAttendanceReport && !showTeacherCounseling ? "bg-white text-purple-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Dashboard" /><span>Dashboard</span>
              </button>
              <button aria-label="My Subjects" title="My Subjects" type="button" onClick={() => setActiveModal("subjects")} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "subjects" ? "bg-white text-purple-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="My Subjects" /><span>My Subjects</span>
              </button>
              <button aria-label="Mark Attendance" title="Mark Attendance" type="button" onClick={() => { const subId = stats.subjects[0]?._id || ""; handleAttendanceSubjectChange(subId); setAttendanceDate(campusToday); setActiveModal("attendance"); }} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "attendance" ? "bg-white text-purple-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Mark Attendance" /><span>Mark Attendance</span>
              </button>
              <button aria-label="Attendance History" title="Attendance History" type="button" onClick={() => { setHistorySubject(stats.subjects[0]?._id || ""); setHistoryResults(null); setActiveModal("attendanceHistory"); }} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "attendanceHistory" ? "bg-white text-purple-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Attendance History" /><span>Attendance History</span>
              </button>
              <button aria-label="Assignments" title="Assignments" type="button" onClick={() => setActiveModal("assignments")} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "assignments" ? "bg-white text-purple-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Assignments" /><span>Assignments</span>
              </button>
              <button aria-label="Quizzes" title="Quizzes" type="button" onClick={() => { fetchTeacherQuizzes(); setActiveModal("manageQuizzes"); }} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "manageQuizzes" ? "bg-white text-purple-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Quizzes" /><span>Quizzes</span>
              </button>
              <button aria-label="Course Progress" title="Course Progress" type="button" onClick={() => { fetchCourseTrackers(); setActiveModal("courseProgress"); }} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "courseProgress" ? "bg-white text-purple-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Course Progress" /><span>Course Progress</span>
              </button>
              <button aria-label="Study Materials" title="Study Materials" type="button" onClick={() => { fetchMaterials(); setActiveModal("viewMaterials"); }} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "viewMaterials" ? "bg-white text-purple-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Study Materials" /><span>Study Materials</span>
              </button>
              <button aria-label="Academic Calendar" title="Academic Calendar" type="button" onClick={() => { fetchTeacherCalendarEvents(); setActiveModal("teacherCalendar"); }} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "teacherCalendar" ? "bg-white text-purple-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Academic Calendar" /><span>Academic Calendar</span>
              </button>
              <button aria-label="My Timetable" title="My Timetable" type="button" onClick={() => setShowTeacherTimetable(true)} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${showTeacherTimetable ? "bg-white text-purple-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="My Timetable" /><span>My Timetable</span>
              </button>
              <button aria-label="Attendance Report" title="Attendance Report" type="button" onClick={() => setShowTeacherAttendanceReport(true)} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${showTeacherAttendanceReport ? "bg-white text-purple-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Attendance Report" /><span>Attendance Report</span>
              </button>
              <button aria-label="Counseling Appointments" title="Counseling Appointments" type="button" onClick={() => setShowTeacherCounseling(true)} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${showTeacherCounseling ? "bg-white text-purple-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Counseling Appointments" /><span>Counseling Appointments</span>
              </button>
            </div>
          <button type="button" aria-label="Class Analytics" onClick={() => setInsightsOpen(true)} className="signature8-report-nav" aria-current={insightsOpen ? "page" : undefined}><WorkspaceGlyph label="Reports" /><span>Class Analytics</span></button>
          </WorkspaceNav>
        </div>

        <div className="border-t border-white/10 bg-black/10 px-4 pb-4 pt-4">
          <button aria-label="Profile Settings" title="Profile Settings" type="button" onClick={async () => { setProfileView(true); setActiveModal("profile"); await refreshTeacherProfile(); }} className={`cc-profile-settings-button mb-2 group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left text-sm font-semibold transition-all duration-200 ${activeModal === "profile" ? "bg-white text-purple-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
            <WorkspaceGlyph label="Profile Settings" /><span>Profile Settings</span>
          </button>
          <button aria-label="Sign Out" title="Sign Out" type="button" onClick={handleLogout} className="cc-signout-button flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/10 py-3 text-sm font-bold text-white shadow-lg transition-all duration-200 hover:bg-red-500/90 hover:shadow-xl"><WorkspaceGlyph label="Sign Out" /><span>Sign Out</span></button>
        </div>
      </WorkspaceSidebar>
      {/* MAIN CONTAINER */}
      <div className="cc-main-container min-w-0 flex-1 flex flex-col overflow-hidden">
        {/* TOPBAR */}
        <WorkspaceBar title="Teacher Dashboard" className="cc-topbar"
          profile={{ name: user?.name || "Teacher", detail: user?.department || user?.id_no || "Faculty", photo: user?.profilePhoto, logout: handleLogout,
            open: async () => { setProfileView(true); setActiveModal("profile"); await refreshTeacherProfile(); } }}
          records={[...stats.studentList.map((student) => ({ id: "student-" + student._id, label: student.name, detail: student.id_no, open: () => scrollWorkspace("search-record-" + student._id) })), ...stats.subjects.map((subject) => ({ id: "subject-" + subject._id, label: subject.subjectName, detail: subject.subjectCode, open: () => { setActiveModal("subjects"); requestAnimationFrame(() => scrollWorkspace("search-subject-" + subject._id)); } })),
            ...stats.recentAssignments.map((assignment) => ({ id: "assignment-" + assignment._id, label: assignment.title, detail: "Assignment", open: () => { setSelectedAssignment(assignment); setActiveModal("viewAssignment"); } }))]}>
          <NotificationBell prism previewId="workspace81-teacher-notices" />
        </WorkspaceBar>

        {/* WORKSPACE METRICS & MODULES */}
        <main id="workspace-overview" tabIndex={-1} className="prism-overview flex-1 min-h-0 p-5 overflow-y-auto space-y-6">
          <WorkspaceHero role="teacher" title={user?.name ? "Welcome, " + user.name : "Teaching and learning"} description="Manage your teaching schedule, coursework and student progress."
            actions={[{ label: "Take Attendance", icon: "Attendance", nav: "Mark Attendance" }, { label: "Create Assignment", icon: "Assignments", nav: "Assignments" }, { label: "Upload Material", icon: "Upload", run: () => scrollWorkspace("teacher-upload") }, { label: "Evaluate Submissions", icon: "Reports", run: () => scrollWorkspace("teacher-submissions") }]} />
          <section className="prism-kpi-grid" aria-label="Teaching metrics">
            <WorkspaceMetric accent="blue" label="My Students" value={stats.totalStudents} detail="Enrolled in your subject tracks" onClick={() => {
              const roster = document.getElementById("faculty-roster");
              const overview = document.getElementById("workspace-overview");
              if (!roster || !overview) return;
              roster.focus({ preventScroll: true });
              overview.scrollTo({ top: overview.scrollTop + roster.getBoundingClientRect().top - overview.getBoundingClientRect().top - 12, behavior: "auto" });
            }} />
            <WorkspaceMetric accent="green" label="Assignments" value={stats.totalAssignments} detail="Total published tasks" featured onClick={() => setActiveModal("assignments")} />
            <WorkspaceMetric accent="violet" icon="Course" label="Allocated Subjects" value={stats.totalSubjects} detail="Assigned by Administration" onClick={() => setActiveModal("subjects")} />
            <WorkspaceMetric accent="amber" label="Submissions" value={stats.submissionCount ?? "—"} detail="Received for your coursework" onClick={() => scrollWorkspace("teacher-submissions")} />
          </section>
          <TimetablePreview onOpen={() => setShowTeacherTimetable(true)} />


          {/* TWO MAIN CARDS: RECENT ASSIGNMENTS & UPLOAD MATERIAL */}
          <div className="workspace81-teacher-work">
            <div id="workspace81-teacher-notices" />
            {/* Recent Assignments Card */}
            <div className="prism-surface bg-white p-5 rounded-xl shadow border border-gray-100 flex flex-col justify-between">
              <div>
                <h2 id="teacher-submissions" tabIndex={-1} className="prism-action-heading mb-4"><WorkspaceGlyph label="Assignments" />Recent Assignments</h2>
                {stats.recentAssignments.length === 0 ? (
                  <p className="text-sm text-gray-400 py-6 text-center">No assignments published yet.</p>
                ) : (
                  stats.recentAssignments.map((item) => (
                    <div
                      key={item._id}
                      className="flex justify-between items-center mb-3 p-2.5 border rounded-lg hover:bg-gray-50 transition"
                    >
                      <div>
                        <p className="text-sm font-medium text-gray-800">{item.title}</p>
                        <p className="text-xs text-gray-400">
                          {item.subject?.subjectName} ({item.subject?.subjectCode})
                          {item.fileUrl && <span className="ml-1 text-purple-600 font-semibold">• [PDF]</span>}
                        </p>
                        <p className="text-[11px] text-red-500 font-medium">
                          Due: {item.dueDate ? new Date(item.dueDate).toLocaleDateString() : "No deadline"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            setSelectedAssignment(item);
                            setActiveModal("viewAssignment");
                          }}
                          className="text-gray-500 text-xs font-semibold hover:underline"
                        >
                          Details
                        </button>
                        <button
                          onClick={() => handleOpenSubmissions(item._id)}
                          className="prism-control text-xs bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold px-2.5 py-1 rounded border border-blue-200 transition"
                        >
                          Submissions <span className="prism-module-icon"><WorkspaceGlyph label="Download" /></span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <button
                onClick={() => setActiveModal("assignments")}
                className="prism-control prism-primary mt-3 w-full bg-purple-600 text-white py-2 rounded-lg hover:bg-purple-700 font-medium transition text-sm"
              >
                + Create New Assignment
              </button>
            </div>

            {/* Upload Material Card */}
            <div className="prism-surface bg-white p-5 rounded-xl shadow border border-gray-100 flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-center mb-3">
                  <h2 id="teacher-upload" tabIndex={-1} className="prism-action-heading"><WorkspaceGlyph label="Upload" />Upload Study Material</h2>
                  <button
                    type="button"
                    onClick={() => {
                      fetchMaterials();
                      setActiveModal("viewMaterials");
                    }}
                    className="text-xs bg-purple-50 text-purple-700 hover:bg-purple-100 font-bold px-2.5 py-1 rounded-md transition"
                  >
                    <span className="prism-module-icon"><WorkspaceGlyph label="Files" /></span> View Materials ({materialsList.length})
                  </button>
                </div>
                <form onSubmit={handleUploadMaterial} className="space-y-3">
                  <input
                    required
                    type="text"
                    placeholder="Material Title (e.g. Unit 1 Notes)"
                    value={materialTitle}
                    onChange={(e) => setMaterialTitle(e.target.value)}
                    className="prism-field w-full border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                  />
                  <select
                    required
                    value={materialSubject}
                    onChange={(e) => setMaterialSubject(e.target.value)}
                    className="prism-field w-full border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-purple-500 bg-white"
                  >
                    <option value="">-- Choose Subject --</option>
                    {stats.subjects.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.subjectName} ({s.subjectCode}) - Sem {s.semester}
                      </option>
                    ))}
                  </select>
                  {divisionField("material", materialSubject)}
                  <input
                    id="teacherFileInput"
                    required
                    type="file"
                    onChange={(e) => setMaterialFile(e.target.files[0])}
                    className="prism-field w-full border rounded-lg px-3 py-1.5 text-sm text-gray-600 file:mr-3 file:py-1 file:px-3 file:rounded file:border-0 file:text-xs file:bg-purple-50 file:text-purple-700 file:font-semibold"
                  />
                  <button
                    type="submit"
                    disabled={uploading}
                    className="prism-control prism-primary w-full bg-purple-600 text-white py-2 rounded-lg hover:bg-purple-700 font-medium transition disabled:opacity-50 text-sm"
                  >
                    {uploading ? "Uploading..." : "Upload Material"}
                  </button>
                </form>
              </div>
            </div>

            <div className="prism-surface bg-white p-5 rounded-xl shadow border border-gray-100">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h2 className="font-semibold text-gray-800">Syllabus / Course Progress</h2>
                  <p className="text-xs text-gray-400 mt-1">Mark topics completed as you teach them. Students see this progress as read-only.</p>
                </div>
                <button
                  type="button"
                  onClick={() => { fetchCourseTrackers(); setActiveModal("courseProgress"); }}
                  className="prism-control prism-primary bg-purple-600 hover:bg-purple-700 text-white px-3 py-2 rounded-lg text-xs font-semibold"
                >
                  <span className="prism-module-icon"><WorkspaceGlyph label="Courses" /></span> Update Progress
                </button>
              </div>
            </div>
          </div>

          <WorkspaceInsights role="teacher" hideTimetable expanded={insightsOpen} onOpen={() => setInsightsOpen(true)} onClose={() => setInsightsOpen(false)} subjects={stats.subjects} onTimetable={() => setShowTeacherTimetable(true)} tasks={stats.recentAssignments} onTasks={() => setActiveModal("assignments")} />
          {/* STRICT SUBJECT-FILTERED STUDENT DIRECTORY */}
          <div id="faculty-roster" tabIndex={-1} className="prism-surface bg-white p-5 rounded-xl shadow border border-gray-100">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h2 className="font-semibold text-gray-800">
                  Enrolled Students In Your Allocated Course Tracks ({stats.studentList.length})
                </h2>
                <p className="text-xs text-gray-400">
                  Only students registered in the exact degree and semester of your subjects
                </p>
              </div>
            </div>

            <table className="prism-table w-full text-sm text-center">
              <thead className="bg-gray-100 text-gray-700">
                <tr>
                  <th className="p-2.5 text-left pl-4">Name</th>
                  <th>ID</th>
                  <th>Course Track</th>
                  <th>Semester</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {stats.studentList.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="py-6 text-gray-400 text-sm">
                      No students are currently enrolled in your allocated course tracks.
                    </td>
                  </tr>
                ) : (
                  stats.studentList.map((stu) => (
                    <tr id={"search-record-" + stu._id} tabIndex={-1} key={stu._id} className="border-b hover:bg-gray-50">
                      <td className="p-2.5 font-medium text-gray-800 text-left pl-4">{stu.name}</td>
                      <td className="text-gray-600 font-mono font-semibold">{stu.id_no}</td>
                      <td className="text-gray-600">{stu.course || "General"}</td>
                      <td className="text-gray-600">Sem {stu.semester || 1}</td>
                      <td>
                        <span
                          className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                            stu.status === false ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700"
                          }`}
                        >
                          {stu.status === false ? "Inactive" : "Active"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </main>
      </div>

      {/* ================= MODALS ================= */}

      {/* 1. MARK ATTENDANCE MODAL */}
      {activeModal === "attendance" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl phase6-module max-w-4xl w-full p-4 sm:p-6 max-h-[94dvh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <div className="phase5-dialog-heading"><img src="/prism/signature-attendance.svg" alt="" width="41" height="41" /><div>
                <h3>Mark Attendance</h3>
                <p className="text-xs text-gray-500">
                  Showing students enrolled in the selected subject track only
                </p></div>
              </div>
              <CloseButton aria-label="Close" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
            </div>
            <form onSubmit={handleSaveAttendance} className="space-y-4">
              <div className="phase5-attendance-fields mb-4">
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1" htmlFor="attendance-subject">Select Subject</label>
                  <select id="attendance-subject"
                    required
                    disabled={attendanceSaving}
                    value={attendanceSubject}
                    onChange={(e) => handleAttendanceSubjectChange(e.target.value)}
                    className="prism-field w-full border rounded-lg p-2 text-sm outline-none bg-white focus:ring-2 focus:ring-purple-500"
                  >
                    {stats.subjects.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.subjectName} ({s.subjectCode}) - Sem {s.semester}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1" htmlFor="attendance-date">Lecture Date</label>
                  <input
                    id="attendance-date" type="date"
                    required
                    disabled={attendanceSaving}
                    max={campusToday}
                    value={attendanceDate}
                    onChange={handleAttendanceDateChange}
                    className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
              </div>

              <AttendanceRoster key={`${attendanceSubject}:${attendanceDate}`} students={getStudentsForSubject(attendanceSubject)}
                records={attendanceRecords} disabled={attendanceSaving}
                onChange={(student, status) => setAttendanceRecords((previous) => ({ ...previous, [student]: status }))}
                onBulk={(students, status) => setAttendanceRecords((previous) => ({
                  ...previous, ...Object.fromEntries(students.map((student) => [student._id, status])),
                }))} />
              {attendanceError && <p role="alert" className="phase6-insight-empty text-red-700">{attendanceError}</p>}
              <button
                type="submit"
                disabled={attendanceSaving || Boolean(attendanceDateError(attendanceDate)) || getStudentsForSubject(attendanceSubject).length === 0}
                className="prism-control w-full bg-green-600 hover:bg-green-700 text-white font-semibold py-2.5 rounded-lg text-sm transition disabled:opacity-50"
              >
                {attendanceSaving ? "Saving…" : "Save Attendance Sheet"}
              </button>
            </form>
          </div>
        </WorkspaceDialog>
      )}

      {/* 2. ATTENDANCE HISTORY MODAL */}
      {activeModal === "attendanceHistory" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-3xl w-full p-6 shadow-2xl max-h-[88vh] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-800">Attendance Register History</h3>
                <p className="text-xs text-gray-500">Query historical records by Lecture Date or Student</p>
              </div>
              <CloseButton aria-label="Close"
                onClick={() => {
                  setActiveModal(null);
                  setHistoryResults(null);
                }}
                className="text-gray-400 hover:text-gray-600 text-lg"
              ></CloseButton>
            </div>

            <div className="bg-gray-50 p-3.5 rounded-xl border border-gray-200 grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
              <div>
                <label className="text-[11px] font-bold text-gray-600 block mb-1">Subject</label>
                <select
                  value={historySubject}
                  onChange={(e) => {
                    setHistorySubject(e.target.value);
                    setHistoryStudentId("");
                    setHistoryResults(null);
                  }}
                  className="prism-field w-full border rounded-lg p-2 text-xs bg-white outline-none focus:ring-2 focus:ring-purple-500"
                >
                  {stats.subjects.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.subjectName} ({s.subjectCode}) - Sem {s.semester}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-600 block mb-1">Filter By</label>
                <select
                  value={historyMode}
                  onChange={(e) => {
                    setHistoryMode(e.target.value);
                    setHistoryResults(null);
                  }}
                  className="prism-field w-full border rounded-lg p-2 text-xs bg-white outline-none focus:ring-2 focus:ring-purple-500"
                >
                  <option value="byDate">Specific Date</option>
                  <option value="byStudent">Specific Student</option>
                </select>
              </div>

              <div>
                {historyMode === "byDate" ? (
                  <>
                    <label className="text-[11px] font-bold text-gray-600 block mb-1">Lecture Date</label>
                    <input
                      type="date"
                      value={historyDate}
                      onChange={(e) => setHistoryDate(e.target.value)}
                      className="prism-field w-full border rounded-lg p-2 text-xs bg-white outline-none focus:ring-2 focus:ring-purple-500"
                    />
                  </>
                ) : (
                  <>
                    <label className="text-[11px] font-bold text-gray-600 block mb-1">Choose Student</label>
                    <select
                      value={historyStudentId}
                      onChange={(e) => setHistoryStudentId(e.target.value)}
                      className="prism-field w-full border rounded-lg p-2 text-xs bg-white outline-none focus:ring-2 focus:ring-purple-500"
                    >
                      <option value="">-- Select Student --</option>
                      {getStudentsForSubject(historySubject).map((stu) => (
                        <option key={stu._id} value={stu._id}>
                          {stu.name} ({stu.id_no})
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>

              <div className="flex items-end">
                <button
                  type="button"
                  onClick={fetchAttendanceHistory}
                  disabled={loadingHistory}
                  className="prism-control prism-primary w-full bg-purple-600 hover:bg-purple-700 text-white font-semibold py-2 rounded-lg text-xs transition shadow disabled:opacity-50"
                >
                  {loadingHistory ? "Querying..." : "View Records"}
                </button>
              </div>
            </div>

            {correctionMessage && <p role="status" className="text-sm text-green-700 mb-2">{correctionMessage}</p>}
            <dialog ref={correctionDialog} aria-labelledby="attendance-correction-title"
              onCancel={(event) => {
                if (correctionSaving.current) event.preventDefault();
                else setCorrection(null);
              }}
              className="phase5-confirmation w-[90vw] max-w-md rounded-xl p-5 shadow-xl backdrop:bg-black/50">
              {correction && <form onSubmit={saveAttendanceCorrection} className="space-y-3">
                <h3 id="attendance-correction-title" className="font-bold">Confirm attendance correction</h3>
                <p>{correction.student.name} will change from {correction.previous} to {correction.status}. The change and reason will be recorded.</p>
                <label className="block text-sm font-semibold">Correction reason
                  <textarea required maxLength={500} value={correction.reason} disabled={correctionBusy}
                    onChange={(event) => setCorrection({ ...correction, reason: event.target.value })}
                    className="prism-field block w-full rounded border p-2" />
                </label>
                {correctionError && <p role="alert" className="text-red-700">{correctionError}</p>}
                <div className="flex justify-end gap-2">
                  <CloseButton autoFocus disabled={correctionBusy} onClick={() => {
                    correctionDialog.current.close();
                    setCorrection(null);
                  }}>Cancel</CloseButton>
                  <button type="submit" disabled={correctionBusy || !correction.reason.trim()}
                    className="prism-control prism-primary rounded bg-purple-700 text-white px-3 py-2">{correctionBusy ? "Saving…" : "Confirm correction"}</button>
                </div>
              </form>}
            </dialog>
            <div className="prism-table-scroll overflow-auto flex-1 border rounded-lg p-2">
              {loadingHistory ? (
                <p className="prism-loading-line text-center py-8 text-gray-400 text-xs">Loading database records...</p>
              ) : !historyResults ? (
                <div className="text-center py-10 text-gray-400 text-xs">
                  Select criteria and click <span className="font-semibold text-purple-700">View Records</span> to fetch history.
                </div>
              ) : historyResults.type === "byDate" ? (
                historyResults.records.length === 0 ? (
                  <p className="text-center py-8 text-gray-400 text-xs">
                    No attendance was taken on {historyResults.date} for this subject.
                  </p>
                ) : (
                  <table className="prism-table w-full text-xs text-left">
                    <thead className="bg-gray-100 text-gray-700 uppercase">
                      <tr>
                        <th className="p-2.5">Student Name</th>
                        <th>Roll / ID</th>
                        <th>Course Track</th>
                        <th className="text-right pr-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {historyResults.records.map((r, i) => (
                        <tr key={i} className="hover:bg-gray-50">
                          <td className="p-2.5 font-semibold text-gray-800">{r.student?.name || "Student"}</td>
                          <td className="text-gray-600 font-mono">{r.student?.id_no}</td>
                          <td className="text-gray-500">{r.student?.course || "General"}</td>
                          <td className="text-right pr-4">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                                r.status === "present"
                                  ? "bg-green-100 text-green-700 border border-green-200"
                                  : "bg-red-100 text-red-700 border border-red-200"
                              }`}
                            >
                              {r.status === "present" ? "Present ✓" : "Absent ✗"}
                            </span>
                            {historyResults.canCorrect && r.student?._id && <button type="button"
                              className="ml-2 text-purple-700 underline focus-visible:ring-2 focus-visible:ring-purple-500"
                              aria-label={`Correct attendance for ${r.student.name}`} onClick={() => {
                                setCorrectionError("");
                                setCorrectionMessage("");
                                setCorrection({
                                  attendanceId: historyResults.attendanceId, student: r.student, previous: r.status,
                                  status: r.status === "present" ? "absent" : "present", reason: "",
                                });
                              }}>Correct</button>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              ) : historyResults.history.length === 0 ? (
                <p className="text-center py-8 text-gray-400 text-xs">
                  No attendance logs found for this student in this subject.
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="flex justify-between items-center bg-purple-50 p-2.5 rounded-lg border border-purple-100 mb-2">
                    <span className="text-xs font-bold text-purple-900">
                      Total Recorded Lectures: {historyResults.history.length}
                    </span>
                    <span className="text-xs font-bold text-green-700">
                      Attended: {historyResults.history.filter((h) => h.status === "present").length} (
                      {Math.round(
                        (historyResults.history.filter((h) => h.status === "present").length /
                          historyResults.history.length) *
                          100
                      )}
                      %)
                    </span>
                  </div>

                  <table className="prism-table w-full text-xs text-left">
                    <thead className="bg-gray-100 text-gray-700 uppercase">
                      <tr>
                        <th className="p-2.5">Lecture Date</th>
                        <th>Day</th>
                        <th className="text-right pr-4">Recorded Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {historyResults.history.map((h, idx) => {
                        const d = new Date(h.date);
                        return (
                          <tr key={idx} className="hover:bg-gray-50">
                            <td className="p-2.5 font-semibold text-gray-800">{d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}</td>
                            <td className="text-gray-500">
                              {d.toLocaleDateString("en-US", { weekday: "long", timeZone: "Asia/Kolkata" })}
                            </td>
                            <td className="text-right pr-4">
                              <span
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                                  h.status === "present"
                                    ? "bg-green-100 text-green-700 border border-green-200"
                                    : "bg-red-100 text-red-700 border border-red-200"
                                }`}
                              >
                                {h.status === "present" ? "Present ✓" : "Absent ✗"}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {/* 3. PUBLISH ASSIGNMENT MODAL */}
      {activeModal === "assignments" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-md w-full p-6 shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-800">Publish Assignment</h3>
              <CloseButton aria-label="Close" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
            </div>
            <form onSubmit={handleCreateAssignment} className="space-y-3 overflow-y-auto pr-1">
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Assignment Title</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Unit 2 Case Study"
                  value={assignmentForm.title}
                  onChange={(e) => setAssignmentForm({ ...assignmentForm, title: e.target.value })}
                  className="prism-field w-full border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Subject</label>
                <select
                  required
                  value={assignmentForm.subject}
                  onChange={(e) => setAssignmentForm({ ...assignmentForm, subject: e.target.value })}
                  className="prism-field w-full border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-purple-500 bg-white"
                >
                  <option value="">-- Choose Subject --</option>
                  {stats.subjects.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.subjectName} ({s.subjectCode}) - Sem {s.semester}
                    </option>
                  ))}
                </select>
                  {divisionField("assignment", assignmentForm.subject)}
              </div>
              <div>
                <label htmlFor="assignmentPublishDate" className="text-xs font-semibold text-gray-600 block mb-1">Upload Date</label>
                <input id="assignmentPublishDate" type="date" required min={campusToday} value={assignmentPublishDate}
                  onChange={(e) => setAssignmentForm({ ...assignmentForm, publishDate: e.target.value })}
                  className="prism-field w-full border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-purple-500" />
                <p className="text-[10px] text-gray-500 mt-1">Students can see the assignment from this date (campus time).</p>
              </div>
              <div>
                <label htmlFor="assignmentDueDate" className="text-xs font-semibold text-gray-600 block mb-1">Due / End Date</label>
                <input
                  id="assignmentDueDate"
                  required
                  type="date"
                  min={assignmentPublishDate}
                  value={assignmentForm.dueDate}
                  onChange={(e) => setAssignmentForm({ ...assignmentForm, dueDate: e.target.value })}
                  className="prism-field w-full border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Instructions / Description</label>
                <textarea
                  rows="3"
                  placeholder="Write problem statement or requirements..."
                  value={assignmentForm.description}
                  onChange={(e) => setAssignmentForm({ ...assignmentForm, description: e.target.value })}
                  className="prism-field w-full border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
              <div>
                <label htmlFor="assignmentPdfInput" className="text-xs font-semibold text-gray-600 block mb-1">Attach Document / PDF (Required)</label>
                <input
                  id="assignmentPdfInput"
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.txt"
                  required
                  onInvalid={(e) => e.currentTarget.setCustomValidity("Please attach an assignment file.")}
                  onChange={(e) => {
                    e.currentTarget.setCustomValidity("");
                    setAssignmentPdf(e.target.files[0]);
                  }}
                  className="prism-field w-full border rounded-lg px-3 py-1.5 text-sm text-gray-600 file:mr-3 file:py-1 file:px-3 file:rounded file:border-0 file:text-xs file:bg-purple-50 file:text-purple-700 file:font-semibold"
                />
              </div>
              <button
                type="submit"
                disabled={publishing}
                className="prism-control prism-primary w-full bg-purple-600 hover:bg-purple-700 text-white font-semibold py-2 rounded-lg text-sm transition mt-2 disabled:opacity-50"
              >
                {publishing ? "Publishing..." : "Publish Assignment"}
              </button>
            </form>
          </div>
        </WorkspaceDialog>
      )}

      {/* 4. VIEW ASSIGNMENT DETAILS MODAL */}
      {activeModal === "viewAssignment" && selectedAssignment && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-lg font-bold text-gray-800">{selectedAssignment.title}</h3>
              <CloseButton aria-label="Close" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
            </div>
            <div className="text-sm space-y-3 text-gray-600">
              <p><span className="font-semibold text-gray-700">Subject:</span> {selectedAssignment.subject?.subjectName} ({selectedAssignment.subject?.subjectCode})</p>
              <p><span className="font-semibold text-gray-700">Upload Date:</span> {new Date(selectedAssignment.publishDate || selectedAssignment.createdAt).toLocaleString()}</p>
              <p><span className="font-semibold text-gray-700">Due / End Date:</span> {new Date(selectedAssignment.dueDate).toLocaleString()}</p>
              {selectedAssignment.description && (
                <div className="pt-2 border-t text-gray-700">
                  <span className="font-semibold text-xs text-gray-500 uppercase">Instructions</span>
                  <p className="mt-1 text-xs bg-gray-50 p-2.5 rounded border border-gray-100 whitespace-pre-line">
                    {selectedAssignment.description}
                  </p>
                </div>
              )}
              {selectedAssignment.fileUrl && (
                <div className="pt-2 border-t">
                  <span className="font-semibold text-xs text-gray-500 uppercase block mb-1.5">Attached Question File</span>
                  <CourseworkDownload fileUrl={selectedAssignment.fileUrl} className="inline-flex items-center gap-1.5 text-xs bg-purple-50 text-purple-700 border border-purple-200 px-3 py-2 rounded-lg hover:bg-purple-100 font-semibold transition"
                  >
                    <span className="prism-module-icon"><WorkspaceGlyph label="Download" /></span>Open / Download File
                  </CourseworkDownload>
                </div>
              )}
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {/* 5. STUDENT SUBMISSIONS MODAL */}
      {activeModal === "submissionsList" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-3xl w-full p-6 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center mb-3">
              <div>
                <h3 className="text-lg font-bold text-gray-800">Student Submissions</h3>
                {submissionModalData?.assignment && (
                  <p className="text-xs text-gray-500">
                    <span className="font-semibold text-gray-700">{submissionModalData.assignment.title}</span> • Due Date:{" "}
                    <span className="text-red-600 font-medium">
                      {new Date(submissionModalData.assignment.dueDate).toLocaleDateString()}
                    </span>
                  </p>
                )}
              </div>
              <CloseButton aria-label="Close"
                onClick={() => {
                  setActiveModal(null);
                  setSubmissionModalData(null);
                  setEvaluation(null);
                  setEvaluationError("");
                }}
                className="text-gray-400 hover:text-gray-600 text-lg"
              ></CloseButton>
            </div>

            {evaluation && <form onSubmit={saveEvaluation} className="prism-surface mb-3 grid gap-2 rounded-lg border p-3 sm:grid-cols-[140px_1fr_auto] sm:items-end">
              <label className="grid gap-1 text-xs font-semibold">Marks out of {submissionModalData.assignment.maxMarks ?? 100}
                <input className="prism-field w-full rounded-lg border p-2" type="number" required min={0} step="any"
                  max={submissionModalData.assignment.maxMarks ?? 100} value={evaluation.marks}
                  onChange={(e) => setEvaluation({ ...evaluation, marks: e.target.value })} />
              </label>
              <label className="grid gap-1 text-xs font-semibold">Feedback
                <textarea className="prism-field w-full rounded-lg border p-2" rows={2} value={evaluation.feedback}
                  maxLength={1500} onChange={(e) => setEvaluation({ ...evaluation, feedback: e.target.value })} />
              </label>
              <div className="flex gap-2">
                <button type="button" className="prism-control rounded-lg border px-3 py-2 text-xs" disabled={evaluationBusy} onClick={() => setEvaluation(null)}>Cancel</button>
                <button type="submit" className="prism-control prism-primary rounded-lg bg-purple-700 px-3 py-2 text-xs font-semibold text-white" disabled={evaluationBusy}>{evaluationBusy ? "Saving…" : "Save evaluation"}</button>
              </div>
              {evaluationError && <p className="text-xs text-red-700 sm:col-span-3" role="alert">{evaluationError}</p>}
            </form>}
            <div className="overflow-y-auto flex-1 border rounded-lg p-2">
              {loadingSubmissions ? (
                <p className="text-center py-8 text-gray-400 text-sm">Fetching student submissions...</p>
              ) : !submissionModalData?.submissions || submissionModalData.submissions.length === 0 ? (
                <p className="text-center py-8 text-gray-400 text-sm">No submissions recorded for this assignment yet.</p>
              ) : (
                <table className="prism-table w-full text-xs text-left">
                  <thead className="bg-gray-100 text-gray-700 uppercase">
                    <tr>
                      <th className="p-2.5">Student</th>
                      <th>Roll No</th>
                      <th>Submitted At</th>
                      <th>Status</th>
                      <th className="text-right pr-4">File</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {submissionModalData.submissions.map((sub) => {
                      const submitDate = new Date(sub.submittedAt || sub.createdAt);
                      const dueDate = new Date(submissionModalData.assignment.dueDate);
                      const isLate = sub.isLate ?? (submitDate > dueDate);

                      return (
                        <tr key={sub._id} className="hover:bg-gray-50">
                          <td className="p-2.5 font-semibold text-gray-800">{sub.student?.name || "Unknown"}</td>
                          <td className="text-gray-600 font-mono">{sub.student?.id_no}</td>
                          <td className="text-gray-500">
                            {submitDate.toLocaleDateString()} at{" "}
                            {submitDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </td>
                          <td>
                            <span
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                                isLate
                                  ? "bg-red-100 text-red-700 border border-red-200"
                                  : "bg-green-100 text-green-700 border border-green-200"
                              }`}
                            >
                              {isLate ? "Late Submission" : "On Time"}
                            </span>
                          </td>
                          <td className="text-right pr-4">
                            {sub.fileUrl ? (
                              <CourseworkDownload fileUrl={sub.fileUrl} className="bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 font-semibold px-2.5 py-1 rounded text-[11px] transition inline-block"
                              >
                                <span className="prism-module-icon"><WorkspaceGlyph label="Files" /></span>View PDF
                              </CourseworkDownload>
                            ) : (
                              <span className="text-gray-400 italic">No document</span>
                            )}
                            <button type="button" className="prism-control ml-2 rounded-lg border px-2.5 py-1.5 font-semibold text-purple-700"
                              onClick={() => { setEvaluationError(""); setEvaluation({ id: sub._id, marks: sub.evaluation?.marks ?? "", feedback: sub.evaluation?.feedback || "" }); }}>
                              {sub.evaluation?.evaluatedAt ? "Edit marks (" + sub.evaluation.marks + ")" : "Evaluate"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {/* 6. TEACHER MANAGE QUIZZES MODAL */}
      {activeModal === "manageQuizzes" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-3xl w-full p-6 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="phase5-quiz-heading flex justify-between items-center mb-4">
              <div className="phase5-dialog-heading"><img src="/prism/signature-quiz.svg" alt="" width="41" height="41" /><div>
                <h3>My Subject Quizzes</h3>
                <p className="text-xs text-gray-500">Create timed, anti-cheat MCQ tests for your assigned classes</p></div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (stats.subjects.length === 0) {
                      alert("You have no allocated subjects to create quizzes for.");
                      return;
                    }
                    setQuizForm({
                      title: "",
                      subject: stats.subjects[0]._id,
                      openDate: getCurrentLocalDateTime(),
                      closeDate: getDefaultQuizCloseDate(),
                      timeLimitMinutes: "10",
                      questions: [{ questionText: "", options: ["", "", "", ""], correctAnswer: 0 }],
                    });
                    setActiveModal("createQuiz");
                  }}
                  className="prism-control prism-primary bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold px-3 py-2 rounded-lg transition"
                >
                  + Create New Quiz
                </button>
                <CloseButton aria-label="Close" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
              </div>
            </div>

            <div className="phase5-quiz-list">
              {teacherQuizzes.length === 0 ? (
                <p className="text-center py-8 text-gray-400 text-sm">No quizzes published for your subjects yet.</p>
              ) : (
                teacherQuizzes.map((q) => (
                  <div key={q._id} className="phase5-quiz-card">
                    <div>
                      <h4>{q.title}</h4>
                      <div className="phase5-quiz-meta">
                        <span>{q.subject?.subjectName} ({q.subject?.subjectCode})</span>
                        <span>{q.questions?.length} MCQs</span>
                        <span>{q.timeLimitMinutes} min</span>
                      </div>
                      <div className="phase5-quiz-dates">
                        <span>Opens {new Date(q.openDate || q.createdAt).toLocaleString()}</span>
                        <span>Closes {new Date(q.closeDate || q.dueDate).toLocaleString()}</span>
                      </div>
                    </div>
                    <button
                      onClick={() => handleViewQuizResults(q._id)}
                      className="prism-tertiary prism-control text-xs bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 font-bold px-3 py-1.5 rounded-lg transition"
                    >
                      View Scores <span className="prism-module-icon"><WorkspaceGlyph label="Results" /></span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {/* 7. CREATE MCQ QUIZ MODAL (STRICTLY ALLOCATED SUBJECTS) */}
      {activeModal === "createQuiz" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-2 sm:p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-3xl w-full p-4 sm:p-6 shadow-2xl max-h-[92dvh] flex flex-col">
            <div className="flex shrink-0 justify-between items-start gap-3 pb-3 border-b border-purple-100">
              <div>
                <h3 className="text-lg font-bold text-gray-800">Create Subject MCQ Quiz</h3>
                <p className="text-[11px] text-gray-500">Anti-cheat tab monitoring and countdown timer automatically enforced</p>
              </div>
              <CloseButton aria-label="Close" onClick={() => setActiveModal("manageQuizzes")} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
            </div>

            <form onSubmit={handleCreateQuiz} className="min-h-0 flex-1 overflow-y-auto px-1 pb-1 pt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="teacherQuizTitle" className="text-xs font-semibold text-gray-600 block mb-1">Quiz Title</label>
                  <input
                    id="teacherQuizTitle"
                    required
                    type="text"
                    minLength="3"
                    maxLength="150"
                    placeholder="e.g. Unit 1 Objective Assessment"
                    value={quizForm.title}
                    onChange={(e) => setQuizForm({ ...quizForm, title: e.target.value })}
                    className="prism-field block w-full min-w-0 border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
                <div>
                  <label htmlFor="teacherQuizSubject" className="text-xs font-semibold text-gray-600 block mb-1">Your Allocated Subject</label>
                  <select
                    id="teacherQuizSubject"
                    required
                    value={quizForm.subject}
                    onChange={(e) => setQuizForm({ ...quizForm, subject: e.target.value })}
                    className="prism-field block w-full min-w-0 border rounded-lg px-3 py-2 text-sm bg-white outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    {stats.subjects.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.subjectName} ({s.subjectCode}) - Sem {s.semester}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">{divisionField("quiz", quizForm.subject)}</div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                <div>
                  <label htmlFor="teacherQuizOpen" className="text-xs font-semibold text-gray-600 block mb-1">Open Date & Time</label>
                  <input
                    id="teacherQuizOpen"
                    required
                    type="datetime-local"
                    min={getCurrentLocalDateTime()}
                    value={quizForm.openDate}
                    onChange={(e) => setQuizForm({ ...quizForm, openDate: e.target.value, closeDate: quizForm.closeDate && quizForm.closeDate > e.target.value ? quizForm.closeDate : "" })}
                    className="prism-field block w-full min-w-0 border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
                <div>
                  <label htmlFor="teacherQuizClose" className="text-xs font-semibold text-gray-600 block mb-1">Close Date & Time</label>
                  <input
                    id="teacherQuizClose"
                    required
                    type="datetime-local"
                    min={quizForm.openDate || getCurrentLocalDateTime()}
                    value={quizForm.closeDate}
                    onChange={(e) => setQuizForm({ ...quizForm, closeDate: e.target.value })}
                    className="prism-field block w-full min-w-0 border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
                <div>
                  <label htmlFor="teacherQuizLimit" className="text-xs font-semibold text-gray-600 block mb-1">Time Limit (Minutes)</label>
                  <input
                    id="teacherQuizLimit"
                    required
                    type="number"
                    min="1"
                    max="180"
                    value={quizForm.timeLimitMinutes}
                    onChange={(e) => setQuizForm({ ...quizForm, timeLimitMinutes: e.target.value })}
                    className="prism-field block w-full min-w-0 border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-purple-200 bg-purple-50 p-4 space-y-3">
                <h4 className="font-bold text-sm">Bulk MCQ Entry</h4>
                <p className="text-xs text-gray-600">Supported formats: CSV, Excel (.xlsx, .xls), PDF (text-based), Word (.docx), and TXT. Each MCQ must contain a question, options A-D, and an Answer line. Scanned PDFs are not supported.</p>
                <textarea rows={7} value={quizForm.bulkQuestionsText} onChange={e => setQuizForm(prev => ({ ...prev, bulkQuestionsText: e.target.value }))} placeholder={'Q1. What is DBMS?\nA. Database Management System\nB. Data Base Machine\nC. Digital Base\nD. None\nAnswer: A'} className="prism-field w-full border rounded-lg p-2 text-sm" />
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" onClick={handleBulkPaste} className="prism-control prism-primary px-3 py-2 rounded-lg bg-purple-600 text-white text-xs font-bold">Add pasted questions</button>
                  <label className="px-3 py-2 rounded-lg bg-white border text-xs font-bold cursor-pointer">Import MCQs (CSV, Excel, PDF, Word, TXT) <input type="file" accept=".csv,.xlsx,.xls,.pdf,.docx,.txt,text/csv,application/pdf" onChange={handleCsvImport} className="hidden" /></label>
                </div>
                <div className="grid gap-3 border-t border-purple-200 pt-3 text-sm sm:grid-cols-2">
                  <label className="flex gap-2 items-center"><input type="checkbox" checked={quizForm.shuffleQuestions} onChange={e => setQuizForm(p => ({...p, shuffleQuestions:e.target.checked}))}/> Shuffle questions</label>
                  <label className="flex gap-2 items-center"><input type="checkbox" checked={quizForm.shuffleOptions} onChange={e => setQuizForm(p => ({...p, shuffleOptions:e.target.checked}))}/> Shuffle options</label>
                  <label className="flex flex-wrap gap-2 items-center sm:col-span-2">Random questions (0 = all) <input type="number" min="0" max="100" value={quizForm.questionCount} onChange={e => setQuizForm(p => ({...p, questionCount:e.target.value === "" ? "" : Number(e.target.value)}))} className="prism-field w-20 border rounded p-1"/></label>
                </div>
              </div>

              {/* QUESTIONS BUILDER */}
              <div className="space-y-3 border-t border-purple-100 pt-4">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <h4 className="font-bold text-xs uppercase text-gray-700">MCQ Questions ({quizForm.questions.length})</h4>
                  <button
                    type="button"
                    onClick={handleAddQuestionToForm}
                    className="prism-control prism-tertiary rounded-lg px-3 py-2 text-xs font-semibold text-purple-700"
                  >
                    + Add Another Question
                  </button>
                </div>

                {quizForm.questions.map((q, qIndex) => (
                  <div key={qIndex} className="min-w-0 rounded-xl border border-purple-100 bg-purple-50/50 p-3 sm:p-4 space-y-3">
                    <div className="flex justify-between items-center gap-2">
                      <label htmlFor={`quizQuestion-${qIndex}`} className="text-sm font-semibold text-gray-800">Question {qIndex + 1}</label>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleRemoveQuestionFromForm(qIndex)}
                          className="text-[11px] font-bold text-red-500 hover:text-red-700"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                    <input
                      id={`quizQuestion-${qIndex}`}
                      required
                      type="text"
                      minLength="3"
                      maxLength="500"
                      placeholder="Enter question statement..."
                      value={q.questionText}
                      onChange={(e) => handleQuestionChange(qIndex, "questionText", e.target.value)}
                      className="prism-field block w-full min-w-0 border rounded-lg px-3 py-2 text-sm bg-white outline-none focus:ring-2 focus:ring-purple-500 font-semibold"
                    />

                    <fieldset className="min-w-0">
                      <legend className="mb-2 text-xs font-semibold text-gray-600">Answer options &middot; Select the correct answer</legend>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {q.options.map((opt, optIndex) => (
                          <div key={optIndex} className={`flex min-w-0 items-center gap-2 rounded-lg border bg-white p-1.5 ${q.correctAnswer === optIndex ? "border-purple-400" : "border-purple-100"}`}>
                            <label className="flex shrink-0 cursor-pointer items-center gap-1.5 px-1 text-xs font-semibold text-purple-700">
                              <input
                                type="radio"
                                name={`correct-${qIndex}`}
                                checked={q.correctAnswer === optIndex}
                                onChange={() => handleQuestionChange(qIndex, "correctAnswer", optIndex)}
                                className="h-4 w-4 accent-purple-600"
                                aria-label={`Mark option ${String.fromCharCode(65 + optIndex)} correct for question ${qIndex + 1}`}
                              />
                              <span aria-hidden="true">{String.fromCharCode(65 + optIndex)}</span>
                            </label>
                            <input
                              required
                              type="text"
                              maxLength="200"
                              aria-label={`Question ${qIndex + 1}, option ${String.fromCharCode(65 + optIndex)}`}
                              placeholder={`Option ${String.fromCharCode(65 + optIndex)}`}
                              value={opt}
                              onChange={(e) => handleOptionChange(qIndex, optIndex, e.target.value)}
                              className="prism-field min-w-0 flex-1 rounded-md px-2 py-1 text-sm"
                            />
                          </div>
                        ))}
                      </div>
                    </fieldset>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                className="prism-control prism-primary w-full py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-semibold transition shadow"
              >
                Publish Quiz
              </button>
            </form>
          </div>
        </WorkspaceDialog>
      )}

      {/* 8. VIEW QUIZ SCORES & CHEAT ATTEMPTS */}
      {activeModal === "quizResults" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-2xl w-full p-6 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center mb-3">
              <div>
                <h3 className="text-lg font-bold text-gray-800">Quiz Evaluation Results</h3>
                <p className="text-xs text-gray-500">{quizResultsData?.quiz?.title}</p>
              </div>
              <CloseButton aria-label="Close" onClick={() => setActiveModal("manageQuizzes")} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
            </div>

            <div className="overflow-y-auto flex-1 border rounded-lg p-2">
              {loadingQuizResults ? (
                <p className="prism-loading-line text-center py-6 text-gray-400 text-xs">Loading performance records...</p>
              ) : !quizResultsData?.attempts || quizResultsData.attempts.length === 0 ? (
                <p className="text-center py-6 text-gray-400 text-xs">No students have taken this quiz yet.</p>
              ) : (
                <table className="prism-table w-full text-xs text-left">
                  <thead className="bg-gray-100 text-gray-700 uppercase">
                    <tr>
                      <th className="p-2.5">Student</th>
                      <th>Roll No</th>
                      <th>Score</th>
                      <th>Submission Status</th>
                      <th className="text-right pr-4">Percentage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {quizResultsData.attempts.map((att) => (
                      <tr key={att._id} className="hover:bg-gray-50">
                        <td className="p-2.5 font-semibold text-gray-800">{att.student?.name}</td>
                        <td className="text-gray-600 font-mono">{att.student?.id_no}</td>
                        <td className="font-bold text-purple-700">{att.score} / {att.totalQuestions}</td>
                        <td>
                          {att.submissionReason === "tab_switch" ? (
                            <span className="text-[11px] bg-red-100 text-red-700 font-bold px-2 py-0.5 rounded-full">
                              <span className="prism-module-icon"><WorkspaceGlyph label="Warning" /></span> Terminated (Tab Switch)
                            </span>
                          ) : att.submissionReason === "timeout" ? (
                            <span className="text-[11px] bg-yellow-100 text-yellow-700 font-bold px-2 py-0.5 rounded-full">
                              ⏱️ Auto (Time Up)
                            </span>
                          ) : (
                            <span className="text-[11px] bg-green-100 text-green-700 font-bold px-2 py-0.5 rounded-full">
                              <span className="prism-module-icon"><WorkspaceGlyph label="Success" /></span> Normal Finish
                            </span>
                          )}
                        </td>
                        <td className="text-right pr-4 font-bold text-gray-800">
                          {Math.round((att.score / att.totalQuestions) * 100)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {/* 9. VIEW STUDY MATERIALS MODAL */}
      {activeModal === "viewMaterials" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-2xl w-full p-6 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-800">Uploaded Study Materials</h3>
                <p className="text-xs text-gray-500">Live database materials uploaded for your students</p>
              </div>
              <CloseButton aria-label="Close" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
            </div>
            <input
              type="text"
              placeholder="Search materials..."
              value={materialSearch}
              onChange={(e) => setMaterialSearch(e.target.value)}
              className="prism-field w-full border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-purple-500 mb-3"
            />
            <div className="overflow-y-auto flex-1 divide-y border rounded-lg p-2">
              {materialsList.filter((m) => m.title?.toLowerCase().includes(materialSearch.toLowerCase())).length === 0 ? (
                <p className="text-center py-6 text-gray-400 text-sm">No study materials found.</p>
              ) : (
                materialsList
                  .filter((m) => m.title?.toLowerCase().includes(materialSearch.toLowerCase()))
                  .map((m) => (
                    <div key={m._id} className="py-3 px-3 flex justify-between items-center hover:bg-gray-50">
                      <div>
                        <p className="font-semibold text-sm text-gray-800">{m.title}</p>
                        <p className="text-xs text-gray-500">
                          Subject: <span className="font-medium text-purple-700">{m.subject?.subjectName} ({m.subject?.subjectCode})</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <CourseworkDownload fileUrl={m.fileUrl} className="text-xs bg-purple-50 text-purple-700 font-semibold px-3 py-1.5 rounded-lg border border-purple-200 hover:bg-purple-100 transition"
                        >
                          <span className="prism-module-icon"><WorkspaceGlyph label="Files" /></span>Open File
                        </CourseworkDownload>
                        <button
                          onClick={() => handleDeleteMaterial(m._id)}
                          className="prism-control text-xs bg-red-50 text-red-600 font-semibold px-2.5 py-1.5 rounded-lg border border-red-200 hover:bg-red-100 transition"
                        >
                          <span className="prism-module-icon"><WorkspaceGlyph label="Delete" /></span>
                        </button>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {/* 10. MY SUBJECTS MODAL */}
      {activeModal === "courseProgress" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white phase6-module max-w-5xl w-full p-4 sm:p-6 max-h-[94dvh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-800"><span className="prism-module-icon"><WorkspaceGlyph label="Courses" /></span> Course Progress</h3>
                <p className="text-xs text-gray-500 mt-1">Update completed syllabus topics for your allocated subjects.</p>
              </div>
              <CloseButton aria-label="Close" type="button" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-700 text-lg"></CloseButton>
            </div>

            {loadingCourseTrackers ? (
              <p className="prism-loading-line text-sm text-gray-400 text-center py-8">Loading course progress...</p>
            ) : courseTrackers.length === 0 ? (
              <div className="text-center py-10 border border-dashed rounded-xl bg-gray-50">
                <p className="font-semibold text-gray-700">No subjects are assigned to you.</p>
                <p className="text-xs text-gray-500 mt-1">Ask Admin to assign a subject first.</p>
              </div>
            ) : (
              <SyllabusProgress trackers={courseTrackers} drafts={courseProgressDrafts} onToggle={handleToggleCourseProgress} onSave={handleSaveCourseProgress} saving={savingCourseProgress} />
            )}
          </div>
        </WorkspaceDialog>
      )}

      {activeModal === "subjects" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface fusion-subject-dialog w-full max-w-2xl p-5 sm:p-6">
            <div className="flex justify-between items-center mb-4">
              <div className="fusion-subject-title"><WorkspaceGlyph label="Subjects" /><h3>My Allocated Subjects</h3></div>
              <CloseButton aria-label="Close" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
            </div>
            <div className="fusion-subject-list">
              {stats.subjects.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-4">No subjects allocated yet by Administrator.</p>
              ) : (
                stats.subjects.map((sub) => (
                  <div id={"search-subject-" + sub._id} tabIndex={-1} key={sub._id} className="fusion-subject-card">
                    <WorkspaceGlyph label="Subject" /><div>
                      <p className="fusion-subject-name">{sub.subjectName}</p>
                      <div className="fusion-subject-meta"><span>Code: {sub.subjectCode}</span><span>Sem {sub.semester}</span></div>
                    </div>
                    <span className="fusion-subject-course">
                      {sub.course?.courseName || "General"}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {/* 11. PROFILE & MANDATORY PASSWORD MODAL */}
      {activeModal === "profile" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-2xl max-w-md w-full max-h-[94dvh] shadow-2xl overflow-y-auto">
            <div className="flex justify-between items-center border-b px-6 py-4">
              <div><h3 className="text-lg font-bold text-gray-800">{profileView ? "My Profile" : "Change password"}</h3><p className="text-xs text-gray-500 mt-1">{profileView ? "View your faculty account information." : "Manage sign-in security for this account."}</p></div>
              <CloseButton aria-label="Close" type="button" onClick={() => { setActiveModal(null); setProfileView(true); }} className="text-gray-400 hover:text-gray-700 text-xl"></CloseButton>
            </div>

            {profileView && <><PasswordUpdated result={passwordResult} />
            <div className="flex flex-col items-center pt-6">
              <div className="w-24 h-24 rounded-full overflow-hidden border-4 border-purple-100 bg-gray-100 flex items-center justify-center text-2xl font-bold text-purple-700">
                {user?.profilePhoto ? <PrivateUploadImage path={user.profilePhoto} alt="Faculty profile" className="w-full h-full object-cover" /> : (user?.name ? user.name.charAt(0).toUpperCase() : "T")}
              </div>

              <p className="font-bold text-gray-800 mt-3">{user?.name || "Faculty"}</p>
              <span className="text-xs bg-purple-100 text-purple-700 px-3 py-1 rounded-full mt-1">Teacher</span>
            </div>

            </>}
            {profileView ? (
              <div className="p-6 space-y-3">
                {[['FACULTY ID', user?.id_no], ['FULL NAME', user?.name], ['EMAIL', user?.email], ['DEPARTMENT / PROGRAM', user?.department || 'General']].map(([label,value]) => <div key={label}><p className="text-[11px] font-bold text-gray-500 mb-1">{label}</p><div className="bg-gray-50 rounded-lg p-3 text-sm font-medium text-gray-700">{value || "—"}</div></div>)}
                <button type="button" onClick={() => { setPasswordResult(null); setProfileView(false); }} className="prism-control prism-primary w-full py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-semibold mt-2"><span className="prism-module-icon"><WorkspaceGlyph label="Edit" /></span> Change password</button>
              </div>
            ) : (
              <ChangePassword onCancel={() => setProfileView(true)} onSuccess={(emailFailed) => {
                setPasswordResult({ emailFailed });
                setProfileView(true);
              }} />
            )}
          </div>
        </WorkspaceDialog>
      )}

      {activeModal === "teacherCalendar" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-2xl max-w-4xl w-full p-6 shadow-2xl max-h-[90vh] flex flex-col overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-800"><span className="prism-module-icon"><WorkspaceGlyph label="Calendar" /></span> Faculty Academic Calendar</h3>
                <p className="text-xs text-gray-500 mt-1">Automatically generated from your assignments, quizzes and admin campus notices.</p>
              </div>
              <CloseButton aria-label="Close" onClick={()=>setActiveModal(null)} className="text-gray-400 hover:text-gray-700 text-xl"></CloseButton>
            </div>
            <AcademicMonth events={teacherCalendarEvents} />
          </div>
        </WorkspaceDialog>
      )}

      {showTeacherTimetable && (
        <TeacherTimetablePanel
          onClose={() => setShowTeacherTimetable(false)}
        />
      )}

      {showTeacherAttendanceReport && (
        <TeacherAttendanceReportPanel
          subjects={stats.subjects}
          onClose={() => setShowTeacherAttendanceReport(false)}
        />
      )}

      {showTeacherCounseling && (
        <TeacherCounselingPanel
          onClose={() => setShowTeacherCounseling(false)}
        />
      )}


    </WorkspaceShell>
  );
}
