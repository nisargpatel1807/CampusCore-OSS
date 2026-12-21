import { PrivateUploadImage } from "../components/PrivateUpload";
import { clearSession, useAccountSession } from "../utils/session";
import { useWorkspaceRefresh } from "../utils/workspaceSync";
import StudentSubjects, { SubjectPreview } from "../components/prism/StudentSubjects";
import WorkspaceInsights, { useWorkspaceData } from "../components/prism/WorkspaceInsights";
import ChangePassword, { PasswordUpdated } from "../components/prism/ChangePassword";
import AcademicMonth from "../components/prism/AcademicMonth";
import SyllabusProgress from "../components/prism/SyllabusProgress";
import CloseButton from "../components/prism/CloseButton";
import { scrollWorkspace, WorkspaceBar, WorkspaceBrand, WorkspaceDialog, WorkspaceGlyph, WorkspaceHero, WorkspaceMetric, WorkspaceNav, WorkspaceProgress, WorkspaceEmpty, WorkspaceShell, WorkspaceSidebar } from "../components/prism/Workspace";
import { API_ORIGIN } from "../utils/apiOrigin";
import StudentNoticeAttachment from "../components/StudentNoticeAttachment";
import QuizAnswerGroup from "../components/QuizAnswerGroup";
import CourseworkDownload from "../components/CourseworkDownload";
import React, { useMemo, useState, useEffect, useRef } from "react";
import axios from "axios";
import NotificationBell from "../components/NotificationBell";
import StudentFeesPanel from "../components/StudentFeesPanel";
import "../components/FeesManagement.css";
import StudentHelpdeskPanel from "../components/StudentHelpdeskPanel";
import StudentTimetablePanel from "../components/StudentTimetablePanel";
import StudentAttendancePanel from "../components/StudentAttendancePanel";
import StudentResultPanel from "../components/StudentResultPanel";
import StudentCounselingPanel from "../components/StudentCounselingPanel";
import { useNavigate, useLocation } from "react-router-dom";
import "../index.css";


const STUDENT_API = `${API_ORIGIN}/api/student`;
const ATTENDANCE_MIN_PERCENT = 80;


const formatShortDate = (dateLike) => {
  if (!dateLike) return "—";
  const date = new Date(dateLike);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
};

const getStartOfMonth = (year, month) => new Date(year, month, 1);


const calendarKey = (dateLike) => {
  const date = new Date(dateLike);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

export default function StudentDashboard() {
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const publishedResults = useWorkspaceData("/results/student");
  const [insightsOpen, setInsightsOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { token, user } = useAccountSession();
  const [copyEnrollmentMessage, setCopyEnrollmentMessage] = useState("");
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => window.matchMedia("(max-width: 767px)").matches);

  // Student Analytics & Core Data
  const [data, setData] = useState({
    studentInfo: {
      name: "",
      id_no: "",
      course: "",
      semester: 1,
      year: "1st Year",
      email: "",
      profilePhoto: "",
    },
    coursesCount: 0,
    mySubjects: [],
    pendingCount: 0,
    pendingAssignments: [],
    materials: [],
    attendance: {
      overallPct: 100,
      attended: 0,
      missed: 0,
      total: 0,
      breakdown: [],
    },
  });

  // Modal State Selector
  const [activeModal, setActiveModal] = useState(null);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  useEffect(() => {
  const handleEscape = (e) => {
    if (e.key === "Escape" && activeModal === "profile") {
      setActiveModal(null);
      setIsEditingProfile(false);

    }
  };

  document.addEventListener("keydown", handleEscape);

  return () => {
    document.removeEventListener("keydown", handleEscape);
  };
}, [activeModal]);

  // Turn In Assignment Form
  const [submittingAssignment, setSubmittingAssignment] = useState(null);
  const [turnInFile, setTurnInFile] = useState(null);
  const [turnInNotes, setTurnInNotes] = useState("");
  const [uploadingSubmission, setUploadingSubmission] = useState(false);

  // Quiz States
  const [studentQuizzes, setStudentQuizzes] = useState([]);
  const [activeQuiz, setActiveQuiz] = useState(null);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [quizTimerSeconds, setQuizTimerSeconds] = useState(0);
  const quizSubmitting = useRef(false);
  const quizConfirmation = useRef(null);
  const [quizBusy, setQuizBusy] = useState(false);
  const [quizError, setQuizError] = useState("");

  // Service Request Helpdesk State

  // Smart Calendar State
  const [calendarEvents, setCalendarEvents] = useState([]);
  const [calendarFilter, setCalendarFilter] = useState("ALL");
  const [selectedCalendarDate, setSelectedCalendarDate] = useState(null);
  const [selectedCalendarEvent, setSelectedCalendarEvent] = useState(null);
  const now = new Date();
  const [calendarCursor, setCalendarCursor] = useState(new Date(now.getFullYear(), now.getMonth(), 1));
  const [materialFilter, setMaterialFilter] = useState("ALL");
  const [courseTrackers, setCourseTrackers] = useState([]);
  const [loadingCourseTracker, setLoadingCourseTracker] = useState(false);
  const [campusNotices, setCampusNotices] = useState([]);
  const [selectedCampusNotice, setSelectedCampusNotice] = useState(null);
  const [loadingCampusNotices, setLoadingCampusNotices] = useState(false);
  const [showStudentTimetable, setShowStudentTimetable] = useState(false);
  const [showStudentAttendance, setShowStudentAttendance] = useState(false);
  const [showStudentResults, setShowStudentResults] = useState(false);
  const [showStudentCounseling, setShowStudentCounseling] = useState(false);

  const [passwordResult, setPasswordResult] = useState(null);
  const authConfig = { headers: { Authorization: `Bearer ${token}` } };

  // Fetch Dashboard Stats
  const fetchStudentDashboard = async () => {
    try {
      const res = await axios.get(
        `${API_ORIGIN}/api/student/dashboard-data`,
        authConfig,
      );
      setData(res.data);

    } catch (err) {
      console.error("Failed to load student data:", err);
    }
  };

  // Fetch Available Quizzes
  const fetchStudentQuizzes = async () => {
    try {
      const res = await axios.get(
        `${API_ORIGIN}/api/student/quizzes`,
        authConfig,
      );
      setStudentQuizzes(res.data || []);
    } catch (err) {
      console.error("Failed to load student quizzes:", err);
    }
  };

  // Fetch Service Requests

  // Fetch Calendar Events
  const fetchCalendarEvents = async () => {
    try {
      const res = await axios.get(
        `${API_ORIGIN}/api/student/calendar-events`,
        authConfig,
      );
      setCalendarEvents(res.data || []);
    } catch (err) {
      console.error("Failed to fetch calendar events:", err);
    }
  };

  const fetchCourseTrackers = async () => {
    try {
      setLoadingCourseTracker(true);
      const res = await axios.get(`${STUDENT_API}/course-tracker`, authConfig);
      setCourseTrackers(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error("Failed to load course tracker:", err);
      setCourseTrackers([]);
    } finally {
      setLoadingCourseTracker(false);
    }
  };

  const fetchCampusNotices = async () => {
    try {
      setLoadingCampusNotices(true);
      const res = await axios.get(
        `${API_ORIGIN}/api/campus-notices/student`,
        authConfig
      );
      setCampusNotices(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error("Failed to load campus notices:", err);
      setCampusNotices([]);
    } finally {
      setLoadingCampusNotices(false);
    }
  };

  const refreshCoursework = () => {
    fetchStudentDashboard();
    fetchStudentQuizzes();
    fetchCourseTrackers();
  };

  useWorkspaceRefresh({
    academics: refreshCoursework,
    coursework: refreshCoursework,
    attendance: fetchStudentDashboard,
    calendar: () => {
      fetchCalendarEvents();
      fetchCampusNotices();
    },
  });

  useEffect(() => {
    if (!token || user.role !== "student") {
      navigate("/login/student");
      return;
    }
    fetchStudentDashboard();
    fetchStudentQuizzes();
    fetchCalendarEvents();
    fetchCourseTrackers();
    fetchCampusNotices();
    // These functions intentionally run once on mount for the logged-in student.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const open = params.get("open");
    if (!open) return;

    const map = {
      assignments: "assignments",
      materials: "materials",
      quizzes: "studentQuizzes",
      calendar: "smartCalendar",
      helpdesk: "servicePortal",
      fees: "studentFees",
      courseTracker: "courseTracker",
      notices: "campusNotices",
    };

    if (open === "subjects") { setSelectedSubjectId(params.get("subjectId") || ""); setActiveModal("courses"); return; }
    if (open === "timetable") { setShowStudentTimetable(true); return; }
    if (open === "counseling") { setShowStudentCounseling(true); return; }
    if (open === "attendance") { setShowStudentAttendance(true); return; }
    if (open === "results") { setShowStudentResults(true); return; }
    if (open === "profile") { setIsEditingProfile(false); setActiveModal("profile"); return; }
    if (!map[open]) return;

    if (open === "calendar") {
      fetchCalendarEvents();
      setActiveModal("smartCalendar");
      return;
    }

    if (open === "helpdesk") {
      setActiveModal("servicePortal");
      return;
    }

    if (open === "quizzes") {
      fetchStudentQuizzes();
      setActiveModal("studentQuizzes");
      return;
    }

    if (open === "courseTracker") {
      fetchCourseTrackers();
      setActiveModal("courseTracker");
      return;
    }

    if (open === "notices") {
      const noticeId = params.get("noticeId");
      fetchCampusNotices().then((notices) => {
        if (noticeId) {
          const selected = notices.find(
            (notice) => String(notice._id) === String(noticeId)
          );
          setSelectedCampusNotice(selected || null);
        } else {
          setSelectedCampusNotice(null);
        }
        setActiveModal("campusNotices");
      });
      return;
    }

    setActiveModal(map[open]);
  }, [location.search]);

  // Submit Assignment PDF
  const handleTurnInSubmit = async (e) => {
    e.preventDefault();

    if (!submittingAssignment) {
      alert("Please select an assignment first.");
      return;
    }

    if (!turnInFile) {
      alert("Validation Error: Please select a PDF solution file.");
      return;
    }

    if (turnInFile.type !== "application/pdf") {
      alert("Only PDF files are allowed for assignment submission.");
      return;
    }

    if (turnInFile.size > 10 * 1024 * 1024) {
      alert("The submission PDF must be smaller than 10 MB.");
      return;
    }

    if (turnInNotes.trim().length > 1000) {
      alert("Submission notes cannot exceed 1000 characters.");
      return;
    }

    const formData = new FormData();
    formData.append("file", turnInFile);
    formData.append("notes", turnInNotes.trim());

    try {
      setUploadingSubmission(true);
      const response = await axios.post(
        `${STUDENT_API}/assignments/${submittingAssignment._id}/submit`,
        formData,
        {
          headers: {
            ...authConfig.headers,
            "Content-Type": "multipart/form-data",
          },
        },
      );

      alert(response.data.message || "Assignment submitted successfully!");
      setTurnInFile(null);
      setTurnInNotes("");
      setSubmittingAssignment(null);
      setActiveModal(null);
      await fetchStudentDashboard();
    } catch (err) {
      if (err.response?.status === 409) {
        alert(err.response.data.message || "This assignment is already submitted.");
      } else {
        alert(err.response?.data?.message || "Failed to submit assignment.");
      }
    } finally {
      setUploadingSubmission(false);
    }
  };

  // Quiz Execution Handlers
  const handleStartQuiz = async (quiz) => {
    if (quiz.hasAttempted) return alert("You have already completed this quiz.");
    if (quiz.isNotOpen) return alert(`This quiz opens on ${new Date(quiz.openDate || quiz.createdAt).toLocaleString()}.`);
    if (quiz.isExpired) return alert("This quiz is already closed.");
    try {
      const res = await axios.post(`${API_ORIGIN}/api/student/quizzes/${quiz._id}/start`, {}, authConfig);
      const started = res.data;
      if (!Array.isArray(started.questions) || !started.questions.length) return alert("This quiz has no questions available.");
      const remaining = Number(started.remainingSeconds);
      if (!Number.isFinite(remaining) || remaining <= 0) return alert("This quiz attempt has expired.");
      setActiveQuiz({ _id: quiz._id, title: started.title, questions: started.questions, deadline: performance.now() + remaining * 1000 });
      setCurrentQuestionIndex(0);
      setSelectedAnswers({});
      setQuizTimerSeconds(Math.ceil(remaining));
      setQuizError("");
      setActiveModal("takeQuiz");
    } catch (err) { alert(err.response?.data?.message || "Unable to start quiz."); }
  };

  const handleSelectAnswer = (qIndex, optionIndex) => {
    setSelectedAnswers((prev) => ({ ...prev, [qIndex]: optionIndex }));
  };

  const handleSubmitQuizAttempt = async (reason = "normal") => {
    if (!activeQuiz || quizSubmitting.current || performance.now() >= activeQuiz.deadline) return;

    const answersPayload = activeQuiz.questions.map((_, idx) =>
      selectedAnswers[idx] !== undefined ? selectedAnswers[idx] : -1,
    );

    quizSubmitting.current = true;
    setQuizBusy(true);
    setQuizError("");
    try {
      const res = await axios.post(
        `${API_ORIGIN}/api/student/quizzes/${activeQuiz._id}/submit`,
        { userAnswers: answersPayload, reason },
        authConfig,
      );
      alert(res.data.message || "Quiz submitted!");
      setActiveModal(null);
      setActiveQuiz(null);
      fetchStudentDashboard();
      fetchStudentQuizzes();
    } catch (err) {
      setQuizError(err.response?.data?.message || "Failed to submit quiz. Try again while time remains.");
    } finally {
      quizSubmitting.current = false;
      setQuizBusy(false);
    }
  };

  // Countdown Timer Effect
  useEffect(() => {
    if (activeModal !== "takeQuiz" || !activeQuiz) return;
    const tick = () => setQuizTimerSeconds(Math.max(0, Math.ceil((activeQuiz.deadline - performance.now()) / 1000)));
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [activeModal, activeQuiz]);

  useEffect(() => {
    if (activeModal !== "takeQuiz" || quizTimerSeconds === 0) return;
    const warn = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [activeModal, quizTimerSeconds]);

  // Anti-Cheat: Submit on real tab visibility change.
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (
        activeModal === "takeQuiz" &&
        document.visibilityState === "hidden"
      ) {
        alert(
          "🚨 Tab switch detected. Your quiz will be submitted automatically."
        );
        handleSubmitQuizAttempt("tab_switch");
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeModal, activeQuiz, selectedAnswers]);

  const materialsBySubject = useMemo(() => {
    const map = new Map();
    data.materials.forEach((material) => {
      const id = material.subject?._id || material.subject?.subjectCode || "unknown";
      map.set(String(id), material.subject?.subjectName || "Other");
    });
    return Array.from(map.entries());
  }, [data.materials]);

  const filteredMaterials = useMemo(() => {
    if (materialFilter === "ALL") return data.materials;
    return data.materials.filter((material) =>
      String(material.subject?._id || "") === String(materialFilter)
    );
  }, [data.materials, materialFilter]);

  const filteredCalendarEvents = useMemo(() => {
    return calendarEvents.filter((event) =>
      calendarFilter === "ALL" || event.category === calendarFilter
    );
  }, [calendarEvents, calendarFilter]);




  const calendarEventsByDay = useMemo(() => {
    const map = new Map();
    filteredCalendarEvents.forEach((event) => {
      const key = calendarKey(event.date);
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(event);
    });
    return map;
  }, [filteredCalendarEvents]);

  const changeCalendarMonth = (offset) => {
    setCalendarCursor(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() + offset, 1),
    );
    setSelectedCalendarDate(null);
    setSelectedCalendarEvent(null);
  };

  const getCalendarEventClass = (event) => {
    const category = String(event?.category || "").toLowerCase();

    if (category.includes("holiday")) {
      return "bg-red-50 text-red-700 border-red-200";
    }
    if (category.includes("assignment deadline")) {
      return "bg-blue-50 text-blue-800 border-blue-200";
    }
    if (category.includes("assignment open")) {
      return "bg-indigo-50 text-indigo-800 border-indigo-200";
    }
    if (category.includes("quiz open")) {
      return "bg-amber-50 text-amber-800 border-amber-200";
    }
    if (category.includes("quiz close")) {
      return "bg-rose-50 text-rose-800 border-rose-200";
    }
    if (category.includes("exam")) {
      return "bg-emerald-50 text-emerald-800 border-emerald-200";
    }
    return "bg-purple-50 text-purple-800 border-purple-200";
  };

  const handleCalendarDayClick = (dayNumber) => {
    if (!dayNumber) return;

    const key = `${calendarCursor.getFullYear()}-${String(calendarCursor.getMonth() + 1).padStart(2, "0")}-${String(dayNumber).padStart(2, "0")}`;
    setSelectedCalendarDate(key);
    setSelectedCalendarEvent(null);
  };

  const handleCalendarEventClick = (event) => {
    const id = String(event?._id || "");
    const category = String(event?.category || "").toLowerCase();

    // Automatic assignment calendar entries.
    if (id.startsWith("assignment-open-") || id.startsWith("assignment-close-")) {
      setSelectedCalendarDate(null);
      setSelectedCalendarEvent(null);
      setActiveModal("assignments");
      return;
    }

    // Automatic quiz calendar entries.
    if (id.startsWith("quiz-open-") || id.startsWith("quiz-close-")) {
      setSelectedCalendarDate(null);
      setSelectedCalendarEvent(null);
      fetchStudentQuizzes();
      setActiveModal("studentQuizzes");
      return;
    }

    // A linked campus notice can open its notice directly when metadata is present.
    if (event?.noticeId) {
      const notice = campusNotices.find(
        (item) => String(item._id) === String(event.noticeId),
      );
      if (notice) {
        setSelectedCampusNotice(notice);
        setSelectedCalendarDate(null);
        setSelectedCalendarEvent(null);
        setActiveModal("campusNotices");
        return;
      }
    }

    // Manual/admin events stay in the calendar and open a full event-detail view.
    // This is intentional for events such as Holiday, Internal/External Exam,
    // Seminar, Sports Event, Hackathon or Other.
    if (category) {
      setSelectedCalendarEvent(event);
    }
  };

  const selectedDayEvents = selectedCalendarDate
    ? calendarEventsByDay.get(selectedCalendarDate) || []
    : [];

  return (
  <>
    <style>{`
.cc-student-shell {
  background: linear-gradient(135deg, #fff7ed 0%, #f3f7ff 52%, #fff1e7 100%);
}
.cc-student-shell .cc-main-container {
  background: linear-gradient(135deg, #fff8f1 0%, #f4f7ff 55%, #fff1e7 100%);
  min-width: 0;
}
.cc-student-shell .cc-topbar {
  background: rgba(255,255,255,.94);
  backdrop-filter: blur(14px);
  border-bottom: 1px solid rgba(37,99,235,.10);
}
.cc-student-sidebar {
  position: relative;
  border-radius: 0 28px 28px 0;
  background: #fff;
  box-shadow: 8px 0 28px rgba(29,78,216,.18);
  transition: width .32s cubic-bezier(.2,.8,.2,1), flex-basis .32s cubic-bezier(.2,.8,.2,1), border-radius .25s ease;
  overflow: visible !important;
  z-index: 20;
}
.cc-student-sidebar.cc-sidebar-expanded { width: 288px; flex-basis: 288px; }
.cc-student-sidebar.cc-sidebar-collapsed { width: 86px; flex-basis: 86px; }
.cc-student-sidebar .cc-brand-card {
  border-radius: 20px;
  border: 1px solid rgba(255,255,255,.22);
  background: linear-gradient(135deg, rgba(255,255,255,.18), rgba(255,255,255,.07));
  box-shadow: 0 12px 28px rgba(9,30,92,.16);
}
.cc-student-sidebar .cc-brand-copy { min-width: 0; transition: opacity .18s ease, width .25s ease; }
.cc-student-sidebar .cc-brand-card {
  min-height: 98px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 10px 12px !important;
  transition: padding .25s ease, min-height .25s ease, border-radius .25s ease;
}
.cc-student-sidebar .cc-brand-logo-wrap {
  width: 100%;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 50px;
}
.cc-student-sidebar .cc-brand-full-logo { background: #fff; border-radius: 10px; padding: 4px 10px;
  display: block;
  width: min(100%, 245px);
  height: 50px;
  object-fit: contain;
  filter: drop-shadow(0 2px 5px rgba(0,0,0,.12));
  transition: opacity .2s ease, transform .25s ease;
}
.cc-student-sidebar .cc-brand-icon-logo { background: #fff; border-radius: 10px; padding: 5px;
  display: none;
  width: 43px;
  height: 43px;
  object-fit: contain;
  filter: drop-shadow(0 3px 5px rgba(0,0,0,.12));
}
.cc-student-sidebar .cc-brand-workspace {
  margin: 0;
  color: rgba(255,255,255,.88);
  font-size: 11px;
  line-height: 1.2;
  font-weight: 650;
  text-align: center;
  letter-spacing: .01em;
}
.cc-student-sidebar.cc-sidebar-collapsed .cc-brand-card {
  min-height: 76px;
  padding: 8px 5px !important;
  gap: 0;
}
.cc-student-sidebar.cc-sidebar-collapsed .cc-brand-logo-wrap { min-height: 48px; }
.cc-student-sidebar.cc-sidebar-collapsed .cc-brand-full-logo,
.cc-student-sidebar.cc-sidebar-collapsed .cc-brand-workspace { display: none !important; }
.cc-student-sidebar.cc-sidebar-collapsed .cc-brand-icon-logo { display: block; }
.cc-student-sidebar .cc-brand-card > div { justify-content: center; }

.cc-student-sidebar.cc-sidebar-collapsed > div { padding-left: .5rem !important; padding-right: .5rem !important; }
.cc-student-sidebar.cc-sidebar-collapsed .cc-brand-card { padding: .7rem .25rem !important; }
.cc-student-sidebar.cc-sidebar-collapsed .cc-brand-card > div { justify-content: center; }
.cc-student-sidebar.cc-sidebar-collapsed .cc-brand-card .cc-brand-copy,
.cc-student-sidebar.cc-sidebar-collapsed nav > p,
.cc-student-sidebar.cc-sidebar-collapsed nav button > span:not(:first-child) {
  display: none !important;
}
.cc-student-sidebar.cc-sidebar-collapsed nav button {
  justify-content: center;
  padding-left: .5rem !important;
  padding-right: .5rem !important;
}
.cc-student-sidebar.cc-sidebar-collapsed nav button > span:first-child {
  margin: 0;
}
.cc-student-sidebar.cc-sidebar-collapsed button.cc-signout-button > span:not(:first-child) { display: none !important; }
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
.cc-student-sidebar .cc-sidebar-toggle { background: linear-gradient(180deg, #38bdf8 0%, #2563eb 55%, #1d4ed8 100%); }
.cc-student-sidebar nav {
  scrollbar-width: thin;
  scrollbar-color: rgba(255,255,255,.62) rgba(255,255,255,.10);
}
.cc-student-sidebar nav::-webkit-scrollbar { width: 8px; }
.cc-student-sidebar nav::-webkit-scrollbar-track { background: rgba(255,255,255,.10); border-radius: 999px; }
.cc-student-sidebar nav::-webkit-scrollbar-thumb {
  background: linear-gradient(180deg, #bae6fd, #60a5fa, #2563eb);
  border: 2px solid rgba(255,255,255,.15);
  border-radius: 999px;
  transition: background .25s ease, box-shadow .25s ease;
}
.cc-student-sidebar nav::-webkit-scrollbar-thumb:hover { background: linear-gradient(180deg, #ffedd5, #fdba74, #ea580c); box-shadow: 0 0 10px rgba(251,146,60,.45); }
.cc-student-shell .cc-stats-grid > div {
  border: 1px solid rgba(148,163,184,.18);
  border-radius: 19px;
  box-shadow: 0 8px 20px rgba(15,23,42,.055);
  transition: transform .22s ease, box-shadow .22s ease;
}
.cc-student-shell .cc-stats-grid > div:hover { transform: translateY(-3px); box-shadow: 0 14px 28px rgba(15,23,42,.10); }
.cc-student-shell .cc-stats-grid > div:nth-child(1) { background: linear-gradient(135deg,#eff6ff,#ffffff) !important; border-color:#dbeafe; }
.cc-student-shell .cc-stats-grid > div:nth-child(2) { background: linear-gradient(135deg,#fff7ed,#ffffff) !important; border-color:#fed7aa; }
.cc-student-shell .cc-stats-grid > div:nth-child(3) { background: linear-gradient(135deg,#ecfdf5,#ffffff) !important; border-color:#bbf7d0; }
.cc-student-shell .cc-main-container .bg-white.rounded-xl.shadow {
  border: 1px solid rgba(148,163,184,.22);
  box-shadow: 0 7px 20px rgba(15,23,42,.055);
}
.cc-student-shell .cc-main-container table tbody tr { transition: background-color .2s ease; }
.cc-student-shell .cc-main-container table tbody tr:nth-child(odd) { background: #eff6ff !important; }
.cc-student-shell .cc-main-container table tbody tr:nth-child(even) { background: #fff7ed !important; }
.cc-student-shell .cc-main-container table tbody tr:hover { background: #dbeafe !important; }
@media (max-width: 700px) {
  .cc-student-sidebar.cc-sidebar-expanded { width: 248px; flex-basis: 248px; }
  .cc-student-sidebar.cc-sidebar-collapsed { width: 76px; flex-basis: 76px; }
  .cc-student-shell .cc-topbar { padding-left: 1rem !important; padding-right: 1rem !important; }
}

/* Keep only the Profile Settings icon visible when the student sidebar is collapsed. */
.cc-student-sidebar.cc-sidebar-collapsed .cc-profile-settings-button {
  justify-content: center !important;
  gap: 0 !important;
  padding-left: .5rem !important;
  padding-right: .5rem !important;
}
.cc-student-sidebar.cc-sidebar-collapsed .cc-profile-settings-button > span:not(:first-child) {
  display: none !important;
}
.cc-student-sidebar.cc-sidebar-collapsed .cc-profile-settings-button > span:first-child {
  margin: 0 !important;
  flex: 0 0 2rem;
}




@media (max-width: 767px) {
  .cc-student-shell:not(.cc-sidebar-is-collapsed) { flex-direction: column; }
  .cc-student-shell .cc-student-sidebar.cc-sidebar-expanded {
    position: relative; width: 100%; height: 40vh; flex: 0 0 40vh; border-radius: 0;
  }
  .cc-student-sidebar.cc-sidebar-expanded .cc-sidebar-toggle { right: .5rem; top: .5rem; z-index: 1; }
  .cc-student-shell .cc-main-container { min-height: 0; }
  .cc-student-sidebar.cc-sidebar-collapsed { width: 64px; flex-basis: 64px; }
  .cc-student-shell .cc-topbar { position: relative; flex-wrap: wrap; gap: .5rem; padding: .65rem !important; }
  .cc-student-shell .cc-topbar .cc-notification-anchor { position: static; }
  .cc-student-shell .cc-topbar .cc-notification-panel { left: .5rem; right: .5rem; top: 100%; width: auto; max-width: none; }
  .cc-student-shell .cc-topbar > div { min-width: 0; }
  .cc-student-shell .cc-topbar h1 { overflow-wrap: anywhere; }
  .cc-student-shell .cc-topbar button[aria-label="Notifications"] { flex-shrink: 0; }
  .cc-student-shell .cc-main-container > .overflow-y-auto { padding: .75rem; }
  .cc-student-shell .cc-main-container .bg-white.rounded-xl.shadow { min-width: 0; overflow-wrap: anywhere; }
  .cc-student-shell .cc-main-container .bg-white.rounded-xl.shadow > .flex { flex-wrap: wrap; }
}
`}</style>
    <WorkspaceShell role="student" assistantRecordAction={(module, id) => {
      if (module === "Helpdesk") return () => {
        navigate("/student/dashboard?open=helpdesk&ticketId=" + id);
        setActiveModal("servicePortal");
      };
      if (module === "Assignments" && data.pendingAssignments.some((assignment) => String(assignment._id) === id)) {
        return () => { setActiveModal("assignments"); requestAnimationFrame(() => scrollWorkspace("ai-assignment-" + id)); };
      }
      return null;
    }} assistantToken={localStorage.getItem("token")} className={`cc-student-shell flex h-screen font-sans ${isSidebarCollapsed ? "cc-sidebar-is-collapsed" : ""}`}>
      {/* SIDEBAR */}
      <WorkspaceSidebar className={`cc-sidebar cc-student-sidebar shrink-0 text-white shadow-2xl flex h-screen flex-col overflow-visible ${isSidebarCollapsed ? "cc-sidebar-collapsed" : "cc-sidebar-expanded"}`}>
        <button type="button" className="cc-sidebar-toggle" aria-label={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} title={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setIsSidebarCollapsed((value) => !value)}>{isSidebarCollapsed ? "›" : "‹"}</button>
        <div className="flex min-h-0 flex-1 flex-col px-4 pt-5">
          <WorkspaceBrand title="Student Workspace" />

          <WorkspaceNav className="min-h-0 flex-1 overflow-y-auto pr-1" style={{ scrollbarWidth: "thin" }}>
            <p className="px-2 pb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-blue-100/60">Student Menu</p>
            <div className="space-y-1.5 text-sm">
              <button aria-label="Dashboard" title="Dashboard" type="button" onClick={() => setActiveModal(null)} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === null && !showStudentTimetable && !showStudentAttendance && !showStudentResults && !showStudentCounseling ? "bg-white text-blue-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Dashboard" /><span>Dashboard</span>
              </button>
              <button aria-label="My Subjects" title="My Subjects" type="button" onClick={() => { setSelectedSubjectId(""); setActiveModal("courses"); }} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "courses" ? "bg-white text-blue-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="My Subjects" /><span>My Subjects</span>
              </button>
              <button aria-label="Assignments" title="Assignments" type="button" onClick={() => setActiveModal("assignments")} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "assignments" ? "bg-white text-blue-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Assignments" /><span>Assignments</span>
              </button>
              <button aria-label="Quizzes" title="Quizzes" type="button" onClick={() => { fetchStudentQuizzes(); setActiveModal("studentQuizzes"); }} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "studentQuizzes" ? "bg-white text-blue-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Quizzes" /><span>Quizzes</span>
              </button>
              <button aria-label="Academic Calendar" title="Academic Calendar" type="button" onClick={() => { fetchCalendarEvents(); setActiveModal("smartCalendar"); }} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "smartCalendar" ? "bg-white text-blue-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Academic Calendar" /><span>Academic Calendar</span>
              </button>
              <button aria-label="My Timetable" title="My Timetable" type="button" onClick={() => setShowStudentTimetable(true)} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${showStudentTimetable ? "bg-white text-blue-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="My Timetable" /><span>My Timetable</span>
              </button>
              <button aria-label="Attendance Details" title="Attendance Details" type="button" onClick={() => setShowStudentAttendance(true)} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${showStudentAttendance ? "bg-white text-blue-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Attendance Details" /><span>Attendance Details</span>
              </button>
              <button aria-label="My Results" title="My Results" type="button" onClick={() => setShowStudentResults(true)} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${showStudentResults ? "bg-white text-blue-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="My Results" /><span>My Results</span>
              </button>
              <button aria-label="Teacher Counseling" title="Teacher Counseling" type="button" onClick={() => setShowStudentCounseling(true)} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${showStudentCounseling ? "bg-white text-blue-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Teacher Counseling" /><span>Teacher Counseling</span>
              </button>
              <button aria-label="Campus Helpdesk" title="Campus Helpdesk" type="button" onClick={() => { setActiveModal("servicePortal"); }} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "servicePortal" ? "bg-white text-blue-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Campus Helpdesk" /><span>Campus Helpdesk</span>
              </button>
              <button aria-label="Course Tracker" title="Course Tracker" type="button" onClick={async () => { await fetchCourseTrackers(); setActiveModal("courseTracker"); }} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "courseTracker" ? "bg-white text-blue-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Course Tracker" /><span>Course Tracker</span>
              </button>
              <button aria-label="Smart Study Planner" title="Smart Study Planner" type="button" onClick={() => navigate("/student/study-planner")} className="group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold text-white/95 hover:bg-white/10 hover:text-white transition-all duration-200">
                <WorkspaceGlyph label="Smart Study Planner" /><span>Smart Study Planner</span>
              </button>
              <button aria-label="Study Materials" title="Study Materials" type="button" onClick={() => setActiveModal("materials")} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "materials" ? "bg-white text-blue-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Study Materials" /><span>Study Materials</span>
              </button>
              <button aria-label="Campus Notices" title="Campus Notices" type="button" onClick={async () => { await fetchCampusNotices(); setActiveModal("campusNotices"); }} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "campusNotices" ? "bg-white text-blue-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Campus Notices" /><span>Campus Notices</span>
              </button>
            </div>
              <button aria-label="My Fees" title="My Fees" type="button" onClick={() => setActiveModal("studentFees")} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "studentFees" ? "bg-white text-blue-900 shadow-lg" : "text-white/95 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="My Fees" />
                <span>My Fees</span>
              </button>
          <button type="button" aria-label="My Performance" onClick={() => setInsightsOpen(true)} className="signature8-report-nav" aria-current={insightsOpen ? "page" : undefined}><WorkspaceGlyph label="Reports" /><span>My Performance</span></button>
          </WorkspaceNav>
        </div>

        <div className="border-t border-white/10 bg-black/10 px-4 pb-4 pt-4">
  <button aria-label="Profile Settings" title="Profile Settings"
    type="button"
    onClick={() => {
      setIsEditingProfile(false);

      setActiveModal("profile");
    }}
    className={`cc-profile-settings-button mb-2 group flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition-all duration-200 ${
      activeModal === "profile"
        ? "bg-white text-blue-900 shadow-lg"
        : "text-white/95 hover:bg-white/10 hover:text-white"
    }`}
  >
    <WorkspaceGlyph label="Profile Settings" />

    <span className="min-w-0 flex-1 whitespace-nowrap text-[13px]">
      Profile Settings
    </span>
  </button>

  <button aria-label="Sign Out" title="Sign Out"
    type="button"
    onClick={() => {
      clearSession();
      navigate("/login/student");
    }}
    className="cc-signout-button flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/10 py-3 text-sm font-bold text-white shadow-lg transition-all duration-200 hover:bg-red-500/90 hover:shadow-xl"
  >
    <WorkspaceGlyph label="Sign Out" />
    <span>Sign Out</span>
  </button>
</div>
      </WorkspaceSidebar>
      {/* MAIN CONTAINER */}
      <div className="cc-main-container min-w-0 flex-1 flex flex-col overflow-hidden">
        {/* TOPBAR */}
        <WorkspaceBar title="Student Dashboard" className="cc-topbar"
          profile={{ name: data.studentInfo?.name || user?.name || "Student", detail: data.studentInfo?.course ? [data.studentInfo.course, data.studentInfo.semester && "Sem " + data.studentInfo.semester].filter(Boolean).join(" · ") : user?.id_no,
            photo: data.studentInfo?.profilePhoto || user?.profilePhoto,
            open: () => { setIsEditingProfile(false); setActiveModal("profile"); } }}
          records={[...data.mySubjects.map((subject) => ({ id: "subject-" + subject._id, label: subject.subjectName, detail: subject.subjectCode, open: () => { setActiveModal("courses"); requestAnimationFrame(() => scrollWorkspace("search-subject-" + subject._id)); } })),
            ...data.materials.map((material) => ({ id: "material-" + material._id, label: material.title, detail: "Study material", open: () => { setMaterialFilter("ALL"); setActiveModal("materials"); requestAnimationFrame(() => scrollWorkspace("search-record-" + material._id)); } })),
            ...data.pendingAssignments.map((assignment) => ({ id: "assignment-" + assignment._id, label: assignment.title, detail: "Assignment", open: () => setActiveModal("assignments") }))]}>
          <NotificationBell prism previewId="workspace81-student-notices" />
        </WorkspaceBar>

          {/* WORKSPACE CONTENT */}
          <main id="workspace-overview" tabIndex={-1} className="prism-overview p-5 overflow-y-auto space-y-6">
          <WorkspaceHero role="student" title={data.studentInfo.name || user?.name ? "Welcome, " + (data.studentInfo.name || user.name) : "Your learning workspace"}
            description="Stay on top of assignments, attendance and course progress."
            context={data.studentInfo.semester ? data.studentInfo.course + " · Semester " + data.studentInfo.semester : data.studentInfo.course}
            actions={[{ label: "Course Progress", icon: "Course", nav: "Course Tracker" }, { label: "Assignments" }, { label: "View Timetable", icon: "Timetable", nav: "My Timetable" }, { label: "Raise Helpdesk Request", icon: "Helpdesk", run: () => setActiveModal("newServiceRequest") }]} />
            <section className="prism-kpi-grid" aria-label="Learning metrics">
              <WorkspaceMetric accent="cyan" icon="Graduation Cap" label="Subjects This Semester" value={data.coursesCount} detail="Enrolled modules" onClick={() => setActiveModal("courses")} />
              <WorkspaceMetric accent="blue" icon="Assignments" label="Pending Tasks" value={data.pendingCount} detail="Requires PDF submission" onClick={() => setActiveModal("assignments")} />
              <WorkspaceMetric accent="violet" label="Average Attendance" featured tone={data.attendance.total > 0 && data.attendance.overallPct < ATTENDANCE_MIN_PERCENT ? "error" : undefined}
                value={data.attendance.total > 0 ? data.attendance.overallPct + "%" : "—"} onClick={() => setShowStudentAttendance(true)}
                progress={data.attendance.total > 0 ? data.attendance.overallPct : null}
                detail={data.attendance.total > 0
                  ? data.attendance.overallPct < ATTENDANCE_MIN_PERCENT
                    ? "Below required " + ATTENDANCE_MIN_PERCENT + "%"
                    : "Total recorded presence"
                  : "No attendance recorded yet"} />
              <WorkspaceMetric accent="green" label="Published Results" value={publishedResults.data?.results?.length ?? "—"} detail="Graded subject records" onClick={() => setShowStudentResults(true)} />
            </section>
          <WorkspaceInsights role="student" expanded={insightsOpen} onOpen={() => setInsightsOpen(true)} onClose={() => setInsightsOpen(false)} subjects={data.mySubjects} onTimetable={() => setShowStudentTimetable(true)} tasks={data.pendingAssignments} onTasks={() => setActiveModal("assignments")}
            subjectsPreview={<SubjectPreview subjects={data.mySubjects} onOpen={(id) => { setSelectedSubjectId(id || ""); setActiveModal("courses"); }} />} publishedResults={publishedResults} onProgress={() => { fetchCourseTrackers(); setActiveModal("courseTracker"); }}
            onSubmitTask={(task) => { setSubmittingAssignment(task); setActiveModal("turnIn"); }} />

          <div className="prism-bento grid">
            {/* Study Materials Card */}
            <div className="prism-surface bg-white p-5 rounded-xl shadow flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-center mb-4">
                  <h2 className="font-semibold text-gray-800">
                    Course Materials
                  </h2>
                  <span className="text-xs font-bold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-full">
                    {data.materials.length} Files
                  </span>
                </div>
                <div className="space-y-3">
                  {data.materials.length === 0 ? (
                    <p className="text-sm text-gray-400 py-6 text-center">
                      No materials posted yet.
                    </p>
                  ) : (
                    data.materials.slice(0, 3).map((item) => (
                      <div
                        key={item._id}
                        className="flex justify-between items-center p-3 border rounded-lg hover:bg-gray-50 transition"
                      >
                        <div>
                          <p className="text-sm font-medium text-gray-800">
                            {item.title}
                          </p>
                          <p className="text-xs text-gray-500">
                            {item.subject?.subjectName} (
                            {item.subject?.subjectCode})
                          </p>
                        </div>
                        {item.fileUrl && (
                          <CourseworkDownload fileUrl={item.fileUrl} className="text-xs bg-purple-50 text-purple-700 hover:bg-purple-100 font-semibold px-3 py-1.5 rounded-lg border border-purple-200 transition"
                          >
                            📄 Download
                          </CourseworkDownload>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
              <button
                onClick={() => setActiveModal("materials")}
                className="prism-control prism-primary mt-4 w-full bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700 font-medium transition text-sm"
              >
                View All Materials ({data.materials.length})
              </button>
            </div>
          </div>

          <section className="signature8-panel" aria-label="Upcoming quizzes">
            <div className="workspace81-panel-heading"><h3><WorkspaceGlyph label="Quiz"/> Upcoming quizzes</h3>
              <button type="button" className="signature8-inline-action" onClick={() => { fetchStudentQuizzes(); setActiveModal("studentQuizzes"); }}>View all</button></div>
            {studentQuizzes.some((quiz) => quiz.isNotOpen && !quiz.isExpired && !quiz.hasAttempted) ?
              <ul className="signature8-list">{studentQuizzes.filter((quiz) => quiz.isNotOpen && !quiz.isExpired && !quiz.hasAttempted)
                .sort((a, b) => Date.parse(a.openDate) - Date.parse(b.openDate)).slice(0, 3).map((quiz) => <li key={quiz._id}>
                  <span><strong>{quiz.title}</strong><br/><small>{quiz.subject?.subjectName}</small></span>
                  <time dateTime={quiz.openDate}>{new Date(quiz.openDate).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</time>
                </li>)}</ul> : <p className="signature8-empty-note">No upcoming quizzes.</p>}
          </section>
          <div className="prism-student-summary">
          {/* ATTENDANCE SUMMARY */}
          <div className="prism-surface bg-white p-5 rounded-xl shadow">
            <h2 className="font-semibold mb-4 text-gray-800">
              Attendance Overview
            </h2>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="p-4 bg-blue-50 rounded-lg">
                <p className="text-xs font-semibold text-gray-500 uppercase">
                  Overall
                </p>
                <h3 className={`text-xl font-bold mt-1 ${data.attendance.total > 0 && data.attendance.overallPct < ATTENDANCE_MIN_PERCENT ? "text-red-700" : "text-blue-700"}`}>
                  {data.attendance.overallPct}%
                </h3>
              </div>
              <div className="p-4 bg-green-50 rounded-lg">
                <p className="text-xs font-semibold text-gray-500 uppercase">
                  Attended
                </p>
                <h3 className="text-xl font-bold text-green-600 mt-1">
                  {data.attendance.attended}
                </h3>
              </div>
              <div className="p-4 bg-red-50 rounded-lg">
                <p className="text-xs font-semibold text-gray-500 uppercase">
                  Missed
                </p>
                <h3 className="text-xl font-bold text-red-600 mt-1">
                  {data.attendance.missed}
                </h3>
              </div>
              <div className="p-4 bg-yellow-50 rounded-lg">
                <p className="text-xs font-semibold text-gray-500 uppercase">
                  Total Lectures
                </p>
                <h3 className="text-xl font-bold text-yellow-600 mt-1">
                  {data.attendance.total}
                </h3>
              </div>
            </div>
          </div>
          </div>
          </main>
        </div>

      {/* ================= MODALS ================= */}

      {/* 1. TURN IN MODAL */}
      {activeModal === "turnIn" && submittingAssignment && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-lg font-bold text-gray-800">
                Turn In Assignment
              </h3>
              <CloseButton aria-label="Close"
                onClick={() => setActiveModal(null)}
                className="text-gray-400 hover:text-gray-600 text-lg"
              ></CloseButton>
            </div>
            <div className="bg-blue-50 p-3 rounded-lg border border-blue-100 mb-4 text-xs text-blue-900">
              <p className="font-bold">{submittingAssignment.title}</p>
              <p className="text-blue-700">
                {submittingAssignment.subject?.subjectName}
              </p>
            </div>
            <form onSubmit={handleTurnInSubmit} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Upload Solution Document{" "}
                  <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  type="file"
                  onChange={(e) => setTurnInFile(e.target.files[0])}
                  className="prism-field w-full border rounded-lg px-3 py-2 text-xs text-gray-600 file:mr-3 file:py-1 file:px-3 file:rounded file:border-0 file:text-xs file:bg-blue-50 file:text-blue-700 file:font-semibold"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Submission Notes (Optional)
                </label>
                <textarea
                  rows="2"
                  placeholder="e.g. Please find attached my work..."
                  value={turnInNotes}
                  onChange={(e) => setTurnInNotes(e.target.value)}
                  className="prism-field w-full border rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <button
                type="submit"
                disabled={uploadingSubmission}
                className="prism-control prism-primary w-full py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition disabled:opacity-50"
              >
                {uploadingSubmission ? "Uploading..." : "Confirm & Turn In"}
              </button>
            </form>
          </div>
        </WorkspaceDialog>
      )}

      {/* 2. STUDENT QUIZZES LIST MODAL */}
      {activeModal === "studentQuizzes" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-2xl w-full p-6 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-800">
                  Academic Quizzes
                </h3>
                <p className="text-xs text-gray-500">
                  Objective assessments for Semester {data.studentInfo.semester}
                </p>
              </div>
              <CloseButton aria-label="Close"
                onClick={() => setActiveModal(null)}
                className="text-gray-400 hover:text-gray-600 text-lg"
              ></CloseButton>
            </div>

            <div className="overflow-y-auto flex-1 divide-y border rounded-lg p-2">
              {studentQuizzes.length === 0 ? (
                <p className="text-center py-8 text-gray-400 text-sm">
                  No quizzes scheduled for your subjects right now.
                </p>
              ) : (
                studentQuizzes.map((q) => (
                  <div
                    key={q._id}
                    className="py-3 px-3 flex justify-between items-center hover:bg-gray-50"
                  >
                    <div>
                      <p className="font-semibold text-sm text-gray-800">
                        {q.title}
                      </p>
                      <p className="text-xs text-gray-500">
                        {q.subject?.subjectName} • {q.questions?.length} MCQs •
                        ⏱️ {q.timeLimitMinutes} Mins
                      </p>
                      <p className="text-[11px] text-blue-600 font-semibold mt-0.5">
                        Open: {new Date(q.openDate || q.createdAt).toLocaleString()}
                      </p>
                      <p className="text-[11px] text-red-500 font-semibold mt-0.5">
                        Close: {new Date(q.closeDate || q.dueDate).toLocaleString()}
                      </p>
                    </div>

                    {q.hasAttempted ? (
                      <span className="text-xs bg-green-100 text-green-700 px-3 py-1.5 rounded-full font-bold">
                        Score: {q.attemptData?.score} /{" "}
                        {q.attemptData?.totalQuestions} <span className="prism-module-icon"><WorkspaceGlyph label="Success" /></span>
                      </span>
                    ) : q.isExpired ? (
                      <span className="text-xs bg-gray-100 text-gray-500 px-3 py-1.5 rounded-full font-bold">
                        Closed
                      </span>
                    ) : q.isNotOpen ? (
                      <span className="text-xs bg-yellow-100 text-yellow-700 px-3 py-1.5 rounded-full font-bold">
                        Not Open Yet
                      </span>
                    ) : (
                      <button
                        onClick={() => handleStartQuiz(q)}
                        className="prism-control prism-primary text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2 rounded-lg transition"
                      >
                        {q.hasInProgress ? "Resume Quiz ↻" : "Start Quiz ⏱️"}
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {/* 3. ACTIVE QUIZ PLAYER (Anti-Cheat Guard) */}
      {activeModal === "takeQuiz" && activeQuiz && (
        <div className="prism-workspace-dialog prism-quiz-session fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-xl w-full min-w-0 max-h-[calc(100dvh-2rem)] overflow-y-auto p-4 sm:p-6 shadow-2xl flex flex-col border border-red-200">
            <div className="flex justify-between items-center mb-3 pb-3 border-b">
              <div>
                <h3 className="text-base font-bold text-gray-800">
                  {activeQuiz.title}
                </h3>
                <p className="text-[11px] text-red-500 font-semibold mt-0.5">
                  <span className="prism-module-icon"><WorkspaceGlyph label="Warning" /></span> Switching tabs or leaving the screen will automatically
                  submit your quiz!
                </p>
              </div>
              <div className="text-xs bg-red-100 text-red-700 font-extrabold px-3 py-1.5 rounded-full border border-red-300">
                ⏱️ {Math.floor(quizTimerSeconds / 60)}:
                {(quizTimerSeconds % 60).toString().padStart(2, "0")}
              </div>
            </div>

            <div className="text-xs text-gray-500 font-medium mb-3">
              Question {currentQuestionIndex + 1} of{" "}
              {activeQuiz.questions.length}
            </div>
            <p className="text-xs mb-2">{Object.keys(selectedAnswers).length} answered · {activeQuiz.questions.length - Object.keys(selectedAnswers).length} unanswered</p>
            {quizError && <p role="alert" className="text-sm text-red-700">{quizError}</p>}
            {quizTimerSeconds === 0 && <div role="alert" className="text-sm text-red-700">
              Time has expired. Unsubmitted answers cannot be accepted.
              <button type="button" className="ml-2 underline" disabled={quizBusy} onClick={() => {
                setActiveModal("studentQuizzes");
                setActiveQuiz(null);
                fetchStudentQuizzes();
              }}>Return to quizzes</button>
            </div>}

            <QuizAnswerGroup
              key={currentQuestionIndex}
              question={activeQuiz.questions[currentQuestionIndex]}
              selected={selectedAnswers[currentQuestionIndex]}
              onSelect={(index) => handleSelectAnswer(currentQuestionIndex, index)}
            />

            <div className="flex justify-between items-center pt-4 mt-4 border-t">
              <button
                disabled={currentQuestionIndex === 0}
                onClick={() => setCurrentQuestionIndex((prev) => prev - 1)}
                className="prism-control text-xs px-3 py-1.5 border rounded-lg disabled:opacity-30"
              >
                ← Previous
              </button>

              {currentQuestionIndex < activeQuiz.questions.length - 1 ? (
                <button
                  onClick={() => setCurrentQuestionIndex((prev) => prev + 1)}
                  className="prism-control prism-primary text-xs px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold"
                >
                  Next →
                </button>
              ) : (
                <button
                  disabled={quizBusy || quizTimerSeconds === 0}
                  onClick={() => quizConfirmation.current.showModal()}
                  className="prism-control text-xs px-4 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-lg font-bold shadow"
                >
                  Finish & Submit <span className="prism-module-icon"><WorkspaceGlyph label="Quiz" /></span>
                </button>
              )}
            </div>
            <dialog ref={quizConfirmation} aria-labelledby="quiz-submit-title" className="phase5-confirmation rounded-xl p-5 max-w-sm w-[90vw] shadow-xl backdrop:bg-black/50">
              <h4 id="quiz-submit-title" className="font-bold">Submit quiz?</h4>
              <p className="my-3 text-sm">{Object.keys(selectedAnswers).length} answered, {activeQuiz.questions.length - Object.keys(selectedAnswers).length} unanswered. Your submission is final.</p>
              <form method="dialog" className="flex justify-end gap-3">
                <CloseButton type="submit" autoFocus>Cancel</CloseButton>
                <button type="submit" disabled={quizBusy || quizTimerSeconds === 0} className="prism-control bg-green-700 text-white rounded px-3 py-2" onClick={() => handleSubmitQuizAttempt("normal")}>Submit quiz</button>
              </form>
            </dialog>
          </div>
        </div>
      )}

      {/* 4. SMART ACADEMIC CALENDAR MODAL */}
      {activeModal === "smartCalendar" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-2xl max-w-5xl w-full p-4 sm:p-6 shadow-2xl max-h-[94dvh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-800"><span className="prism-module-icon"><WorkspaceGlyph label="Calendar" /></span> Academic Calendar</h3>
                <p className="text-xs text-gray-500 mt-1">
                  Click any date to see that day's schedule. Click an item to open its relevant section.
                </p>
              </div>
              <CloseButton aria-label="Close"
                type="button"
                onClick={() => {
                  setActiveModal(null);
                  setSelectedCalendarDate(null);
                  setSelectedCalendarEvent(null);
                }}
                className="text-gray-400 hover:text-gray-700 text-lg"
              ></CloseButton>
            </div>

            {!selectedCalendarDate && !selectedCalendarEvent ? (
              <AcademicMonth events={filteredCalendarEvents} cursor={calendarCursor} onMonth={changeCalendarMonth}
                onDay={handleCalendarDayClick} onEvent={handleCalendarEventClick}
                controls={<div className="phase6-calendar-filter"><button type="button" className="phase6-today" onClick={() => setCalendarCursor(new Date())}>Today</button>
                  <select aria-label="Event category" value={calendarFilter} onChange={(e) => setCalendarFilter(e.target.value)} className="prism-field">
                    {["ALL","Internal Exam","Assignment Open","Assignment Deadline","Quiz Open","Quiz Close","Holiday","Semester Exam","General Event"].map((category) => <option key={category} value={category}>{category === "ALL" ? "All events" : category}</option>)}
                  </select>
                </div>} />
            ) : selectedCalendarEvent ? (
              <div className="flex-1 overflow-y-auto">
                <button
                  type="button"
                  onClick={() => setSelectedCalendarEvent(null)}
                  className="text-xs text-blue-600 font-semibold hover:underline mb-4"
                >
                  ← Back to selected date
                </button>

                <div className={`rounded-2xl border p-5 ${getCalendarEventClass(selectedCalendarEvent)}`}>
                  <div className="flex flex-wrap items-center gap-2 mb-3">
                    <span className="text-[11px] bg-white/70 px-2.5 py-1 rounded-full font-bold border">
                      {selectedCalendarEvent.category}
                    </span>
                    <span className="text-[11px] bg-white/70 px-2.5 py-1 rounded-full font-semibold border">
                      <span className="prism-module-icon"><WorkspaceGlyph label="Calendar" /></span> {formatShortDate(selectedCalendarEvent.date)}
                    </span>
                  </div>

                  <h4 className="text-xl font-bold text-gray-900">
                    {selectedCalendarEvent.title}
                  </h4>

                  {selectedCalendarEvent.subject?.subjectName && (
                    <p className="text-xs mt-2 font-semibold">
                      Subject: {selectedCalendarEvent.subject.subjectName} ({selectedCalendarEvent.subject.subjectCode})
                    </p>
                  )}

                  <div className="mt-4 bg-white/80 rounded-xl p-4 border">
                    <p className="text-sm text-gray-700">
                      This calendar item was scheduled for this date. Use the relevant section from the Academic Calendar or sidebar for the complete academic details.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto">
                <button
                  type="button"
                  onClick={() => setSelectedCalendarDate(null)}
                  className="text-xs text-blue-600 font-semibold hover:underline mb-4"
                >
                  ← Back to month
                </button>

                <div className="mb-4">
                  <h4 className="text-xl font-bold text-gray-800">
                    {new Date(`${selectedCalendarDate}T00:00:00`).toLocaleDateString(undefined, {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                  </h4>
                  <p className="text-xs text-gray-500 mt-1">
                    {selectedDayEvents.length} {selectedDayEvents.length === 1 ? "item" : "items"} scheduled for this day.
                  </p>
                </div>

                {selectedDayEvents.length === 0 ? (
                  <div className="border border-dashed rounded-xl bg-gray-50 p-10 text-center">
                    <p className="text-sm font-semibold text-gray-700">No events on this date.</p>
                    <p className="text-xs text-gray-400 mt-1">Choose another date from the month.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {selectedDayEvents.map((event) => (
                      <button
                        key={event._id}
                        type="button"
                        onClick={() => handleCalendarEventClick(event)}
                        className={`w-full text-left rounded-xl border p-4 hover:shadow-md transition ${getCalendarEventClass(event)}`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap gap-2 mb-2">
                              <span className="text-[10px] bg-white/70 px-2 py-1 rounded-full font-bold border">
                                {event.category}
                              </span>
                            </div>
                            <p className="text-sm font-bold text-gray-900">{event.title}</p>
                            {event.subject?.subjectName && (
                              <p className="text-[11px] text-gray-600 mt-1">
                                {event.subject.subjectName} ({event.subject.subjectCode})
                              </p>
                            )}
                          </div>
                          <span className="text-[10px] font-bold shrink-0 bg-white/70 px-2 py-1 rounded-lg border">
                            Open →
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </WorkspaceDialog>
      )}

      {/* 5. CAMPUS HELPDESK & COMPLAINT PORTAL */}
      {(activeModal === "servicePortal" || activeModal === "newServiceRequest") && (
        <StudentHelpdeskPanel
          token={token}
          user={user || data.studentInfo}
          startInNew={activeModal === "newServiceRequest"}
          ticketId={activeModal === "servicePortal" ? new URLSearchParams(location.search).get("ticketId") : null}
          onClose={() => setActiveModal(null)}
        />
      )}


 {/* 7. PROFILE SETTINGS MODAL */}
{activeModal === "profile" && (
  <WorkspaceDialog className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <div className="prism-surface w-full max-w-md max-h-[94dvh] overflow-y-auto rounded-2xl bg-white shadow-2xl">

      {/* Header */}
      <div className="flex items-center justify-between border-b px-6 py-4">
        <div>
          <h3 className="text-lg font-bold text-gray-800">
            {isEditingProfile ? "Change password" : "My Profile"}
          </h3>
          <p className="mt-1 text-xs text-gray-500">
            {isEditingProfile
              ? "Confirm your current password to continue."
              : "View your account information"}
          </p>
        </div>

        <CloseButton aria-label="Close"
          type="button"
          onClick={() => {
            setActiveModal(null);
            setIsEditingProfile(false);

          }}
          className="text-xl text-gray-400 transition hover:text-gray-700"
        ></CloseButton>
      </div>

      {!isEditingProfile && <>
      <PasswordUpdated result={passwordResult} />
      {/* Profile Photo / Avatar */}
      <div className="flex flex-col items-center px-6 pt-6">
        <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-4 border-blue-100 bg-gray-100">
         {(data.studentInfo?.profilePhoto || user?.profilePhoto) ? (
  <PrivateUploadImage path={data.studentInfo?.profilePhoto || user?.profilePhoto}
    alt="Profile"
    onError={(e) => {
      e.currentTarget.style.display = "none";
    }}
    className="h-full w-full object-cover"
  />
) : (
  <span className="text-4xl"><span className="prism-module-icon"><WorkspaceGlyph label="Profile" /></span></span>
)}
        </div>


        <p className="mt-3 text-base font-bold text-gray-800">
          {user?.name || "User"}
        </p>

        <span className="mt-1 rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold capitalize text-blue-700">
          {user?.role || "student"}
        </span>
      </div>

      </>}
      {/* VIEW MODE */}
      {!isEditingProfile ? (
        <div className="space-y-4 px-6 py-6">

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Enrollment ID
            </p>
            <p className="mt-1 rounded-lg bg-gray-50 px-3 py-2 text-sm font-medium text-gray-800">
              {data.studentInfo?.id_no || user?.id_no || "—"}
              {(data.studentInfo?.id_no || user?.id_no) && (
                <button type="button" className="ml-2 text-xs text-blue-700 underline focus-visible:ring-2"
                  aria-label="Copy enrollment ID" onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(data.studentInfo?.id_no || user.id_no);
                      setCopyEnrollmentMessage("Copied");
                    } catch {
                      setCopyEnrollmentMessage("Clipboard unavailable. Select the ID to copy it.");
                    }
                  }}>Copy</button>
              )}
              <span role="status" className="ml-2 text-xs">{copyEnrollmentMessage}</span>
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Full Name
            </p>
            <p className="mt-1 rounded-lg bg-gray-50 px-3 py-2 text-sm font-medium text-gray-800">
              {user?.name || "—"}
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Email
            </p>
            <p className="mt-1 break-all rounded-lg bg-gray-50 px-3 py-2 text-sm font-medium text-gray-800">
              {user?.email || "—"}
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Role
            </p>
            <p className="mt-1 rounded-lg bg-gray-50 px-3 py-2 text-sm font-medium capitalize text-gray-800">
              {user?.role || "student"}
            </p>
          </div>

          <button type="button" onClick={() => { setPasswordResult(null); setIsEditingProfile(true); }}
            className="prism-control prism-primary w-full text-white">Change password</button>
        </div>
      ) : (
        <ChangePassword onCancel={() => setIsEditingProfile(false)} onSuccess={(emailFailed) => {
          setPasswordResult({ emailFailed });
          setIsEditingProfile(false);
        }} />
      )}
    </div>
  </WorkspaceDialog>
)}

      {/* 8. ASSIGNMENTS LIST MODAL */}
      {activeModal === "assignments" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-xl w-full p-6 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-800">
                Pending Assignments ({data.pendingAssignments.length})
              </h3>
              <CloseButton aria-label="Close"
                onClick={() => setActiveModal(null)}
                className="text-gray-400 hover:text-gray-600 text-lg"
              ></CloseButton>
            </div>
            <div className="space-y-3 overflow-y-auto flex-1 pr-1">
              {data.pendingAssignments.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-6">
                  All assignments are submitted! 🎉
                </p>
              ) : (
                data.pendingAssignments.map((item) => (
                  <div
                    key={item._id}
                    id={"ai-assignment-" + item._id} tabIndex={-1}
                    className="p-4 border rounded-xl bg-gray-50 flex flex-col gap-2"
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <p className="font-bold text-gray-800 text-sm">
                          {item.title}
                        </p>
                        <p className="text-xs text-gray-500">
                          {item.subject?.subjectName} (
                          {item.subject?.subjectCode})
                        </p>
                        <p className="text-xs text-blue-600 font-semibold mt-0.5">
                          Uploaded: {new Date(item.publishDate || item.createdAt).toLocaleString()}
                        </p>
                        <p className="text-xs text-red-500 font-semibold mt-0.5">
                          Due: {item.dueDate ? new Date(item.dueDate).toLocaleString() : "No deadline"}
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          setSubmittingAssignment(item);
                          setActiveModal("turnIn");
                        }}
                        className="prism-control prism-primary bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition shrink-0"
                      >
                        Turn In PDF
                      </button>
                    </div>
                    {item.description && (
                      <p className="text-xs bg-white p-2 rounded border text-gray-600 whitespace-pre-line">
                        {item.description}
                      </p>
                    )}
                    {item.fileUrl && (
                      <CourseworkDownload fileUrl={item.fileUrl} className="inline-flex text-xs text-blue-600 hover:underline font-semibold"
                      >
                        📄 Download Question File
                      </CourseworkDownload>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {/* 9. MATERIALS LIST MODAL */}
      {activeModal === "materials" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-800"><span className="prism-module-icon"><WorkspaceGlyph label="Courses" /></span> Study Materials</h3>
                <p className="text-xs text-gray-500 mt-1">Filter learning resources by subject.</p>
              </div>
              <CloseButton aria-label="Close" type="button" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
            </div>

            <div className="mb-4">
              <label className="text-xs font-semibold text-gray-600 block mb-1">Subject Filter</label>
              <select value={materialFilter} onChange={(e) => setMaterialFilter(e.target.value)} className="prism-field w-full border rounded-lg px-3 py-2 text-sm bg-white">
                <option value="ALL">All Subjects ({data.materials.length})</option>
                {materialsBySubject.map(([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-2.5 overflow-y-auto flex-1 pr-1">
              {filteredMaterials.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-8">No materials available for this subject.</p>
              ) : (
                filteredMaterials.map((m) => (
                  <div id={"search-record-" + m._id} tabIndex={-1} key={m._id} className="p-3.5 border rounded-xl bg-gray-50 flex justify-between items-center gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-gray-800 text-sm truncate">{m.title}</p>
                      <p className="text-xs text-gray-500">{m.subject?.subjectName} ({m.subject?.subjectCode})</p>
                      {m.description && <p className="text-[10px] text-gray-400 mt-1 line-clamp-2">{m.description}</p>}
                    </div>
                    {m.fileUrl ? (
                      <CourseworkDownload fileUrl={m.fileUrl} className="shrink-0 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition">Download 📄</CourseworkDownload>
                    ) : (
                      <span className="text-[10px] text-gray-400">No file</span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {/* 10. COURSE TRACKER MODAL */}
      {activeModal === "courseTracker" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl max-h-[88vh] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-800"><span className="prism-module-icon"><WorkspaceGlyph label="Courses" /></span> Course Tracker</h3>
                <p className="text-xs text-gray-500 mt-1">Faculty updates completed syllabus topics here. You can view the live syllabus progress.</p>
              </div>
              <CloseButton aria-label="Close" type="button" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-700 text-lg"></CloseButton>
            </div>

            {loadingCourseTracker ? (
              <p className="prism-loading-line text-sm text-gray-400 text-center py-8">Loading tracker...</p>
            ) : courseTrackers.length === 0 ? (
              <div className="text-center py-10 border border-dashed rounded-xl bg-gray-50">
                <p className="font-semibold text-gray-700">No published course tracker yet.</p>
                <p className="text-xs text-gray-500 mt-1">Ask your faculty/admin to publish the course units.</p>
              </div>
            ) : (
              <SyllabusProgress trackers={courseTrackers} />
            )}
          </div>
        </WorkspaceDialog>
      )}

      {/* 11. CAMPUS NOTICES */}
      {activeModal === "campusNotices" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-2xl max-w-4xl w-full p-6 shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-800"><span className="prism-module-icon"><WorkspaceGlyph label="Announcements" /></span> Campus Notices & Events</h3>
                <p className="text-xs text-gray-500 mt-1">Official campus updates, events, circulars, fees, exams and more.</p>
              </div>
              <CloseButton aria-label="Close" type="button" onClick={() => { setActiveModal(null); setSelectedCampusNotice(null); }} className="text-gray-400 hover:text-gray-700 text-lg"></CloseButton>
            </div>

            {selectedCampusNotice ? (
              <div className="overflow-y-auto flex-1">
                <button type="button" onClick={() => setSelectedCampusNotice(null)} className="text-xs text-blue-600 font-semibold hover:underline mb-4">← Back to all notices</button>

                <div className="border rounded-2xl overflow-hidden">
                  <div className="p-5 bg-gray-50 border-b">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <span className="text-[11px] bg-blue-100 text-blue-700 px-2.5 py-1 rounded-full font-bold">{selectedCampusNotice.type}</span>
                      {selectedCampusNotice.eventDate && <span className="text-[11px] bg-green-100 text-green-700 px-2.5 py-1 rounded-full font-bold"><span className="prism-module-icon"><WorkspaceGlyph label="Calendar" /></span> {new Date(selectedCampusNotice.eventDate).toLocaleDateString()}</span>}
                    </div>
                    <h4 className="text-xl font-bold text-gray-800">{selectedCampusNotice.title}</h4>
                  </div>

                  <div className="p-5 space-y-4">
                    {selectedCampusNotice.eventDate && (
                      <div className="grid md:grid-cols-3 gap-3">
                        <div className="bg-blue-50 rounded-xl p-3"><p className="text-[10px] text-gray-500 font-semibold">DATE</p><p className="text-sm font-bold text-gray-800 mt-1">{new Date(selectedCampusNotice.eventDate).toLocaleDateString()}</p></div>
                        {(selectedCampusNotice.startTime || selectedCampusNotice.endTime) && <div className="bg-yellow-50 rounded-xl p-3"><p className="text-[10px] text-gray-500 font-semibold">TIME</p><p className="text-sm font-bold text-gray-800 mt-1">{selectedCampusNotice.startTime || "—"}{selectedCampusNotice.endTime ? ` – ${selectedCampusNotice.endTime}` : ""}</p></div>}
                        {selectedCampusNotice.venue && <div className="bg-purple-50 rounded-xl p-3"><p className="text-[10px] text-gray-500 font-semibold">VENUE</p><p className="text-sm font-bold text-gray-800 mt-1">{selectedCampusNotice.venue}</p></div>}
                      </div>
                    )}

                    <div className="whitespace-pre-wrap text-sm leading-6 text-gray-700 border rounded-xl p-4">{selectedCampusNotice.message}</div>

                    {selectedCampusNotice.attachmentUrl && (
                      <StudentNoticeAttachment
                        key={selectedCampusNotice._id}
                        url={selectedCampusNotice.attachmentUrl}
                        name={selectedCampusNotice.attachmentName}
                        type={selectedCampusNotice.attachmentType}
                      />
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="overflow-y-auto flex-1 space-y-3">
                {loadingCampusNotices ? (
                  <p className="prism-loading-line text-sm text-gray-400 text-center py-10">Loading campus notices...</p>
                ) : campusNotices.length === 0 ? (
                  <div className="border border-dashed rounded-xl p-10 text-center"><p className="text-sm font-semibold text-gray-700">No campus notices yet.</p><p className="text-xs text-gray-400 mt-1">New official updates will appear here.</p></div>
                ) : (
                  campusNotices.map((notice) => (
                    <button type="button" key={notice._id} onClick={() => setSelectedCampusNotice(notice)} className="prism-control w-full text-left border rounded-xl p-4 hover:bg-gray-50 transition">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap gap-2 mb-2">
                            <span className="text-[10px] bg-blue-100 text-blue-700 px-2 py-1 rounded-full font-bold">{notice.type}</span>
                            {notice.eventDate && <span className="text-[10px] bg-green-100 text-green-700 px-2 py-1 rounded-full font-semibold"><span className="prism-module-icon"><WorkspaceGlyph label="Calendar" /></span> {new Date(notice.eventDate).toLocaleDateString()}</span>}
                          </div>
                          <h4 className="text-sm font-bold text-gray-800">{notice.title}</h4>
                          <p className="text-xs text-gray-500 mt-1 line-clamp-2 whitespace-pre-wrap">{notice.message}</p>
                          {notice.venue && <p className="text-[10px] text-purple-700 font-semibold mt-2">📍 {notice.venue}</p>}
                        </div>
                        <span className="text-[11px] text-blue-600 font-semibold shrink-0">View →</span>
                      </div>
                      {notice.attachmentName && <p className="text-[10px] text-gray-500 mt-2"><span className="prism-module-icon"><WorkspaceGlyph label="Attachment" /></span> {notice.attachmentName}</p>}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </WorkspaceDialog>
      )}

      {activeModal === "courses" && <StudentSubjects key={location.key} data={data} quizzes={studentQuizzes} subjectId={selectedSubjectId} setSubjectId={setSelectedSubjectId} initialTab={new URLSearchParams(location.search).get("subjectTab")}
        onClose={() => setActiveModal(null)}
        onSubmit={(task) => { setSubmittingAssignment(task); setActiveModal("turnIn"); }} onQuiz={handleStartQuiz} />}
      {showStudentTimetable && (
        <StudentTimetablePanel
          onClose={() => setShowStudentTimetable(false)}
        />
      )}

      {showStudentAttendance && (
        <StudentAttendancePanel
          onClose={() => setShowStudentAttendance(false)}
        />
      )}

      {showStudentCounseling && (
        <StudentCounselingPanel
          onClose={() => setShowStudentCounseling(false)}
        />
      )}

      {showStudentResults && (
        <StudentResultPanel
          onClose={() => setShowStudentResults(false)}
        />
      )}
      {activeModal === "studentFees" && (
        <WorkspaceDialog className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="prism-surface phase6-fees-dialog w-full max-w-6xl overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl">
            <StudentFeesPanel onClose={() => setActiveModal(null)} />
          </div>
        </WorkspaceDialog>
      )}
    </WorkspaceShell>
  </>
);
}
