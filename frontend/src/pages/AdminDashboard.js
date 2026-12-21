import { clearSession, saveAccount, useAccountSession } from "../utils/session";
import { useWorkspaceRefresh } from "../utils/workspaceSync";
import WorkspaceInsights from "../components/prism/WorkspaceInsights";
import CloseButton from "../components/prism/CloseButton";
import { scrollWorkspace, WorkspaceBar, WorkspaceBrand, WorkspaceDialog, WorkspaceGlyph, WorkspaceHero, WorkspaceMetric, WorkspaceNav, WorkspaceShell, WorkspaceSidebar } from "../components/prism/Workspace";
import { API_ORIGIN } from "../utils/apiOrigin";
import { validateRegistrationPassword, validateNewPassword } from "../utils/passwordPolicy";
import { FacultyPrograms, RegistrationDialog, RegistrationField, RegistrationPassword, RegistrationPhone, RegistrationPhoto, RegistrationSection } from "../components/prism/RegistrationDialog";
import React, { useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";
import NotificationBell from "../components/NotificationBell";
import AdminFeesPanel from "../components/AdminFeesPanel";
import "../components/FeesManagement.css";
import HelpdeskAdminPanel from "../components/HelpdeskAdminPanel";
import AdminTimetablePanel from "../components/AdminTimetablePanel";
import DivisionManagementPanel from "../components/DivisionManagementPanel";
import DepartmentManagementPanel from "../components/DepartmentManagementPanel";
import AdminAttendanceReportPanel from "../components/AdminAttendanceReportPanel";
import AdminResultPanel from "../components/AdminResultPanel";
import { useNavigate, useLocation } from "react-router-dom";
import "../index.css";


export default function AdminDashboard() {
  const [insightsOpen, setInsightsOpen] = useState(false);
  const calculateYearFromSem = (semNumber) => {
    const sem = Number(semNumber);
    const yearIndex = Math.ceil(sem / 2);
    const suffix = ["st", "nd", "rd", "th"][Math.min(yearIndex - 1, 3)] || "th";
    return `${yearIndex}${suffix} Year`;
  };

const getTodayStr = () => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
  const navigate = useNavigate();
  const location = useLocation();
  const { token, user } = useAccountSession();
  const searchDestination = useRef(null);
  const searchRecords = useCallback(async (q, signal) => {
    const { data } = await axios.get(API_ORIGIN + "/api/admin/workspace-search", { params: { q }, signal, headers: { Authorization: "Bearer " + token } });
    return data.map((record) => ({ ...record, detail: record.kind + " · " + record.detail,
      open: () => searchDestination.current(record),
    }));
  }, [token]);

  // Metrics & Global Sorted Lists
  const [stats, setStats] = useState({ students: 0, teachers: 0, courses: 0, subjects: 0 });
  const [catalogState, setCatalogState] = useState({ loading: true, error: "" });
  const [courses, setCourses] = useState([]);
const [departments, setDepartments] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [students, setStudents] = useState([]);
  const studentRequest = useRef(0);

  // Filter States for Students
  const [selectedCourseFilter, setSelectedCourseFilter] = useState("ALL");
  const [selectedSemFilter, setSelectedSemFilter] = useState("ALL");
  const [selectedAdmissionYear, setSelectedAdmissionYear] = useState("ALL");
  const [studentSearch, setStudentSearch] = useState("");
  const [admissionCalendar, setAdmissionCalendar] = useState(null);
  const [admissionCalendarError, setAdmissionCalendarError] = useState("");
  const enrollmentPending = useRef(false);
  const [enrolling, setEnrolling] = useState(false);
  const facultyPending = useRef(false);
  const [registeringTeacher, setRegisteringTeacher] = useState(false);
  const [registrationError, setRegistrationError] = useState("");
  const [enrollmentDivisions, setEnrollmentDivisions] = useState({ items: [], loading: false, error: "" });
  const closeRegistration = () => setActiveModal(null);
  const [copiedEnrollment, setCopiedEnrollment] = useState("");
  const studentQuery = studentSearch.trim().toLowerCase();
  const visibleStudents = students.filter((student) => (selectedAdmissionYear === "ALL" ||
    (selectedAdmissionYear === "UNKNOWN" ? !student.admissionYear : String(student.admissionYear) === selectedAdmissionYear)) &&
    (!studentQuery || [student.name, student.id_no, student.legacyStudentId].some(
      (value) => String(value || "").toLowerCase().includes(studentQuery))));
  const [subjectCourseFilter, setSubjectCourseFilter] = useState("ALL");
  const [subjectSemesterFilter, setSubjectSemesterFilter] = useState("ALL");
  const [subjectSearch, setSubjectSearch] = useState("");
  const [showAllSubjects, setShowAllSubjects] = useState(false);
  const [subjectDivisionsById, setSubjectDivisionsById] = useState({});
  const [subjectDivisionOptions, setSubjectDivisionOptions] = useState([]);

  // Modal selector
  const [activeModal, setActiveModal] = useState(null);
  const [assistantTicket, setAssistantTicket] = useState("");
  const studentViewKey = user.id_no ? `campuscore.admin.students.${user.id_no}` : null;
  const [adminSessionVerified, setAdminSessionVerified] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isEditingAdminProfile, setIsEditingAdminProfile] = useState(false);
  const [profileEmailCode, setProfileEmailCode] = useState("");
  const [profileEmailTarget, setProfileEmailTarget] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const profileSaveInFlight = useRef(false);
  const [showPasswordFields, setShowPasswordFields] = useState(false);

  // Editing Selection Objects
  const [editingTeacher, setEditingTeacher] = useState(null);
  const [editingCourse, setEditingCourse] = useState(null);
  const [editingSubject, setEditingSubject] = useState(null);
  const [editingStudent, setEditingStudent] = useState(null);

  // Form States
  const [courseErrors, setCourseErrors] = useState({});
  const [courseForm, setCourseForm] = useState({ courseName: "", courseCode: "", durationYears: 3, departmentId: "" });
  const [subjectForm, setSubjectForm] = useState({
    subjectName: "",
    subjectCode: "",
    courseId: "",
    semester: 1,
    credits: 4,
  });
  const [subjectSemesterCustom, setSubjectSemesterCustom] = useState(false);
  const [subjectCreditsCustom, setSubjectCreditsCustom] = useState(false);
  const [assignForm, setAssignForm] = useState({ courseName: "", semester: "", subjectId: "", teacherId: "", divisions: [] });
  const assignedCourse = courses.find((item) => item.courseName === assignForm.courseName);
  const allocationDepartment = assignForm.departmentId || assignedCourse?.department?._id || assignedCourse?.department || "";
  const [allocationDivisions, setAllocationDivisions] = useState([]);
  const [studentForm, setStudentForm] = useState({
    name: "",
    surname: "",
    firstName: "",
    secondName: "",
    lastName: "",
    id_no: "",
    email: "",
    phone: "",
    password: "",
    course: "",
    semester: 1,
    year: "1st Year",
    division: "",
  });
  useEffect(() => {
    if (activeModal !== "addStudent" || !studentForm.course) {
      setEnrollmentDivisions({ items: [], loading: false, error: "" });
      return undefined;
    }
    const controller = new AbortController();
    setEnrollmentDivisions({ items: [], loading: true, error: "" });
    axios.get(API_ORIGIN + "/api/divisions", {
      headers: { Authorization: "Bearer " + token }, signal: controller.signal,
      params: { course: studentForm.course, semester: studentForm.semester },
    }).then(({ data }) => {
      setEnrollmentDivisions({ items: data.filter((row) => row.active !== false), loading: false, error: "" });
    }).catch((error) => {
      if (!axios.isCancel(error)) setEnrollmentDivisions({ items: [], loading: false, error: "Divisions could not load. Reselect the program to retry." });
    });
    return () => controller.abort();
  }, [activeModal, studentForm.course, studentForm.semester, token]);
  const admissionYear = studentForm.admissionYear || admissionCalendar?.currentYear || "";
  const [enrollmentPreview, setEnrollmentPreview] = useState("");
const [enrollmentPreviewError, setEnrollmentPreviewError] = useState("");
const [enrollmentPreviewLoading, setEnrollmentPreviewLoading] = useState(false);

const previewCourseId = courses.find(
  c => c.courseName === studentForm.course &&
    String(c.department?._id || c.department) ===
    String(studentForm.departmentId)
)?._id;

useEffect(() => {
  setEnrollmentPreview("");
  setEnrollmentPreviewError("");
  setEnrollmentPreviewLoading(false);

  if (
    activeModal !== "addStudent" ||
    !token ||
    user.role !== "admin" ||
    !previewCourseId ||
    !studentForm.departmentId ||
    !admissionYear
  ) return;

  const controller = new AbortController();

  setEnrollmentPreviewLoading(true);

  axios.get(`${API_ORIGIN}/api/admin/student-next-id`, {
    headers: {
      Authorization: `Bearer ${token}`
    },
    params: {
      courseId: previewCourseId,
      departmentId: studentForm.departmentId,
      admissionYear
    },
    signal: controller.signal
  })
  .then(({ data }) => {
    if (!controller.signal.aborted) {
      setEnrollmentPreview(data.suggestedId || "");
    }
  })
  .catch(error => {
    if (!controller.signal.aborted) {
      setEnrollmentPreviewError(
        error.response?.data?.message ||
        "Unable to load enrollment preview."
      );
    }
  })
  .finally(() => {
    if (!controller.signal.aborted) {
      setEnrollmentPreviewLoading(false);
    }
  });

  return () => controller.abort();

}, [
  activeModal,
  token,
  user.role,
  previewCourseId,
  studentForm.departmentId,
  admissionYear
]);
  useEffect(() => {
    if (activeModal !== "addStudent" || !token || user.role !== "admin") return;
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const { data } = await axios.get(`${API_ORIGIN}/api/admin/student-admission-years`, {
          headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setAdmissionCalendar(data);
          setAdmissionCalendarError("");
        }
      } catch {
        if (!controller.signal.aborted) setAdmissionCalendarError("Admission years could not be refreshed. Close and reopen the form to retry.");
      }
    };
    refresh();
    const timer = setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [activeModal, token, user.role]);
  const [studentErrors, setStudentErrors] = useState({});
  const [studentPhoto, setStudentPhoto] = useState(null);
  const [studentEditPhoto, setStudentEditPhoto] = useState(null);
  const [teacherErrors, setTeacherErrors] = useState({});
  const [teacherForm, setTeacherForm] = useState({ name: "", id_no: "", email: "", phone: "", password: "", department: "", programIds: [] });
  const [teacherPhoto, setTeacherPhoto] = useState(null);
  const [teacherEditPhoto, setTeacherEditPhoto] = useState(null);

  // Course Tracker Manager
  const [courseTrackerSubjects, setCourseTrackerSubjects] = useState([]);
  const [trackerSubjectId, setTrackerSubjectId] = useState("");
  const [trackerUnits, setTrackerUnits] = useState([]);
  const [trackerPublished, setTrackerPublished] = useState(false);
  const [loadingTracker, setLoadingTracker] = useState(false);
  const [savingTracker, setSavingTracker] = useState(false);

  // Admin Service Desk & Calendar States
  const [adminServiceRequests, setAdminServiceRequests] = useState([]);
  const [helpdeskStaff, setHelpdeskStaff] = useState([]);
  const [serviceAssignments, setServiceAssignments] = useState({});
  const [showAddHelpdeskStaff, setShowAddHelpdeskStaff] = useState(false);
  const [helpdeskStaffForm, setHelpdeskStaffForm] = useState({ name: "", email: "", mobile: "", department: "Maintenance Staff" });
  const [addingHelpdeskStaff, setAddingHelpdeskStaff] = useState(false);
  const [assigningHelpdeskRequest, setAssigningHelpdeskRequest] = useState(null);
  const [adminCalendarEvents, setAdminCalendarEvents] = useState([]);
  const [showAdminAttendanceReport, setShowAdminAttendanceReport] = useState(false);
  const [showAdminResults, setShowAdminResults] = useState(false);
  const [calendarForm, setCalendarForm] = useState({
    title: "",
    date: "",
    category: "Event",
    customCategory: "",
    targetCourse: "ALL",
    targetSemester: 0,
  });
  const [announcementForm, setAnnouncementForm] = useState({
    title: "",
    type: "Announcement",
    message: "",
    eventDate: "",
    startTime: "",
    endTime: "",
    venue: "",
    audience: "students",
    targetCourse: "ALL",
    targetSemester: 0,
  });
  const [announcementFile, setAnnouncementFile] = useState(null);
  const [sendingAnnouncement, setSendingAnnouncement] = useState(false);

  // Admin Profile Form
  const [adminProfileForm, setAdminProfileForm] = useState({
    name: user.name || "",
    email: user.email || "",
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  const authConfig = { headers: { Authorization: `Bearer ${token}` } };

  const sortById = (list) => {
    return [...(list || [])].sort((a, b) =>
      (a.id_no || "").localeCompare(b.id_no || "", undefined, {
        numeric: true,
        sensitivity: "base",
      })
    );
  };

  const generateSubjectCode = (courseId, subjectList = subjects) => {
    const course = courses.find((item) => item._id === courseId);
    if (!course) return "";
    const prefix = String(course.courseCode || course.courseName || "SUB")
      .toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) || "SUB";
    const usedNumbers = (subjectList || [])
      .filter((item) => String(item.course?._id || item.course || item.courseId || "") === String(courseId))
      .map((item) => {
        const code = String(item.subjectCode || "").toUpperCase();
        const match = code.match(new RegExp(`^${prefix}(\\d+)$`));
        return match ? Number(match[1]) : 0;
      });
    let next = Math.max(0, ...usedNumbers) + 1;
    let candidate = `${prefix}${String(next).padStart(3, "0")}`;
    const allCodes = new Set((subjectList || []).map((item) => String(item.subjectCode || "").toUpperCase()));
    while (allCodes.has(candidate)) {
      next += 1;
      candidate = `${prefix}${String(next).padStart(3, "0")}`;
    }
    return candidate;
  };

  useEffect(() => {
    if (activeModal !== "addSubject" || !subjectForm.courseId || subjectForm.subjectCode) return;
    setSubjectForm((prev) => ({ ...prev, subjectCode: generateSubjectCode(prev.courseId) }));
  }, [activeModal, subjectForm.courseId, subjectForm.subjectCode, courses, subjects]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadDashboardData = async () => {
    try {
      const [dashRes, metaRes] = await Promise.all([
        axios.get(`${API_ORIGIN}/api/admin/dashboard`, authConfig),
        axios.get(`${API_ORIGIN}/api/admin/academic-meta`, authConfig),
      ]);
      setStats(dashRes.data);

      const sortedCourses = (metaRes.data.courses || []).sort((a, b) =>
        (a.courseCode || "").localeCompare(b.courseCode || "", undefined, { numeric: true })
      );
      setCourses(sortedCourses);
      setCatalogState({ loading: false, error: "" });
      try {
        const departmentRes = await axios.get(`${API_ORIGIN}/api/admin/departments`, authConfig);
        setDepartments(Array.isArray(departmentRes.data) ? departmentRes.data : []);
      } catch (departmentError) {
        console.error("Department Load Error:", departmentError);
        setDepartments([]);
      }

      await fetchTeachers(metaRes.data.teachers || []);

      const sortedSubjects = (metaRes.data.subjects || []).sort((a, b) =>
        (a.subjectCode || "").localeCompare(b.subjectCode || "", undefined, { numeric: true })
      );
      setSubjects(sortedSubjects);

      if (sortedCourses.length > 0) {
        setSubjectForm((prev) => prev.courseId ? prev : ({ ...prev, courseId: sortedCourses[0]._id }));
      }
      return true;
    } catch (err) {
      console.error("Dashboard Load Error:", err);
      setCatalogState({ loading: false, error: "Programs could not load. Refresh the dashboard to retry." });
    }
  };

  useEffect(() => {
    const loadSubjectDivisions = async () => {
      if (subjectCourseFilter === "ALL" || subjectSemesterFilter === "ALL") { setSubjectDivisionOptions([]); return; }
      try {
        const res = await axios.get(`${API_ORIGIN}/api/divisions`, { ...authConfig, params: { course: subjectCourseFilter, semester: subjectSemesterFilter } });
        setSubjectDivisionOptions(res.data || []);
      } catch (e) { setSubjectDivisionOptions([]); }
    };
    loadSubjectDivisions();
  }, [subjectCourseFilter, subjectSemesterFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const loadAllocationDivisions = async () => {
      if (!assignForm.courseName || !assignForm.semester) { setAllocationDivisions([]); return; }
      try {
        const res = await axios.get(`${API_ORIGIN}/api/divisions`, { ...authConfig, params: { course: assignForm.courseName, semester: assignForm.semester } });
        setAllocationDivisions(res.data || []);
      } catch (e) { setAllocationDivisions([]); }
    };
    loadAllocationDivisions();
  }, [assignForm.courseName, assignForm.semester]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredMasterSubjects = subjects.filter(sub => {
    const courseName = sub.course?.courseName || "General";
    const matchesCourse = subjectCourseFilter === "ALL" || courseName === subjectCourseFilter;
    const matchesSemester = subjectSemesterFilter === "ALL" || Number(sub.semester) === Number(subjectSemesterFilter);
    const q = subjectSearch.trim().toLowerCase();
    const matchesSearch = !q || `${sub.subjectName || ""} ${sub.subjectCode || ""} ${courseName} ${sub.teacher?.name || ""}`.toLowerCase().includes(q);
    return matchesCourse && matchesSemester && matchesSearch;
  });
  const visibleMasterSubjects = showAllSubjects ? filteredMasterSubjects : filteredMasterSubjects.slice(0, 5);
  const saveSubjectDivisions = async (sub) => {
    try {
      const divisions = subjectDivisionsById[sub._id] ?? sub.divisions ?? [];
      await axios.put(`${API_ORIGIN}/api/divisions/subjects/${sub._id}/divisions`, { divisions }, authConfig);
      await loadDashboardData();
      alert("Subject division allocation saved.");
    } catch (e) { alert(e.response?.data?.message || "Could not save subject division allocation."); }
  };

  useEffect(() => {
    if (!token || user.role !== "admin") {
      navigate("/login/admin");
      return;
    }
    let mounted = true;
    loadDashboardData().then((verified) => {
      if (!mounted || !verified || localStorage.getItem("token") !== token) return;
      if (!location.search && studentViewKey && sessionStorage.getItem(studentViewKey) === "open") {
        setActiveModal((current) => current || "viewStudents");
      }
      setAdminSessionVerified(true);
    });
    return () => { mounted = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!adminSessionVerified || !studentViewKey) return;
    if (activeModal === "viewStudents") sessionStorage.setItem(studentViewKey, "open");
    else sessionStorage.removeItem(studentViewKey);
  }, [activeModal, adminSessionVerified, studentViewKey]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("open") === "students") { setActiveModal("viewStudents"); return; }
    if (params.get("open") === "teachers") { fetchTeachers(); setActiveModal("viewTeachers"); return; }
    if (params.get("open") === "courses") { setActiveModal("viewCourses"); return; }
    if (params.get("open") === "fees") { setActiveModal("feesManagement"); return; }
    if (params.get("open") !== "helpdesk") return;
    fetchAdminServiceRequests();
    fetchHelpdeskStaff();
    setActiveModal("adminServiceDesk");
  }, [location.search]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchStudents = async (course = selectedCourseFilter, sem = selectedSemFilter) => {
    const request = ++studentRequest.current;
    try {
      const res = await axios.get(
        `${API_ORIGIN}/api/admin/students`,
        { ...authConfig, params: { course, semester: sem } }
      );
      if (request === studentRequest.current) setStudents(sortById(res.data));
    } catch (err) {
      if (request === studentRequest.current) console.error("Fetch Students Error:", err);
    }
  };

  useEffect(() => {
    if (activeModal === "viewStudents") {
      fetchStudents(selectedCourseFilter, selectedSemFilter);
    }
  }, [selectedCourseFilter, selectedSemFilter, activeModal]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activeModal === "adminServiceDesk") {
      fetchAdminServiceRequests();
      fetchHelpdeskStaff();
    }
  }, [activeModal]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activeModal !== "addTeacher") return;
    const controller = new AbortController();
    const loadSuggestedTeacherId = async () => {
      try {
        const res = await axios.get(`${API_ORIGIN}/api/admin/teacher-next-id`, { ...authConfig, signal: controller.signal });
        setTeacherForm((prev) => (prev.id_no ? prev : { ...prev, id_no: res.data.suggestedId || "" }));
      } catch (err) { if (!axios.isCancel(err)) setRegistrationError("Faculty ID suggestion is unavailable. Enter a valid unique ID."); }
    };
    loadSuggestedTeacherId();
    return () => controller.abort();
  }, [activeModal]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchTeachers = async (fallback) => {
    try {
      const res = await axios.get(`${API_ORIGIN}/api/admin/teachers`, authConfig);
      setTeachers(sortById(res.data));
    } catch (err) {
      console.error("Fetch Teachers Error:", err);
      if (fallback) setTeachers(sortById(fallback));
    }
  };

  const fetchAdminServiceRequests = async () => {
    try {
      const res = await axios.get(`${API_ORIGIN}/api/admin/service-requests`, authConfig);
      setAdminServiceRequests(res.data || []);
    } catch (err) {
      console.error("Failed to load helpdesk requests", err);
    }
  };

  const fetchHelpdeskStaff = async () => {
    try {
      const res = await axios.get(`${API_ORIGIN}/api/admin/service-staff`, authConfig);
      setHelpdeskStaff(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error("Failed to load helpdesk staff", err);
      setHelpdeskStaff([]);
    }
  };

  const handleAddHelpdeskStaff = async (e) => {
    e.preventDefault();
    const name = helpdeskStaffForm.name.trim();
    const email = helpdeskStaffForm.email.trim().toLowerCase();
    const mobile = helpdeskStaffForm.mobile.trim();
    const department = helpdeskStaffForm.department.trim();

    if (name.length < 2 || name.length > 100) return alert("Staff name must be between 2 and 100 characters.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return alert("Please enter a valid staff email address.");
    if (mobile && !/^[0-9+()\-\s]{7,20}$/.test(mobile)) return alert("Please enter a valid mobile number.");
    if (department.length < 2 || department.length > 100) return alert("Department / type must be between 2 and 100 characters.");

    try {
      setAddingHelpdeskStaff(true);
      await axios.post(
        `${API_ORIGIN}/api/admin/service-staff`,
        { name, email, mobile, department },
        authConfig
      );
      alert("Helpdesk staff added successfully.");
      setHelpdeskStaffForm({ name: "", email: "", mobile: "", department: "Maintenance Staff" });
      setShowAddHelpdeskStaff(false);
      await fetchHelpdeskStaff();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to add helpdesk staff.");
    } finally {
      setAddingHelpdeskStaff(false);
    }
  };

  const handleAssignHelpdeskRequest = async (requestId) => {
    const staffId = serviceAssignments[requestId] || "";
    if (!staffId) return alert("Please select a staff member first.");
    try {
      setAssigningHelpdeskRequest(requestId);
      const res = await axios.put(
        `${API_ORIGIN}/api/admin/service-requests/${requestId}/assign`,
        { staffId },
        authConfig
      );
      await fetchAdminServiceRequests();
      await fetchHelpdeskStaff();
      alert(res.data?.emailSent
        ? "Request assigned and email sent to the selected staff member. 📧"
        : res.data?.emailFailed
          ? "Request assigned, but the email provider rejected the message. Check your email configuration/API key."
          : "Request assigned. Email was not sent because email service is not configured yet.");
    } catch (err) {
      alert(err.response?.data?.message || "Failed to assign helpdesk request.");
    } finally {
      setAssigningHelpdeskRequest(null);
    }
  };

  const fetchAdminCalendarEvents = async () => {
    try {
      const res = await axios.get(`${API_ORIGIN}/api/admin/calendar-events`, authConfig);
      setAdminCalendarEvents(res.data || []);
    } catch (err) {
      console.error("Failed to load admin calendar:", err);
    }
  };

  const handleUpdateStatus = async (id, newStatus) => {
    try {
      await axios.put(
        `${API_ORIGIN}/api/admin/service-requests/${id}/status`,
        { status: newStatus },
        authConfig
      );
      fetchAdminServiceRequests();
    } catch (err) {
      alert("Failed to update ticket status.");
    }
  };

  const handleCreateCalendarEvent = async (e) => {
    e.preventDefault();

    const title = calendarForm.title.trim();
    const customCategory = calendarForm.customCategory.trim();
    const targetSemester = Number(calendarForm.targetSemester || 0);

    if (title.length < 2 || title.length > 160) {
      return alert("Event title must be between 2 and 160 characters.");
    }

    if (!calendarForm.date) {
      return alert("Please select an event date.");
    }

    if (Number.isNaN(new Date(calendarForm.date).getTime())) {
      return alert("Please provide a valid event date.");
    }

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

    if (!allowedCategories.includes(calendarForm.category)) {
      return alert("Please select a valid calendar category.");
    }

    if (calendarForm.category === "Other" && (customCategory.length < 2 || customCategory.length > 80)) {
      return alert("Custom event type must be between 2 and 80 characters.");
    }

    if (!Number.isInteger(targetSemester) || targetSemester < 0 || targetSemester > 20) {
      return alert("Invalid target semester.");
    }

    try {
      await axios.post(
        `${API_ORIGIN}/api/admin/calendar-event`,
        {
          title,
          date: calendarForm.date,
          category: calendarForm.category,
          customCategory: calendarForm.category === "Other" ? customCategory : "",
          targetCourse: calendarForm.targetCourse || "ALL",
          targetSemester,
        },
        authConfig,
      );

      alert("Calendar event added successfully! 📅");

      setCalendarForm({
        title: "",
        date: "",
        category: "Event",
        customCategory: "",
        targetCourse: "ALL",
        targetSemester: 0,
      });

      fetchAdminCalendarEvents();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to add event");
    }
  };

  const handleSendAnnouncement = async (e) => {
    e.preventDefault();

    const title = announcementForm.title.trim();
    const message = announcementForm.message.trim();
    const venue = announcementForm.venue.trim();

    if (title.length < 2 || title.length > 160) {
      return alert("Title must be between 2 and 160 characters.");
    }

    if (message.length < 2 || message.length > 5000) {
      return alert("Message must be between 2 and 5000 characters.");
    }

    if (venue.length > 200) {
      return alert("Venue cannot exceed 200 characters.");
    }

    if (
      announcementForm.eventDate &&
      Number.isNaN(new Date(`${announcementForm.eventDate}T00:00:00`).getTime())
    ) {
      return alert("Please select a valid event date.");
    }

    // Do not allow a Campus Notice event date earlier than today.
    if (announcementForm.eventDate && announcementForm.eventDate < getTodayStr()) {
      return alert("Past dates are not allowed. Please select today or a future date.");
    }

    if (
      !["students", "teachers", "all"].includes(
        announcementForm.audience
      )
    ) {
      return alert("Please select a valid audience.");
    }

    if (
      !Number.isInteger(Number(announcementForm.targetSemester)) ||
      Number(announcementForm.targetSemester) < 0 ||
      Number(announcementForm.targetSemester) > 20
    ) {
      return alert("Please choose a valid semester.");
    }

    if (announcementFile) {
      const allowedTypes = [
        "application/pdf",
        "image/jpeg",
        "image/png",
        "image/webp",
      ];

      if (!allowedTypes.includes(announcementFile.type)) {
        return alert("Attachment must be PDF, JPG, PNG or WEBP.");
      }

      if (announcementFile.size > 10 * 1024 * 1024) {
        return alert("Attachment must be 10 MB or smaller.");
      }
    }

    const body = new FormData();
    body.append("title", title);
    body.append("type", announcementForm.type);
    body.append("message", message);
    body.append("eventDate", announcementForm.eventDate);
    body.append("startTime", announcementForm.startTime);
    body.append("endTime", announcementForm.endTime);
    body.append("venue", venue);
    body.append("audience", announcementForm.audience);
    body.append("targetCourse", announcementForm.targetCourse || "ALL");
    body.append(
      "targetSemester",
      String(Number(announcementForm.targetSemester) || 0)
    );

    if (announcementFile) {
      body.append("attachment", announcementFile);
    }

    try {
      setSendingAnnouncement(true);

      const res = await axios.post(
        `${API_ORIGIN}/api/campus-notices`,
        body,
        {
          headers: {
            ...authConfig.headers,
            "Content-Type": "multipart/form-data",
          },
        }
      );

      alert(res.data.message || "Campus notice published.");

      setAnnouncementForm({
        title: "",
        type: "Announcement",
        message: "",
        eventDate: "",
        startTime: "",
        endTime: "",
        venue: "",
        audience: "students",
        targetCourse: "ALL",
        targetSemester: 0,
      });

      setAnnouncementFile(null);

      const input = document.getElementById(
        "adminAnnouncementAttachment"
      );

      if (input) {
        input.value = "";
      }

      await fetchAdminCalendarEvents();
      setActiveModal(null);
    } catch (err) {
      alert(
        err.response?.data?.message ||
          "Failed to publish campus notice."
      );
    } finally {
      setSendingAnnouncement(false);
    }
  };

  const handleDeleteCalendarEvent = async (id) => {
    if (!window.confirm("Remove this date from the academic calendar?")) return;
    try {
      await axios.delete(`${API_ORIGIN}/api/admin/calendar-event/${id}`, authConfig);
      fetchAdminCalendarEvents();
    } catch (err) {
      alert("Failed to delete event");
    }
  };

 const handleUpdateAdminProfile = async (e, resend = false) => {
  e.preventDefault();
  if (profileSaveInFlight.current) return;

  const email = adminProfileForm.email.trim().toLowerCase();
  const name = adminProfileForm.name.trim();
  if (name.length < 2 || name.length > 100) {
    alert("Full name must be 2 to 100 characters.");
    return;
  }

  if (!email) {
    alert("Email address is required.");
    return;
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailRegex.test(email)) {
    alert("Please enter a valid email address.");
    return;
  }

  if (adminProfileForm.newPassword) {
    if (!adminProfileForm.currentPassword.trim()) {
      alert("Current password is required to change your password.");
      return;
    }

    const passwordError = validateNewPassword(adminProfileForm.newPassword);
    if (passwordError) {
      alert(passwordError);
      return;
    }

    if (
      adminProfileForm.newPassword ===
      adminProfileForm.currentPassword
    ) {
      alert("New password must be different from your current password.");
      return;
    }

    if (
      adminProfileForm.newPassword !==
      adminProfileForm.confirmPassword
    ) {
      alert("New password and confirm password do not match.");
      return;
    }
  }

  profileSaveInFlight.current = true;
  setProfileSaving(true);
  let emailUpdated = false;
  try {
    if (email !== user.email?.trim().toLowerCase()) {
      if (resend || profileEmailTarget !== email) {
        await axios.post(`${API_ORIGIN}/api/auth/email/request-otp`, { email }, authConfig);
        setProfileEmailTarget(email);
        setProfileEmailCode("");
        return;
      }
      const { data } = await axios.post(`${API_ORIGIN}/api/auth/email/verify-otp`, { email, otp: profileEmailCode }, authConfig);
      const verifiedUser = { ...user, email: data.user.email };
      if (!saveAccount(token, verifiedUser, token)) return;
      setProfileEmailTarget("");
      setProfileEmailCode("");
      emailUpdated = true;
      if (name === user.name && !adminProfileForm.newPassword) {
        alert(data.message);
        setIsEditingAdminProfile(false);
        setActiveModal(null);
        return;
      }
    }
    const res = await axios.put(
      `${API_ORIGIN}/api/auth/update-profile`,
      {
        name,
        email,
        currentPassword: adminProfileForm.currentPassword,
        newPassword: adminProfileForm.newPassword,
        confirmPassword: adminProfileForm.confirmPassword,
      },
      authConfig
    );

    alert(res.data.message || "Profile updated successfully!");

    const updated = {
      ...user,
      name: res.data.user.name,
      email: res.data.user.email,
    };

    if (!saveAccount(res.data.token || token, updated, token)) return;

    setAdminProfileForm((prev) => ({
      ...prev,
      name: res.data.user.name,
      email: res.data.user.email,
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    }));

    setIsEditingAdminProfile(false);
    setActiveModal(null);
  } catch (err) {
    alert((emailUpdated ? "Email saved. " : "") + (err.response?.data?.message || "Failed to update profile."));
  } finally {
    profileSaveInFlight.current = false;
    setProfileSaving(false);
  }
};

  const showCourseError = (field, message) => {
    setCourseErrors({ [field]: message });
    if (field !== "form") document.getElementById("add-course-" + field)?.focus();
  };

  const courseField = (field) => ({
    id: "add-course-" + field,
    required: true,
    "aria-invalid": courseErrors[field] ? true : undefined,
    "aria-describedby": courseErrors[field] ? "add-course-error-" + (courseErrors[field] === courseErrors.form ? "form" : field) : undefined,
  });

  const courseError = (field) => courseErrors[field] && (field === "form" || courseErrors[field] !== courseErrors.form) && (
    <p role="alert" id={"add-course-error-" + field} className="mt-1 text-xs text-red-700">
      {courseErrors[field]}
    </p>
  );

  const handleAddCourse = async (e) => {
    e.preventDefault();
    const courseName = courseForm.courseName.trim();
    const courseCode = courseForm.courseCode.trim().toUpperCase();

    if (courseName.length < 3 || courseName.length > 100) return showCourseError("name", "Course name must be 3–100 characters.");
    if (!/^[A-Za-z]/.test(courseName)) return showCourseError("name", "Course name must start with a letter.");
    if (!/^[A-Z0-9]{2,20}$/.test(courseCode)) return showCourseError("code", "Course code must be 2–20 letters or digits.");
    if (!courseForm.departmentId) return showCourseError("department", "Please select a department.");

    setCourseErrors({});
    try {
      await axios.post(`${API_ORIGIN}/api/admin/course`,
        { ...courseForm, courseName, courseCode, departmentId: courseForm.departmentId }, authConfig);
      alert("Course created successfully! 🏛️");
      setCourseForm({ courseName: "", courseCode: "", durationYears: 3, departmentId: "" });
      setActiveModal(null);
      loadDashboardData();
    } catch (err) {
      const message = err.response?.data?.message || "Error adding course";
      if (err.response?.status === 409) {
        setCourseErrors({ form: message, name: message, code: message });
      } else {
        showCourseError("form", message);
      }
    }
  };

  const handleEditCourse = async (e) => {
    e.preventDefault();
    if (!editingCourse) return alert("Please select a course to edit.");
    const courseName = editingCourse.courseName.trim();
    const courseCode = editingCourse.courseCode.trim().toUpperCase();
    if (courseName.length < 3 || courseName.length > 100) return alert("Course name must be 3–100 characters.");
    if (!/^[A-Z0-9]{2,20}$/.test(courseCode)) return alert("Course code must be 2–20 letters or digits.");
    if (!editingCourse.departmentId) return alert("Please select a department.");
    if (!Number.isInteger(Number(editingCourse.durationYears)) || Number(editingCourse.durationYears) < 1 || Number(editingCourse.durationYears) > 5) {
      return alert("Course duration must be between 1 and 5 years.");
    }
    try {
      await axios.put(`${API_ORIGIN}/api/admin/course/${editingCourse._id}`,
        { ...editingCourse, courseName, courseCode, durationYears: Number(editingCourse.durationYears) }, authConfig);
      alert("Course updated successfully!");
      setActiveModal("viewCourses");
      loadDashboardData();
    } catch (err) {
      alert(err.response?.data?.message || "Error updating course");
    }
  };

  const handleAddSubject = async (e) => {
    e.preventDefault();
    const subjectName = subjectForm.subjectName.trim();
    const subjectCode = subjectForm.subjectCode.trim().toUpperCase();

    if (subjectName.length < 2 || subjectName.length > 100) return alert("Subject name must be 2–100 characters.");
    if (!/^[A-Z0-9-]{2,20}$/.test(subjectCode)) return alert("Subject code must be 2–20 characters and use only letters, numbers, or hyphens.");
    if (!subjectForm.courseId) return alert("Please choose a course.");
    if (!Number.isInteger(Number(subjectForm.semester)) || Number(subjectForm.semester) < 1 || Number(subjectForm.semester) > 20) return alert("Semester must be between 1 and 20.");
    if (!Number.isInteger(Number(subjectForm.credits)) || Number(subjectForm.credits) < 1 || Number(subjectForm.credits) > 20) return alert("Credits must be between 1 and 20.");

    try {
      await axios.post(`${API_ORIGIN}/api/admin/subject`,
        { ...subjectForm, subjectName, subjectCode }, authConfig);
      alert("Subject added successfully! 📚");
      setSubjectForm({
        subjectName: "",
        subjectCode: "",
        courseId: courses[0]?._id || "",
        semester: 1,
        credits: 4,
      });
      setSubjectSemesterCustom(false);
      setSubjectCreditsCustom(false);
      setActiveModal(null);
      loadDashboardData();
    } catch (err) {
      alert(err.response?.data?.message || "Error adding subject");
    }
  };

  const handleEditSubject = async (e) => {
    e.preventDefault();
    const subjectName = editingSubject.subjectName.trim();
    const subjectCode = String(editingSubject.subjectCode || "").trim().toUpperCase();
    const semester = Number(editingSubject.semester);
    const credits = Number(editingSubject.credits);
    const selectedCourse = courses.find((course) => String(course._id) === String(editingSubject.courseId));
    const maxSemester = Number(selectedCourse?.durationYears || 3) * 2;
    if (subjectName.length < 2 || subjectName.length > 100) return alert("Subject name must be 2–100 characters.");
    if (!/^[A-Z0-9-]{2,20}$/.test(subjectCode)) return alert("Subject code must be 2–20 characters and use only letters, numbers, or hyphens.");
    if (!editingSubject.courseId || !selectedCourse) return alert("Please choose a course.");
    if (!Number.isInteger(semester) || semester < 1 || semester > maxSemester) return alert(`Semester must be between 1 and ${maxSemester} for the selected course.`);
    if (!Number.isInteger(credits) || credits < 1 || credits > 20) return alert("Credits must be between 1 and 20.");
    try {
      await axios.put(`${API_ORIGIN}/api/admin/subject/${editingSubject._id}`,
        { ...editingSubject, subjectName, subjectCode, semester, credits }, authConfig);
      alert("Subject updated successfully!");
      setActiveModal(null);
      loadDashboardData();
    } catch (err) {
      alert(err.response?.data?.message || "Error updating subject");
    }
  };

  const handleAssignTeacher = async (e) => {
    e.preventDefault();
    try {
      const course = courses.find((item) => item.courseName === assignForm.courseName);
      await axios.put(API_ORIGIN + "/api/admin/assign-subject", {
        subjectId: assignForm.subjectId, teacherId: assignForm.teacherId, divisions: assignForm.divisions,
        courseId: course?._id, departmentId: course?.department?._id || course?.department || "",
        semester: Number(assignForm.semester),
      }, authConfig);
      alert("Teacher and division allocation saved successfully.");
      setAssignForm({ courseName: "", semester: "", subjectId: "", teacherId: "", divisions: [] });
      setAllocationDivisions([]);
      setActiveModal(null);
      loadDashboardData();
    } catch (err) {
      alert(err.response?.data?.message || "Could not save allocation. Please check course, semester, subject and divisions.");
    }
  };

  const handleDeleteSubject = async (sub) => {
    const confirmed = window.confirm(`Delete subject "${sub.subjectName}" (${sub.subjectCode})? This action cannot be undone.`);
    if (!confirmed) return;
    try {
      await axios.delete(`${API_ORIGIN}/api/admin/subject/${sub._id}`, authConfig);
      setSubjectDivisionsById(prev => { const next = { ...prev }; delete next[sub._id]; return next; });
      await loadDashboardData();
      alert("Subject deleted successfully.");
    } catch (err) {
      alert(err.response?.data?.message || "Could not delete subject.");
    }
  };

  useEffect(() => {
    if (activeModal === "addStudent" || activeModal === "addTeacher") return;
    setRegistrationError("");
    setTeacherErrors({});
    setStudentErrors({});
    setTeacherForm({ name: "", id_no: "", email: "", phone: "", password: "", department: "", programIds: [] });
    setStudentForm({ name: "", surname: "", firstName: "", secondName: "", lastName: "", id_no: "", email: "", phone: "", password: "", course: "", semester: 1, year: "1st Year", division: "" });
    setTeacherPhoto(null);
    setStudentPhoto(null);
  }, [activeModal]);

  const handleAddTeacher = async (e) => {
    e.preventDefault();
    if (facultyPending.current) return;
    setRegistrationError("");
    const { password, department, programIds } = teacherForm;
    const name = teacherForm.name.trim();
    const idNo = teacherForm.id_no.trim();
    const email = teacherForm.email.trim().toLowerCase();
    const phone = teacherForm.phone.trim();
    const errors = { photo: teacherErrors.photo };
    if (name.length < 2 || name.length > 100 || !/[A-Za-z]/.test(name)) errors.name = "Enter a faculty name of 2 to 100 characters that contains letters.";
    if (!/^[A-Za-z0-9_-]{3,30}$/.test(idNo)) errors.id_no = "Use 3 to 30 letters, numbers, hyphens or underscores.";
    if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter a valid faculty email address.";
    if (phone && !/^[0-9]{10}$/.test(phone)) errors.phone = "Enter a 10-digit phone number.";
    const passwordError = validateRegistrationPassword(password);
    if (passwordError) errors.password = passwordError;
    if (!departments.some((item) => item._id === department && item.status !== false)) errors.department = "Select an active department.";
    if (!programIds.length || !programIds.every((id) => courses.some((course) =>
      course._id === id && String(course.department?._id || course.department) === department))) {
      errors.programIds = "Select at least one eligible program in this department.";
    }
    setTeacherErrors(errors);
    if (Object.values(errors).some(Boolean)) return;

    const body = new FormData();
    for (const [key, value] of Object.entries({ name, id_no: idNo, email, phone, password, departmentId: department })) body.append(key, value);
    programIds.forEach((id) => body.append("facultyProgramIds", id));
    if (teacherPhoto) body.append("profilePhoto", teacherPhoto);

    facultyPending.current = true;
    setRegisteringTeacher(true);
    try {
      await axios.post(`${API_ORIGIN}/api/admin/teacher`, body, {
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "multipart/form-data" },
      });
      alert("Faculty registered! 👨‍🏫");
      setTeacherForm({ name: "", id_no: "", email: "", phone: "", password: "", department: "", programIds: [] });
      setTeacherPhoto(null);
      const file = document.getElementById("teacherProfilePhotoInput");
      if (file) file.value = "";
      setActiveModal(null);
      loadDashboardData();
      fetchTeachers();
    } catch (err) {
      const { field, message } = err.response?.data || {};
      if (field && message) setTeacherErrors({ [field]: message });
      else setRegistrationError(message || "Faculty registration failed. Try again.");
    } finally {
      facultyPending.current = false;
      setRegisteringTeacher(false);
    }
  };

  const handleEditTeacher = async (e) => {
    e.preventDefault();
    const name = editingTeacher.name.trim();
    const idNo = editingTeacher.id_no.trim();
    if (name.length < 2 || name.length > 100) return alert("Faculty name must be 2–100 characters.");
    if (!/^[A-Za-z0-9_-]{3,30}$/.test(idNo)) return alert("Faculty ID must be 3–30 characters and use only letters, numbers, hyphens, or underscores.");
    if (!(editingTeacher.departmentId || editingTeacher.department || "").trim()) return alert("Please select a department.");
    const email = String(editingTeacher.email || "").trim().toLowerCase();
    const phone = String(editingTeacher.phone || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return alert("Please enter a valid teacher email address.");
    if (phone && (phone.length > 30 || !/^[0-9+().\s-]+$/.test(phone) || !/\d/.test(phone))) return alert("Please enter a valid phone number.");
    const departmentId = editingTeacher.departmentId || editingTeacher.department;
    const departmentName = departments.find((department) => department._id === departmentId)?.departmentName || "";
    const body = new FormData();
    body.append("name", name);
    body.append("id_no", idNo);
    body.append("email", email);
    body.append("phone", phone);
    body.append("departmentId", departmentId);
    body.append("departmentName", departmentName);
    if (editingTeacher.programChanged && !editingTeacher.programIds.length) return alert("Select at least one eligible degree program.");
    if (editingTeacher.programChanged) editingTeacher.programIds.forEach((id) => body.append("facultyProgramIds", id));
    if (teacherEditPhoto) body.append("profilePhoto", teacherEditPhoto);
    try {
      await axios.put(`${API_ORIGIN}/api/admin/teacher/${editingTeacher._id}`, body, {
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "multipart/form-data" },
      });
      alert("Faculty profile updated!");
      setTeacherEditPhoto(null);
      setActiveModal("viewTeachers");
      loadDashboardData();
      fetchTeachers();
    } catch (err) {
      alert(err.response?.data?.message || "Error updating teacher");
    }
  };

  const handleAddStudent = async (e) => {
    e.preventDefault();
    if (enrollmentPending.current || !admissionYear || admissionCalendarError) return;
    setRegistrationError("");
    const surname = String(studentForm.surname || "").trim().toUpperCase();
    const firstName = String(studentForm.firstName || "").trim().toUpperCase();
    const secondName = String(studentForm.secondName || "").trim().toUpperCase();
    const name = [surname, firstName, secondName].filter(Boolean).join(" ");
    const { password, departmentId, course, semester, division } = studentForm;
    const email = String(studentForm.email || "").trim().toLowerCase();
    const phone = studentForm.phone;
    const selectedCourse = courses.find((item) => item.courseName === course && String(item.department?._id || item.department) === departmentId);
    const errors = { photo: studentErrors.photo };
    if (!surname || !/\p{L}/u.test(surname) || surname.length > 50) errors.surname = "Enter a surname with letters, up to 50 characters.";
    if (!firstName || !/\p{L}/u.test(firstName) || firstName.length > 50) errors.firstName = "Enter a first name with letters, up to 50 characters.";
    if (secondName && (!/\p{L}/u.test(secondName) || secondName.length > 50)) errors.secondName = "Enter a second name with letters, up to 50 characters.";
    if (!errors.surname && !errors.firstName && !errors.secondName && name.length > 100) errors.firstName = "The full name must be 100 characters or fewer.";
    if (!departments.some((item) => item._id === departmentId && item.status !== false)) errors.department = "Select an active department.";
    if (!selectedCourse) errors.course = "Select a degree program in this department.";
    if (!Number.isInteger(Number(admissionYear)) || Number(admissionYear) < admissionCalendar.firstYear || Number(admissionYear) > admissionCalendar.currentYear) errors.admissionYear = "Select a valid admission year.";
    if (selectedCourse && (!Number.isInteger(semester) || semester < 1 || semester > (selectedCourse.durationYears || 3) * 2)) errors.semester = "Select a valid semester for this program.";
    if (division && !enrollmentDivisions.items.some((item) => item.name === division)) errors.division = "Select an active division for this program and semester.";
    if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter a valid student email address.";
    if (phone && !/^[0-9]{10}$/.test(phone)) errors.phone = "Enter a 10-digit phone number.";
    errors.password = validateRegistrationPassword(password);
    setStudentErrors(errors);
    if (Object.values(errors).some(Boolean)) return;

    const body = new FormData();
    body.append("name", name);
    body.append("surname", surname);
    body.append("firstName", firstName);
    body.append("secondName", secondName);
    body.append("departmentId", studentForm.departmentId);
    if (studentForm.admissionYear) body.append("admissionYear", studentForm.admissionYear);
    body.append("email", email);
    body.append("phone", phone);
    body.append("password", password);
    body.append("courseId", selectedCourse._id);
    body.append("semester", String(studentForm.semester));
    body.append("year", studentForm.year || "1st Year");
    if (studentForm.division) body.append("division", studentForm.division);
    if (studentPhoto) body.append("profilePhoto", studentPhoto);

    enrollmentPending.current = true;
    setEnrolling(true);
    try {
      const response = await axios.post(`${API_ORIGIN}/api/admin/student`, body, {
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "multipart/form-data" },
      });
      alert("Student enrolled. Enrollment number: " + response.data.student.id_no);
      setStudentForm({
        name: "",
        surname: "",
        firstName: "",
        secondName: "",
        lastName: "",
        id_no: "",
        email: "",
        phone: "",
        password: "",
        course: "",
        semester: 1,
        year: "1st Year",
      });
      setStudentPhoto(null);
      const file = document.getElementById("studentProfilePhotoInput");
      if (file) file.value = "";
      setActiveModal(null);
      loadDashboardData();
    } catch (err) {
      const { field, message } = err.response?.data || {};
      if (field && message) setStudentErrors({ [field]: message });
      else setRegistrationError(message || "Could not enroll the student. Try again.");
    } finally {
      enrollmentPending.current = false;
      setEnrolling(false);
    }
  };

  const handleEditStudent = async (e) => {
    e.preventDefault();
    const surname = String(editingStudent.surname || "").trim().toUpperCase();
    const firstName = String(editingStudent.firstName || "").trim().toUpperCase();
    const secondName = String(editingStudent.secondName || "").trim().toUpperCase();
    const fullName = [surname, firstName, secondName].filter(Boolean).join(" ");
    if (!surname || !firstName || fullName.length < 2 || fullName.length > 100) return alert("Surname and first name are required; full name must be 2–100 characters.");
    if (!editingStudent.course) return alert("Please select a course.");
    if (!Number.isInteger(Number(editingStudent.semester)) || Number(editingStudent.semester) < 1) return alert("Please choose a valid semester.");
    const email = String(editingStudent.email || "").trim().toLowerCase();
    const phone = String(editingStudent.phone || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return alert("Please enter a valid student email address.");
    if (phone && (phone.length > 30 || !/^[0-9+().\s-]+$/.test(phone) || !/\d/.test(phone))) return alert("Please enter a valid phone number.");
    const body = new FormData();
    body.append("surname", surname);
    body.append("firstName", firstName);
    body.append("secondName", secondName);
    body.append("name", fullName);
    body.append("email", email);
    body.append("phone", phone);
    body.append("course", editingStudent.course);
    body.append("semester", String(Number(editingStudent.semester)));
    if (studentEditPhoto) body.append("profilePhoto", studentEditPhoto);
    try {
      await axios.put(`${API_ORIGIN}/api/admin/student/${editingStudent._id}`, body, {
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "multipart/form-data" },
      });
      alert("Student record updated successfully!");
      setStudentEditPhoto(null);
      setActiveModal("viewStudents");
      fetchStudents();
      loadDashboardData();
    } catch (err) {
      alert(err.response?.data?.message || "Error updating student");
    }
  };

  const handleToggleStatus = async (id, targetRole) => {
    try {
      await axios.put(`${API_ORIGIN}/api/admin/toggle/${id}`, {}, authConfig);
      if (targetRole === "teacher") {
        await fetchTeachers();
      } else {
        await fetchStudents(selectedCourseFilter, selectedSemFilter);
      }
      loadDashboardData();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to toggle status");
    }
  };


  const openCourseTrackerManager = async () => {
    setActiveModal("courseTrackerManager");
    setCourseTrackerSubjects(subjects || []);
    const firstSubjectId = trackerSubjectId || subjects?.[0]?._id || "";
    setTrackerSubjectId(firstSubjectId);
    if (firstSubjectId) await loadCourseTracker(firstSubjectId);
  };

  const loadCourseTracker = async (subjectId) => {
    if (!subjectId) return;
    try {
      setLoadingTracker(true);
      const res = await axios.get(`${API_ORIGIN}/api/admin/course-trackers/${subjectId}`, authConfig);
      const tracker = res.data;
      setTrackerUnits(
        (tracker?.units || []).map((unit) => ({
          title: unit.title || "",
          subUnits: (unit.subUnits || []).map((sub) => ({ title: sub.title || "" })),
        }))
      );
      setTrackerPublished(Boolean(tracker?.published));
    } catch (err) {
      alert(err.response?.data?.message || "Failed to load course tracker.");
    } finally {
      setLoadingTracker(false);
    }
  };

  const addTrackerUnit = () => {
    if (trackerUnits.length >= 50) return alert("Maximum 50 units are allowed.");
    setTrackerUnits((prev) => [...prev, { title: "", subUnits: [{ title: "" }] }]);
  };

  const removeTrackerUnit = (unitIndex) => {
    setTrackerUnits((prev) => prev.filter((_, index) => index !== unitIndex));
  };

  const updateTrackerUnitTitle = (unitIndex, value) => {
    setTrackerUnits((prev) => prev.map((unit, index) => index === unitIndex ? { ...unit, title: value } : unit));
  };

  const addTrackerSubUnit = (unitIndex) => {
    setTrackerUnits((prev) => prev.map((unit, index) => index === unitIndex
      ? { ...unit, subUnits: [...unit.subUnits, { title: "" }] }
      : unit));
  };

  const removeTrackerSubUnit = (unitIndex, subIndex) => {
    setTrackerUnits((prev) => prev.map((unit, index) => index === unitIndex
      ? { ...unit, subUnits: unit.subUnits.filter((_, i) => i !== subIndex) }
      : unit));
  };

  const updateTrackerSubUnitTitle = (unitIndex, subIndex, value) => {
    setTrackerUnits((prev) => prev.map((unit, index) => index === unitIndex
      ? { ...unit, subUnits: unit.subUnits.map((sub, i) => i === subIndex ? { ...sub, title: value } : sub) }
      : unit));
  };

  const saveCourseTracker = async () => {
    if (!trackerSubjectId) return alert("Please select a subject.");
    if (trackerUnits.length === 0) return alert("Add at least one unit.");

    for (let i = 0; i < trackerUnits.length; i++) {
      const unitTitle = trackerUnits[i].title.trim();
      if (unitTitle.length < 2 || unitTitle.length > 150) return alert(`Unit ${i + 1} title must be 2-150 characters.`);
      for (let j = 0; j < trackerUnits[i].subUnits.length; j++) {
        const subTitle = trackerUnits[i].subUnits[j].title.trim();
        if (subTitle.length < 2 || subTitle.length > 150) return alert(`Subunit ${i + 1}.${j + 1} title must be 2-150 characters.`);
      }
    }

    try {
      setSavingTracker(true);
      const res = await axios.put(
        `${API_ORIGIN}/api/admin/course-trackers/${trackerSubjectId}`,
        {
          units: trackerUnits.map((unit) => ({ title: unit.title.trim(), subUnits: unit.subUnits.map((sub) => ({ title: sub.title.trim() })) })),
          published: trackerPublished,
        },
        authConfig
      );
      alert(res.data.message || "Course tracker saved.");
    } catch (err) {
      alert(err.response?.data?.message || "Failed to save course tracker.");
    } finally {
      setSavingTracker(false);
    }
  };

  searchDestination.current = ({ kind, id, detail }) => {
    const destinations = { student: "viewStudents", teacher: "viewTeachers", course: "viewCourses" };
    setActiveModal(destinations[kind] || null);
    if (kind === "student") {
      setSelectedCourseFilter("ALL"); setSelectedSemFilter("ALL"); setSelectedAdmissionYear("ALL"); setStudentSearch(detail);
    }
    if (kind === "subject") {
      setSubjectCourseFilter("ALL"); setSubjectSemesterFilter("ALL"); setSubjectSearch(detail); setShowAllSubjects(true);
    }
    if (kind === "teacher") fetchTeachers();
    let attempts = 0;
    const reveal = () => {
      if (document.getElementById("search-record-" + id)) scrollWorkspace("search-record-" + id);
      else if (attempts++ < 20) setTimeout(reveal, 100);
    };
    requestAnimationFrame(reveal);
  };

  useWorkspaceRefresh({
    academics: () => {
      loadDashboardData();
      if (activeModal === "viewStudents") fetchStudents();
    },
    calendar: () => { if (activeModal === "adminCalendarManager") fetchAdminCalendarEvents(); },
  });

  return (
    <WorkspaceShell role="admin" assistantRecordAction={(module, id) => module === "Helpdesk"
      ? () => { setAssistantTicket(id); setActiveModal("adminServiceDesk"); } : null} assistantToken={localStorage.getItem("token")} className="cc-admin-shell relative flex h-screen bg-slate-50 font-sans">

      <style>{`
        /* Enrolled Students only: prevent shared table styles from splitting labels. */
        .prism-workspace-dialog.cc-enrolled-overlay { overflow: hidden !important; }
        .cc-enrolled-overlay > .cc-enrolled-panel {
          box-sizing: border-box; width: min(100%, 1320px) !important; max-width: 1320px !important;
          max-height: calc(100dvh - 2rem) !important; min-height: 0;
          border-radius: 20px !important; overflow: hidden !important;
          display: flex !important; flex-direction: column; margin: auto;
          padding: clamp(12px, 2vw, 24px) !important;
        }
        .cc-enrolled-panel > :first-child, .cc-enrolled-filters { flex-shrink: 0; }
        .cc-enrolled-panel .cc-enrolled-scroll {
          flex: 1 1 auto; min-height: 0; min-width: 0; max-width: 100%;
          overflow: auto !important; border-radius: 12px !important;
        }
        .cc-enrolled-panel .cc-enrolled-table {
          width: 100% !important; min-width: 1100px !important; table-layout: auto !important;
          border-collapse: separate; border-spacing: 0;
        }
        .cc-enrolled-panel .cc-enrolled-table :is(th, td) {
          padding: 12px 10px !important; vertical-align: middle;
          word-break: normal !important; overflow-wrap: normal !important;
        }
        .cc-enrolled-panel .cc-enrolled-table th { white-space: nowrap !important; }
        .cc-enrolled-panel .cc-enrolled-table :is(th, td):nth-child(1) { min-width: 150px; }
        .cc-enrolled-panel .cc-enrolled-table :is(th, td):nth-child(2) { min-width: 125px; }
        .cc-enrolled-panel .cc-enrolled-table :is(th, td):nth-child(3) { min-width: 190px; }
        .cc-enrolled-panel .cc-enrolled-table :is(th, td):nth-child(4) { min-width: 115px; }
        .cc-enrolled-panel .cc-enrolled-table :is(th, td):nth-child(5) { min-width: 155px; }
        .cc-enrolled-panel .cc-enrolled-table :is(th, td):nth-child(6) { min-width: 95px; }
        .cc-enrolled-panel .cc-enrolled-table :is(th, td):nth-child(7) { min-width: 95px; }
        .cc-enrolled-panel .cc-enrolled-table :is(th, td):nth-child(8) { min-width: 150px; }
        .cc-enrolled-panel .cc-enrolled-table td:is(:nth-child(1), :nth-child(3), :nth-child(5)) {
          white-space: normal !important; overflow-wrap: anywhere !important;
        }
        .cc-enrolled-panel .cc-enrolled-table td:is(:nth-child(2), :nth-child(4), :nth-child(6), :nth-child(7), :nth-child(8)),
        .cc-enrolled-panel .cc-enrolled-table td:nth-child(2) button,
        .cc-enrolled-panel .cc-enrolled-status, .cc-enrolled-panel .cc-enrolled-actions button {
          white-space: nowrap !important; word-break: normal !important; overflow-wrap: normal !important;
        }
        .cc-enrolled-panel .cc-enrolled-status { display: inline-flex !important; min-width: 72px; align-items: center; justify-content: center; }
        .cc-enrolled-panel .cc-enrolled-actions { display: flex; align-items: center; justify-content: center; gap: 6px; flex-wrap: nowrap; }
        .cc-enrolled-panel .cc-enrolled-actions button { flex: 0 0 auto; }
        @media (max-width: 640px), (max-height: 540px) {
          .cc-enrolled-overlay > .cc-enrolled-panel { overflow-y: auto !important; }
          .cc-enrolled-panel .cc-enrolled-scroll { flex: 0 0 auto; max-height: 55dvh; }
        }

        .cc-admin-shell {
          --cc-orange: #f97316;
          background: linear-gradient(135deg, #fff7ed 0%, #f8fafc 36%, #fff1e6 100%);
        }
        .cc-admin-sidebar {
          position: relative; z-index: 20; width: 288px; flex: 0 0 288px;
          border-radius: 0 30px 30px 0; overflow: hidden;
          transition: width 320ms cubic-bezier(.2,.8,.2,1), flex-basis 320ms cubic-bezier(.2,.8,.2,1), border-radius 320ms ease;
          background: linear-gradient(155deg, #9a3412 0%, #c2410c 38%, #ea580c 72%, #fb923c 100%);
          box-shadow: 12px 0 35px rgba(154,52,18,.18), inset -1px 0 rgba(255,255,255,.2);
        }
        .cc-admin-sidebar.cc-sidebar-collapsed { width: 84px; flex-basis: 84px; border-radius: 0 25px 25px 0; }
        .cc-admin-sidebar nav { scrollbar-width: thin; scrollbar-color: #fdba74 rgba(255,255,255,.08); scrollbar-gutter: stable; }
        .cc-admin-sidebar nav::-webkit-scrollbar { width: 7px; }
        .cc-admin-sidebar nav::-webkit-scrollbar-track { background: rgba(255,255,255,.09); border-radius: 99px; margin: 8px 0; }
        .cc-admin-sidebar nav::-webkit-scrollbar-thumb {
          border-radius: 99px; border: 1px solid rgba(255,255,255,.35);
          background: linear-gradient(180deg, #ffedd5 0%, #fdba74 45%, #f97316 100%);
          background-size: 100% 220%; animation: ccScrollbarGlow 2.8s ease-in-out infinite;
        }
        @keyframes ccScrollbarGlow {
          0%,100% { background-position: 0 0; box-shadow: 0 0 4px rgba(255,237,213,.28); }
          50% { background-position: 0 100%; box-shadow: 0 0 9px rgba(255,237,213,.6); }
        }
        .cc-sidebar-toggle {
          position: absolute; top: 34px; z-index: 40; width: 35px; height: 48px;
          display: grid; place-items: center; border: 1px solid rgba(255,255,255,.78);
          border-left: 0; border-radius: 0 15px 15px 0; color: #fff;
          background: linear-gradient(160deg, #fb923c 0%, #ea580c 55%, #9a3412 100%);
          box-shadow: 4px 7px 16px rgba(154,52,18,.25), inset 0 1px rgba(255,255,255,.35);
          transition: left 320ms cubic-bezier(.2,.8,.2,1), transform 180ms ease, box-shadow 180ms ease;
          animation: ccToggleBreath 3.2s ease-in-out infinite;
        }
        .cc-sidebar-toggle:hover { transform: translateX(2px); box-shadow: 5px 8px 20px rgba(154,52,18,.35), inset 0 1px rgba(255,255,255,.45); }
        @keyframes ccToggleBreath { 0%,100% { filter: saturate(1); } 50% { filter: saturate(1.18) brightness(1.06); } }
        .cc-sidebar-collapsed .cc-brand-copy, .cc-sidebar-collapsed .cc-nav-label,
        .cc-sidebar-collapsed .cc-nav-section-label, .cc-sidebar-collapsed .cc-bottom-label { display: none !important; }
        .cc-brand-full-logo { background: #fff; border-radius: 10px; padding: 4px 10px; display: block; width: 100%; max-width: 240px; height: 48px; object-fit: contain; object-position: left center; }
        .cc-brand-icon-logo { background: #fff; border-radius: 10px; padding: 5px; display: none; width: 50px; height: 50px; object-fit: contain; }
        .cc-sidebar-collapsed .cc-brand-full-logo { display: none; }
        .cc-sidebar-collapsed .cc-brand-icon-logo { display: block; }
        .cc-sidebar-collapsed .cc-brand-card { justify-content: center; padding-left: 8px; padding-right: 8px; }
        .cc-sidebar-collapsed .cc-nav-button { justify-content: center; padding-left: 8px; padding-right: 8px; }
        .cc-sidebar-collapsed .cc-bottom-actions { padding-left: 8px; padding-right: 8px; }
        .cc-sidebar-collapsed .cc-signout { gap: 0; padding-left: 8px; padding-right: 8px; }
        .cc-workspace {
          background: radial-gradient(ellipse at 0% 0%, rgba(251,146,60,.13), transparent 36%),
            radial-gradient(ellipse at 100% 18%, rgba(249,115,22,.09), transparent 32%),
            linear-gradient(135deg, #fffaf5 0%, #f8fafc 46%, #fff1e6 100%) !important;
        }
        .cc-admin-card { border-color: rgba(251,146,60,.18) !important; box-shadow: 0 7px 24px rgba(124,45,18,.035); }
        .cc-admin-card:hover { box-shadow: 0 12px 28px rgba(124,45,18,.08); }
        .cc-subject-row, .cc-student-row, .cc-teacher-row, .cc-course-row { transition: background-color 180ms ease, box-shadow 180ms ease; }
        .cc-subject-row:nth-child(odd) { background: #ffffff; }
        .cc-subject-row:nth-child(even) { background: #f8fafc; }
        .cc-student-row:nth-child(odd), .cc-teacher-row:nth-child(odd) { background: #f3f8ff !important; }
        .cc-student-row:nth-child(even), .cc-teacher-row:nth-child(even) { background: #fff7ed !important; }
        .cc-student-row:hover, .cc-teacher-row:hover, .cc-course-row:hover { box-shadow: inset 3px 0 #f97316; filter: saturate(1.04); }
        .cc-subject-row:hover { box-shadow: inset 3px 0 #cbd5e1; }
        @media (prefers-reduced-motion: reduce) {
          .cc-admin-sidebar, .cc-sidebar-toggle, .cc-admin-sidebar nav::-webkit-scrollbar-thumb,
          .cc-subject-row, .cc-student-row, .cc-teacher-row, .cc-course-row { animation: none !important; transition: none !important; }
        }
        @media (max-width: 760px) {
          .cc-admin-sidebar { width: 76px; flex-basis: 76px; border-radius: 0 20px 20px 0; }
          .cc-admin-sidebar .cc-brand-copy, .cc-admin-sidebar .cc-nav-label,
          .cc-admin-sidebar .cc-nav-section-label, .cc-admin-sidebar .cc-bottom-label { display: none !important; }
          .cc-admin-sidebar .cc-brand-card, .cc-admin-sidebar .cc-nav-button { justify-content: center; padding-left: 7px; padding-right: 7px; }
          .cc-admin-sidebar .cc-bottom-actions { padding-left: 7px; padding-right: 7px; }
          .cc-admin-sidebar .cc-brand-full-logo { display: none; }
          .cc-admin-sidebar .cc-brand-icon-logo { display: block; }
          .cc-sidebar-toggle { display: none; }
          .cc-admin-main { min-width: 0; }
          .cc-admin-topbar { position: relative; flex-wrap: wrap; gap: .5rem; padding: .75rem; }
          .cc-admin-topbar .cc-notification-anchor { position: static; }
          .cc-admin-topbar .cc-notification-panel { inset-inline: .5rem; top: 100%; width: auto; max-width: none; }
          .cc-admin-topbar .cc-notification-panel > .overflow-y-auto { max-height: min(430px, 55vh); }
        }
      `}</style>
      {/* SIDEBAR */}
      <WorkspaceSidebar className={`cc-admin-sidebar shrink-0 text-white shadow-2xl flex h-screen flex-col overflow-hidden ${isSidebarCollapsed ? "cc-sidebar-collapsed" : ""}`}>
        <div className="flex min-h-0 flex-1 flex-col px-4 pt-5">
          {/* Brand */}
          <WorkspaceBrand title="Admin Workspace" />

          {/* Navigation */}
          <WorkspaceNav className="min-h-0 flex-1 overflow-y-auto pr-1 cc-nav-scroll" style={{ scrollbarWidth: "thin" }}>
            <p className="cc-nav-section-label px-2 pb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-orange-100/75">Main Menu</p>
            <div className="space-y-1.5 text-sm">
              <button aria-label="Dashboard Overview" title="Dashboard Overview" type="button" onClick={() => setActiveModal(null)} className={`cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === null ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Dashboard Overview" />
                <span className="cc-nav-label">Dashboard Overview</span>
              </button>

              <button aria-label="View & Edit Courses" title="View & Edit Courses" type="button" onClick={() => setActiveModal("viewCourses")} className={`cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "viewCourses" ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="View & Edit Courses" />
                <span className="cc-nav-label">View &amp; Edit Courses</span>
              </button>

              <button aria-label="Add Course" title="Add Course" type="button" onClick={() => setActiveModal("addCourse")} className={`cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "addCourse" ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Add Course" />
                <span className="cc-nav-label">Add Course</span>
              </button>

              <button aria-label="Department Management" title="Department Management" type="button" onClick={() => setActiveModal("departmentManagement")} className={`cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "departmentManagement" ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Department Management" />
                <span className="cc-nav-label">Department Management</span>
              </button>

              <button aria-label="Add Subject" title="Add Subject" type="button" onClick={() => setActiveModal("addSubject")} className={`cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "addSubject" ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Add Subject" />
                <span className="cc-nav-label">Add Subject</span>
              </button>

              <button aria-label="Assign Subject" title="Assign Subject" type="button" onClick={() => setActiveModal("assignTeacher")} className={`cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "assignTeacher" ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Assign Subject" />
                <span className="cc-nav-label">Assign Subject</span>
              </button>

              <button aria-label="View & Edit Teachers" title="View & Edit Teachers" type="button" onClick={() => { setActiveModal("viewTeachers"); fetchTeachers(); }} className={`cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "viewTeachers" ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="View & Edit Teachers" />
                <span className="cc-nav-label">View &amp; Edit Teachers</span>
              </button>

              <button aria-label="View Students" title="View Students" type="button" onClick={() => { setActiveModal("viewStudents"); fetchStudents(); }} className={`cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "viewStudents" ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="View Students" />
                <span className="cc-nav-label">View Students</span>
              </button>

              <div className="my-3 border-t border-white/10" />
              <p className="cc-nav-section-label px-2 pb-1 text-[10px] font-bold uppercase tracking-[0.18em] text-orange-100/75">Academic &amp; Services</p>

              <button aria-label="Facility Helpdesk" title="Facility Helpdesk" type="button" onClick={() => { fetchAdminServiceRequests(); setActiveModal("adminServiceDesk"); }} className={`cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "adminServiceDesk" ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Facility Helpdesk" />
                <span className="cc-nav-label">Facility Helpdesk</span>
              </button>

              <button aria-label="Manage Calendar" title="Manage Calendar" type="button" onClick={() => { fetchAdminCalendarEvents(); setActiveModal("adminCalendarManager"); }} className={`cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "adminCalendarManager" ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Manage Calendar" />
                <span className="cc-nav-label">Manage Calendar</span>
              </button>

              <button aria-label="Division Management" title="Division Management" type="button" onClick={() => setActiveModal("divisionManager")} className={`cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "divisionManager" ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}><WorkspaceGlyph label="Division Management" /><span className="cc-nav-label">Division Management</span></button>
              <button aria-label="Manage Timetable" title="Manage Timetable" type="button" onClick={() => setActiveModal("adminTimetableManager")} className={`cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "adminTimetableManager" ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Manage Timetable" />
                <span className="cc-nav-label">Manage Timetable</span>
              </button>

              <button aria-label="Attendance Reports" title="Attendance Reports" type="button" onClick={() => setShowAdminAttendanceReport(true)} className={`cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${showAdminAttendanceReport ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Attendance Reports" />
                <span className="cc-nav-label">Attendance Reports</span>
              </button>

              <button aria-label="Result Management" title="Result Management" type="button" onClick={() => setShowAdminResults(true)} className={`cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${showAdminResults ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Result Management" />
                <span className="cc-nav-label">Result Management</span>
              </button>

              <button aria-label="Course Tracker" title="Course Tracker" type="button" onClick={openCourseTrackerManager} className="cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold text-white/90 transition-all duration-200 hover:bg-white/10 hover:text-white">
                <WorkspaceGlyph label="Course Tracker" />
                <span className="cc-nav-label">Course Tracker</span>
              </button>

              <button aria-label="Campus Notices & Events" title="Campus Notices & Events" type="button" onClick={() => setActiveModal("adminAnnouncements")} className={`cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "adminAnnouncements" ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Campus Notices & Events" />
                <span className="cc-nav-label">Campus Notices &amp; Events</span>
              </button>
            </div>
              <button aria-label="Fees Management" title="Fees Management" type="button" onClick={() => setActiveModal("feesManagement")} className={`cc-nav-button group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left font-semibold transition-all duration-200 ${activeModal === "feesManagement" ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}>
                <WorkspaceGlyph label="Fees Management" />
                <span className="cc-nav-label">Fees Management</span>
              </button>
          <button type="button" aria-label="Reports & Analytics" onClick={() => setInsightsOpen(true)} className="signature8-report-nav" aria-current={insightsOpen ? "page" : undefined}><WorkspaceGlyph label="Reports" /><span>Reports & Analytics</span></button>
          </WorkspaceNav>
        </div>

        {/* Bottom actions */}
        <div className="cc-bottom-actions border-t border-white/15 bg-black/10 px-4 pb-4 pt-4 transition-all duration-300">
          <button aria-label="Profile & Security" title="Profile & Security" type="button" onClick={() => setActiveModal("adminProfile")} className={`cc-nav-button mb-2 group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left text-sm font-semibold transition-all duration-200 ${activeModal === "adminProfile" ? "bg-white text-orange-900 shadow-lg" : "text-white/90 hover:bg-white/10 hover:text-white"}`}>
            <WorkspaceGlyph label="Profile & Security" />
            <span className="cc-bottom-label">Profile &amp; Security</span>
          </button>
          <button aria-label="Sign Out" title="Sign Out"
            type="button"
            onClick={() => {
              if (studentViewKey) sessionStorage.removeItem(studentViewKey);
              clearSession();
              navigate("/login/admin");
            }}
            className="cc-signout flex w-full items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/15 py-3 text-sm font-bold text-white shadow-lg transition-all duration-200 hover:bg-red-500/90 hover:shadow-xl"
          >
            <WorkspaceGlyph label="Sign Out" />
            <span>Sign Out</span>
          </button>
        </div>
      </WorkspaceSidebar>
      <button
        type="button"
        className="cc-sidebar-toggle"
        style={{ left: isSidebarCollapsed ? "72px" : "276px" }}
        onClick={() => setIsSidebarCollapsed((current) => !current)}
        aria-label={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        title={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        <span aria-hidden="true" style={{ fontSize: 24, lineHeight: 1 }}>
          {isSidebarCollapsed ? "›" : "‹"}
        </span>
      </button>

      {/* MAIN CONTAINER */}
      <div className="cc-admin-main flex-1 flex flex-col overflow-hidden">
        {/* NAVBAR */}
        <WorkspaceBar title="Admin Dashboard" className="cc-admin-topbar" searchRecords={searchRecords}
          profile={{ name: user?.name || "CampusCore Admin", detail: user?.id_no ? "ID: " + user.id_no : "Administrator", open: () => setActiveModal("adminProfile") }}>
          <NotificationBell prism />
        </WorkspaceBar>

        {/* WORKSPACE */}
        <main id="workspace-overview" tabIndex={-1} className="prism-overview cc-workspace p-6 overflow-y-auto space-y-6">
          <WorkspaceHero role="admin" title={user?.name ? "Welcome, " + user.name : "Campus operations"} description="Manage people, academic programs and campus services."
            actions={[{ label: "Enroll Student", accessibleLabel: "Enroll New Student", icon: "Enroll", run: () => setActiveModal("addStudent") }, { label: "Add Teacher", icon: "Teacher", run: () => setActiveModal("addTeacher") }, { label: "Add Course" }, { label: "Add Subject" }]} />
          <section className="prism-kpi-grid" aria-label="Campus metrics">
            <WorkspaceMetric accent="rose" label="Total Students" value={stats.students} featured onClick={() => { setActiveModal("viewStudents"); fetchStudents(); }} />
            <WorkspaceMetric accent="violet" icon="Graduation Cap" label="Total Teachers" value={stats.teachers} onClick={() => { setActiveModal("viewTeachers"); fetchTeachers(); }} />
            <WorkspaceMetric accent="blue" icon="Course" label="Degree Courses" value={stats.courses} onClick={() => setActiveModal("viewCourses")} />
            <WorkspaceMetric accent="amber" icon="Material" label="Total Subjects" value={stats.subjects} onClick={openCourseTrackerManager} />
          </section>

          <section className="workspace81-operations" aria-label="Academic operations">
            <h2><WorkspaceGlyph label="Courses" /> Academic operations</h2>
            <div>{[
              ["Manage Timetable", "Timetable", "rose", () => setActiveModal("adminTimetableManager")],
              ["Course Tracker", "Course Progress", "violet", openCourseTrackerManager],
              ["Exams & Results", "Results", "blue", () => setShowAdminResults(true)],
              ["Fees & Payments", "Fees", "green", () => setActiveModal("feesManagement")],
              ["Reports & Analytics", "Reports", "amber", () => setInsightsOpen(true)],
              ["Profile & Security", "Settings", "slate", () => setActiveModal("adminProfile")],
            ].map(([label, icon, accent, action]) => <button key={label} type="button" data-workspace-accent={accent} onClick={action}>
              <WorkspaceGlyph label={icon} />{label}
            </button>)}</div>
          </section>
          <section className="workspace-management-grid" aria-label="Campus management">
            {[
              { title: "Student Management", icon: "Students", controls: [
                ["View Students", () => { fetchStudents(); setActiveModal("viewStudents"); }],
                ["Enroll Student", () => setActiveModal("addStudent")],
              ] },
              { title: "Faculty Management", icon: "Teacher", controls: [
                ["View Teachers", () => { fetchTeachers(); setActiveModal("viewTeachers"); }],
                ["Add Teacher", () => setActiveModal("addTeacher")],
              ] },
              { title: "Curriculum Management", icon: "Course", controls: [
                ["View Courses", () => setActiveModal("viewCourses")],
                ["Add Subject", () => setActiveModal("addSubject")],
              ] },
            ].map(({ title, icon, controls }) => (
              <article className="signature8-panel workspace-management-card" key={title}>
                <h3><WorkspaceGlyph label={icon} />{title}</h3>
                <div>{controls.map(([label, action]) => <button key={label} type="button" className="signature8-inline-action" onClick={action}>{label}</button>)}</div>
              </article>
            ))}
          </section>
          {/* MASTER SUBJECT DIRECTORY TABLE */}
          <section className="signature8-panel workspace-subject-directory" aria-labelledby="master-subject-heading">
            <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
              <div><h2 id="master-subject-heading" tabIndex={-1}>Master Subject Directory & Teacher Allocations</h2></div>
              <button onClick={() => setActiveModal("assignTeacher")} className="prism-control prism-primary text-xs px-3 py-1.5 rounded-lg font-semibold transition">+ Allocate Subject</button>
            </div>
            <div className="workspace-directory-filters">
              <select aria-label="Filter subject directory by course" value={subjectCourseFilter} onChange={e => { setSubjectCourseFilter(e.target.value); setSubjectDivisionOptions([]); }} className="prism-field rounded-lg border p-2 text-sm"><option value="ALL">All Courses</option>{courses.map(c => <option key={c._id} value={c.courseName}>{c.courseName}</option>)}</select>
              <select aria-label="Filter subject directory by semester" value={subjectSemesterFilter} onChange={e => setSubjectSemesterFilter(e.target.value)} className="prism-field rounded-lg border p-2 text-sm"><option value="ALL">All Semesters</option>{Array.from({length: 12}, (_,i)=>i+1).map(n=><option key={n} value={n}>Semester {n}</option>)}</select>
              <input type="search" aria-label="Search subject directory" value={subjectSearch} onChange={e => setSubjectSearch(e.target.value)} placeholder="Search subject, code, faculty..." className="prism-field rounded-lg border p-2 text-sm" />
            </div>
            <div className="prism-table-scroll overflow-x-auto" role="region" aria-label="Subject records table" tabIndex={0}><table className="prism-table w-full min-w-[900px] text-left text-sm">
              <thead className="bg-gray-50 text-gray-500 uppercase text-xs"><tr><th className="p-3">Subject Name</th><th className="p-3">Code</th><th className="p-3">Course</th><th className="p-3">Semester</th><th className="p-3">Faculty In-Charge</th><th className="p-3">Allocated Divisions</th><th className="p-3 text-right">Action</th></tr></thead>
              <tbody className="divide-y divide-gray-100">{visibleMasterSubjects.length === 0 ? <tr><td colSpan="7" className="p-4 text-center text-gray-400">No subjects match the selected filters.</td></tr> : visibleMasterSubjects.map(sub => {
                const allocation = subjectDivisionsById[sub._id] ?? sub.divisions ?? [];
                const subjectCourse = sub.course?.courseName || "General";
                const available = subjectCourseFilter !== "ALL" && subjectSemesterFilter !== "ALL" && subjectCourse === subjectCourseFilter && Number(sub.semester) === Number(subjectSemesterFilter) ? subjectDivisionOptions : [];
                return <tr id={"search-record-" + sub._id} tabIndex={-1} key={sub._id}>
                  <td className="p-3 font-semibold text-gray-800">{sub.subjectName}</td><td className="p-3"><span className="workspace-directory-code">{sub.subjectCode}</span></td><td className="p-3 text-gray-600">{subjectCourse}</td><td className="p-3 text-gray-600">Sem {sub.semester}</td>
                  <td className="p-3">{sub.teacher ? <span className="workspace-directory-badge" data-tone="emerald">{sub.teacher.name} ({sub.teacher.id_no})</span> : <span className="workspace-directory-badge" data-tone="neutral">Unassigned</span>}</td>
                  <td className="p-3"><div className="flex flex-wrap gap-1">{allocation.length ? allocation.map(name => <span key={name} className="workspace-directory-badge" data-tone="blue">{name}</span>) : <span className="text-xs text-gray-500">All divisions</span>}</div></td>
                  <td className="p-3 text-right"><div className="flex justify-end gap-2"><button onClick={() => { setEditingSubject({_id:sub._id,subjectName:sub.subjectName,subjectCode:sub.subjectCode,courseId:sub.course?._id||"",semester:Number(sub.semester||1),credits:Number(sub.credits||4),teacherId:sub.teacher?._id||""}); setActiveModal("editSubject"); }} className="prism-tertiary prism-control text-xs bg-blue-50 hover:bg-blue-100 text-blue-600 px-3 py-1 rounded font-semibold">Edit</button><button onClick={() => { setAssignForm({ courseName: sub.course?.courseName || "", semester: String(sub.semester || ""), subjectId: sub._id, teacherId: sub.teacher?._id || "", divisions: sub.divisions || [] }); setActiveModal("assignTeacher"); }} className="prism-control workspace-directory-allocation">Allocation</button><button onClick={() => handleDeleteSubject(sub)} className="prism-destructive prism-control text-xs bg-red-50 hover:bg-red-100 text-red-700 px-3 py-1 rounded font-semibold">Delete</button></div></td>
                </tr>;
              })}</tbody>
            </table></div>
            {filteredMasterSubjects.length > 5 && <div className="mt-4 flex justify-center"><button onClick={() => setShowAllSubjects(v => !v)} className="prism-control signature8-inline-action">{showAllSubjects ? "Show Less" : "View All"}</button></div>}
          </section>
          <section className="workspace-analytics-heading" aria-labelledby="admin-reports-heading">
            <h2 id="admin-reports-heading"><WorkspaceGlyph label="Reports" /> Reports &amp; Analytics</h2>
            <button type="button" className="signature8-inline-action" onClick={() => setInsightsOpen(true)}>Open reports</button>
          </section>
          <WorkspaceInsights role="admin" expanded={insightsOpen} onOpen={() => setInsightsOpen(true)} onClose={() => setInsightsOpen(false)} />
        </main>
      </div>

      {/* ================= MODALS ================= */}

      {/* 1. VIEW FILTERED STUDENTS MODAL */}
      {activeModal === "viewStudents" && (
        <WorkspaceDialog className="cc-enrolled-overlay fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 overscroll-contain">
          <div className="prism-surface cc-enrolled-panel bg-white p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-4 shrink-0">
              <h3 className="text-lg font-bold text-gray-800">Enrolled Students ({visibleStudents.length})</h3>
              <CloseButton aria-label="Close" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
            </div>

            <div className="cc-enrolled-filters grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-gray-50 p-3 rounded-lg border mb-4 shrink-0">
              <label className="text-xs font-semibold text-gray-600">
                Search students
                <input type="search" value={studentSearch} onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Name or enrollment ID" className="prism-field block w-full border rounded-lg p-2 mt-1 bg-white" />
              </label>
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Filter by Course</label>
                <select
                  value={selectedCourseFilter}
                  onChange={(e) => setSelectedCourseFilter(e.target.value)}
                  className="prism-field w-full border rounded-lg p-2 text-xs outline-none bg-white"
                >
                  <option value="ALL">All Degree Courses</option>
                  {courses.map((c) => (
                    <option key={c._id} value={c.courseName}>{c.courseName} ({c.courseCode})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Filter by Semester</label>
                <select
                  value={selectedSemFilter}
                  onChange={(e) => setSelectedSemFilter(e.target.value)}
                  className="prism-field w-full border rounded-lg p-2 text-xs outline-none bg-white"
                >
                  <option value="ALL">All Semesters</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((num) => (
                    <option key={num} value={num}>Semester {num}</option>
                  ))}
                </select>
              </div>
              <label className="text-xs font-semibold text-gray-600">
                Admission year
                <select value={selectedAdmissionYear} onChange={(e) => setSelectedAdmissionYear(e.target.value)}
                  className="prism-field block w-full border rounded-lg p-2 mt-1 bg-white">
                  <option value="ALL">All admission years</option>
                  <option value="UNKNOWN">Year unrecorded</option>
                  {[...new Set(students.map((student) => student.admissionYear).filter(Number.isInteger))]
                    .sort((a, b) => b - a).map((year) => <option key={year}>{year}</option>)}
                </select>
              </label>
            </div>

            <div className="prism-table-scroll cc-enrolled-scroll" tabIndex={0} aria-label="Scrollable enrolled students table">
              <table className="prism-table cc-enrolled-table w-full text-left text-sm">
                <thead className="bg-gray-100 text-xs uppercase text-gray-600 border-b">
                  <tr>
                    <th scope="col" className="p-3">Name</th>
                    <th scope="col" className="p-3">ID / Roll No</th>
                    <th scope="col" className="p-3">Email</th>
                    <th scope="col" className="p-3">Phone</th>
                    <th scope="col" className="p-3">Course</th>
                    <th scope="col" className="p-3">Semester</th>
                    <th scope="col" className="p-3 text-center">Status</th>
                    <th scope="col" className="p-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {visibleStudents.length === 0 ? (
                    <tr><td colSpan="8" className="text-center py-6 text-gray-400">No students match filters.</td></tr>
                  ) : (
                    visibleStudents.map((s, index) => (
                      <tr id={"search-record-" + s._id} tabIndex={-1} key={s._id}
                        className="cc-student-row"
                        style={{ backgroundColor: index % 2 === 0 ? "#f3f8ff" : "#fff7ed" }}
                      >
                        <td className="p-2.5 font-medium text-gray-800">{s.name}</td>
                        <td className="p-2.5 font-mono text-gray-600 font-semibold whitespace-nowrap">
                          <button type="button" title="Copy enrollment ID" aria-label={`Copy enrollment ID ${s.id_no}`}
                            className="hover:underline focus-visible:ring-2 focus-visible:ring-orange-500"
                            onClick={async () => {
                              try { await navigator.clipboard.writeText(s.id_no); setCopiedEnrollment(s.id_no); }
                              catch { alert("Clipboard unavailable. Select the displayed ID to copy it."); }
                            }}>{s.id_no}</button>
                          {copiedEnrollment === s.id_no && <span role="status" className="block text-xs">Copied</span>}
                        </td>
                        <td className="p-2.5 text-gray-600">{s.email || "—"}</td>
                        <td className="p-2.5 text-gray-600 whitespace-nowrap">{s.phone || "—"}</td>
                        <td className="p-2.5 text-gray-600">{s.course}</td>
                        <td className="p-2.5 text-gray-600 whitespace-nowrap">Sem {s.semester || 1}</td>
                        <td className="p-2.5 text-center">
                          <span className={`cc-enrolled-status inline-flex items-center justify-center text-xs px-2 py-1 rounded-full font-bold ${s.status === false ? "bg-red-100 text-red-600" : "bg-green-100 text-green-700"}`}>
                            {s.status === false ? "Inactive" : "Active"}
                          </span>
                        </td>
                        <td className="p-2.5 text-center">
                          <div className="cc-enrolled-actions">
                          <button
                            onClick={() => {
                              setEditingStudent({
                                _id: s._id,
                                name: s.name,
                                surname: s.surname || String(s.name || "").split(/\s+/)[0] || "",
                                firstName: s.firstName || String(s.name || "").split(/\s+/)[1] || "",
                                secondName: s.secondName || String(s.name || "").split(/\s+/).slice(2).join(" "),
                                id_no: s.id_no,
                                email: s.email || "",
                                phone: s.phone || "",
                                profilePhoto: s.profilePhoto || "",
                                course: s.course,
                                semester: s.semester || 1,
                                year: s.year || calculateYearFromSem(s.semester || 1),
                              });
                              setStudentEditPhoto(null);
                              setActiveModal("editStudent");
                            }}
                            className="prism-tertiary prism-control text-xs bg-blue-50 hover:bg-blue-100 text-blue-600 px-2.5 py-1 rounded font-semibold transition"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleToggleStatus(s._id, "student")}
                            className="prism-control text-xs bg-gray-100 hover:bg-gray-200 px-2.5 py-1 rounded transition font-medium"
                          >
                            Toggle
                          </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {/* 2. EDIT STUDENT MODAL */}
      {activeModal === "editStudent" && editingStudent && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-800">Edit Student Information</h3>
              <CloseButton aria-label="Close" onClick={() => setActiveModal("viewStudents")} className="text-gray-400 hover:text-gray-600"></CloseButton>
            </div>
            <form onSubmit={handleEditStudent} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div><label className="text-xs font-semibold text-gray-600 block mb-1">Surname</label><input required maxLength="50" value={editingStudent.surname || ""} onChange={(e) => setEditingStudent({ ...editingStudent, surname: e.target.value.toUpperCase() })} className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-orange-500" /></div>
                <div><label className="text-xs font-semibold text-gray-600 block mb-1">First Name</label><input required maxLength="50" value={editingStudent.firstName || ""} onChange={(e) => setEditingStudent({ ...editingStudent, firstName: e.target.value.toUpperCase() })} className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-orange-500" /></div>
                <div><label className="text-xs font-semibold text-gray-600 block mb-1">Second Name</label><input maxLength="50" value={editingStudent.secondName || ""} onChange={(e) => setEditingStudent({ ...editingStudent, secondName: e.target.value.toUpperCase() })} className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-orange-500" /></div>
              </div>
              <div><label className="text-xs font-semibold text-gray-600 block mb-1">Email Address</label><input type="email" required maxLength="160" value={editingStudent.email || ""} onChange={(e) => setEditingStudent({ ...editingStudent, email: e.target.value })} className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-orange-500" /></div>
              <div><label className="text-xs font-semibold text-gray-600 block mb-1">Phone Number (optional)</label><input type="tel" maxLength="30" value={editingStudent.phone || ""} onChange={(e) => setEditingStudent({ ...editingStudent, phone: e.target.value })} className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-orange-500" /></div>
              <div><label className="text-xs font-semibold text-gray-600 block mb-1">Update Profile Photo (optional)</label><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files?.[0]; if (file && file.size > 5 * 1024 * 1024) { alert("Profile photo must be 5 MB or smaller."); e.target.value = ""; return; } setStudentEditPhoto(file || null); }} className="prism-field w-full text-xs text-gray-600" /><p className="text-[10px] text-gray-500 mt-1">JPG, PNG or WEBP • max 5 MB</p></div>
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Enrollment / Roll No</label>
                <input
                  required
                  readOnly
                  value={editingStudent.id_no}
                  onChange={(e) => setEditingStudent({ ...editingStudent, id_no: e.target.value })}
                  className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Degree / Program</label>
                <input aria-label="Degree or program" readOnly value={editingStudent.course}
                  className="prism-field w-full border rounded-lg p-2 text-sm bg-gray-50" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Semester</label>
                  <select
                    required
                    value={editingStudent.semester}
                    onChange={(e) => {
                      const sem = Number(e.target.value);
                      setEditingStudent({
                        ...editingStudent,
                        semester: sem,
                        year: calculateYearFromSem(sem),
                      });
                    }}
                    className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-orange-500 bg-white"
                  >
                    {(() => {
                      const selectedCourse = courses.find((c) => c.courseName === editingStudent.course);
                      const maxYears = selectedCourse?.durationYears || 3;
                      const totalSemesters = maxYears * 2;
                      return Array.from({ length: totalSemesters }, (_, i) => i + 1).map((sem) => (
                        <option key={sem} value={sem}>Semester {sem}</option>
                      ));
                    })()}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Academic Year</label>
                  <input
                    disabled
                    value={editingStudent.year || "1st Year"}
                    className="prism-field w-full border rounded-lg p-2 text-sm bg-gray-100 text-gray-700 font-medium outline-none cursor-not-allowed"
                  />
                </div>
              </div>
              <button type="submit" className="prism-control prism-primary w-full py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-sm font-semibold transition">
                Update Student
              </button>
            </form>
          </div>
        </WorkspaceDialog>
      )}

      {/* 3. ADMIN FACILITY HELPDESK MODAL */}
      {activeModal === "adminServiceDesk" && (
        <HelpdeskAdminPanel ticketId={assistantTicket} onClose={() => { setAssistantTicket(""); setActiveModal(null); }} />
      )}

      {/* 4. ADMIN CALENDAR MANAGER MODAL */}
      {activeModal === "adminCalendarManager" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-2xl max-w-5xl w-full p-6 shadow-2xl max-h-[92vh] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-800"><span className="prism-module-icon"><WorkspaceGlyph label="Calendar" /></span> Academic Calendar Control Center</h3>
                <p className="text-xs text-gray-500 mt-1">Add holidays, internal/external exams, events and custom calendar entries. Color is assigned automatically by event type.</p>
              </div>
              <CloseButton aria-label="Close" type="button" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
            </div>

            <form onSubmit={handleCreateCalendarEvent} className="bg-gray-50 p-4 rounded-xl border mb-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
              <div className="md:col-span-2">
                <label className="text-[10px] font-bold text-gray-600 block mb-1">Event Title</label>
                <input
                  required
                  minLength="2"
                  maxLength="160"
                  type="text"
                  placeholder="e.g. Independence Day / Mid Semester Exam"
                  value={calendarForm.title}
                  onChange={(e) => setCalendarForm({ ...calendarForm, title: e.target.value })}
                  className="prism-field w-full border rounded-lg p-2 text-xs bg-white outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-gray-600 block mb-1">Date</label>
                <input
                  required
                  type="date"
                  value={calendarForm.date}
                  onChange={(e) => setCalendarForm({ ...calendarForm, date: e.target.value })}
                  className="prism-field w-full border rounded-lg p-2 text-xs bg-white outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-gray-600 block mb-1">Event Type</label>
                <select
                  value={calendarForm.category}
                  onChange={(e) => setCalendarForm({ ...calendarForm, category: e.target.value })}
                  className="prism-field w-full border rounded-lg p-2 text-xs bg-white outline-none font-medium"
                >
                  <option value="Holiday">Holiday</option>
                  <option value="Internal Exam">Internal Exam</option>
                  <option value="External Exam">External Exam</option>
                  <option value="Event">Event</option>
                  <option value="Seminar">Seminar</option>
                  <option value="Sports Event">⚽ Sports Event</option>
                  <option value="Hackathon">Hackathon</option>
                  <option value="Workshop">Workshop</option>
                  <option value="Assignment Deadline">Assignment Deadline</option>
                  <option value="Quiz">Quiz</option>
                  <option value="Other">✏️ Other</option>
                </select>
              </div>

              {calendarForm.category === "Other" && (
                <div className="md:col-span-2">
                  <label className="text-[10px] font-bold text-gray-600 block mb-1">Custom Event Type</label>
                  <input
                    required
                    minLength="2"
                    maxLength="80"
                    value={calendarForm.customCategory}
                    onChange={(e) => setCalendarForm({ ...calendarForm, customCategory: e.target.value })}
                    className="prism-field w-full border rounded-lg p-2 text-xs bg-white outline-none"
                    placeholder="e.g. Fresher Orientation"
                  />
                </div>
              )}

              <div>
                <label className="text-[10px] font-bold text-gray-600 block mb-1">Event Color</label>
                <div className="flex items-center gap-2 border rounded-lg p-2 bg-white text-xs text-gray-500">
                  <span
                    className="inline-block w-5 h-5 rounded-full border"
                    style={{
                      backgroundColor: ({
                        "Holiday": "#16A34A",
                        "Internal Exam": "#DC2626",
                        "External Exam": "#EA580C",
                        "Event": "#2563EB",
                        "Seminar": "#7C3AED",
                        "Sports Event": "#9333EA",
                        "Hackathon": "#0891B2",
                        "Workshop": "#CA8A04",
                        "Assignment Deadline": "#0EA5E9",
                        "Quiz": "#DB2777",
                        "Other": "#64748B",
                      }[calendarForm.category] || "#64748B"),
                    }}
                  />
                  <span>Automatic for selected event type</span>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-gray-600 block mb-1">Target Course</label>
                <select
                  value={calendarForm.targetCourse}
                  onChange={(e) => setCalendarForm({ ...calendarForm, targetCourse: e.target.value })}
                  className="prism-field w-full border rounded-lg p-2 text-xs bg-white outline-none"
                >
                  <option value="ALL">All College</option>
                  {courses.map((c) => (
                    <option key={c._id} value={c.courseName}>{c.courseName}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-bold text-gray-600 block mb-1">Target Semester</label>
                <select
                  value={calendarForm.targetSemester}
                  onChange={(e) => setCalendarForm({ ...calendarForm, targetSemester: Number(e.target.value) })}
                  className="prism-field w-full border rounded-lg p-2 text-xs bg-white outline-none"
                >
                  <option value={0}>All Semesters</option>
                  {[1,2,3,4,5,6,7,8].map((sem) => (
                    <option key={sem} value={sem}>Semester {sem}</option>
                  ))}
                </select>
              </div>

              <div>
                <button type="submit" className="prism-control prism-primary w-full bg-orange-600 hover:bg-orange-700 text-white font-semibold py-2 rounded-lg text-xs transition">
                  + Add Calendar Event
                </button>
              </div>
            </form>

            <div className="overflow-y-auto flex-1 border rounded-lg">
              <table className="prism-table w-full text-xs text-left">
                <thead className="bg-gray-100 text-gray-700 uppercase sticky top-0">
                  <tr>
                    <th className="p-2.5">Date</th>
                    <th>Event</th>
                    <th>Type</th>
                    <th>Color</th>
                    <th>Target</th>
                    <th className="text-right pr-4">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {adminCalendarEvents.length === 0 ? (
                    <tr><td colSpan="6" className="text-center py-6 text-gray-400">No scheduled calendar items.</td></tr>
                  ) : (
                    adminCalendarEvents.map((ev) => (
                      <tr key={ev._id} className="hover:bg-gray-50">
                        <td className="p-2.5 font-semibold">{new Date(ev.date).toLocaleDateString()}</td>
                        <td className="font-medium text-gray-800">{ev.title}</td>
                        <td>
                          <span className="font-bold" style={{ color: ev.color || "#3B82F6" }}>
                            {ev.category === "Other" && ev.customCategory ? ev.customCategory : ev.category}
                          </span>
                        </td>
                        <td>
                          <span className="inline-block w-4 h-4 rounded-full border" style={{ backgroundColor: ev.color || "#3B82F6" }} title={ev.color || "#3B82F6"} />
                        </td>
                        <td className="text-gray-500">{ev.targetCourse || "ALL"}{Number(ev.targetSemester || 0) ? ` • Sem ${ev.targetSemester}` : ""}</td>
                        <td className="text-right pr-4">
                          <button
                            type="button"
                            onClick={() => handleDeleteCalendarEvent(ev._id)}
                            className="prism-destructive prism-control bg-red-50 text-red-600 font-semibold px-2.5 py-1 rounded border border-red-200 hover:bg-red-100 transition"
                          >
                            Delete <span className="prism-module-icon"><WorkspaceGlyph label="Delete" /></span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {activeModal === "divisionManager" && <DivisionManagementPanel token={token} onClose={() => setActiveModal(null)} />}

      {activeModal === "adminTimetableManager" && (
        <AdminTimetablePanel onClose={() => setActiveModal(null)} />
      )}

      {showAdminAttendanceReport && (
        <AdminAttendanceReportPanel
          courses={courses}
          subjects={subjects}
          onClose={() => setShowAdminAttendanceReport(false)}
        />
      )}

      {showAdminResults && (
        <AdminResultPanel
          courses={courses}
          subjects={subjects}
          onClose={() => setShowAdminResults(false)}
        />
      )}

      {/* 5. VIEW TEACHERS MODAL */}
      {activeModal === "viewTeachers" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-2xl max-w-5xl w-full p-4 sm:p-6 shadow-2xl max-h-[85dvh] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-800">Faculty Members ({teachers.length})</h3>
              <CloseButton aria-label="Close" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
            </div>
            <div className="prism-table-scroll min-h-0 flex-1 overflow-auto rounded-xl border border-slate-200">
              <table className="prism-table w-full min-w-[720px] text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase border-b text-gray-500">
                  <tr>
                    <th className="p-3">Name</th>
                    <th className="p-3">Faculty ID</th>
                    <th className="p-3">Email</th>
                    <th className="p-3">Phone</th>
                    <th className="p-3">Department</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {teachers.map((t) => (
                    <tr id={"search-record-" + t._id} tabIndex={-1} key={t._id}
                      className="cc-teacher-row even:bg-slate-50"

                    >
                      <td className="p-3 font-semibold text-gray-800">{t.name}</td>
                      <td className="p-3 font-mono text-gray-600 font-semibold">{t.id_no}</td>
                      <td className="p-3 text-gray-600 break-all">{t.email || "—"}</td>
                      <td className="p-3 text-gray-600 whitespace-nowrap">{t.phone || "—"}</td>
                      <td className="p-3 text-gray-600">{t.department}
                        <small className="block">{(t.eligibleProgramIds || []).map((id) => courses.find((course) => course._id === id)?.courseCode).filter(Boolean).join(", ") || "Programs unconfigured"}</small>
                      </td>
                      <td className="p-3">
                        <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${t.status === false ? "bg-slate-100 text-slate-700" : "bg-green-100 text-green-700"}`}>
                          {t.status === false ? "Inactive" : "Active"}
                        </span>
                      </td>
                      <td className="p-3 whitespace-nowrap text-right space-x-2">
                        <button
                          onClick={() => {
                            setEditingTeacher({ _id: t._id, name: t.name, id_no: t.id_no, email: t.email || "", phone: t.phone || "", profilePhoto: t.profilePhoto || "", department: t.departmentId || "", departmentId: t.departmentId || "", programIds: t.eligibleProgramIds || [], programChanged: false });
                            setTeacherEditPhoto(null);
                            setActiveModal("editTeacher");
                          }}
                          className="prism-tertiary prism-control text-xs bg-blue-50 hover:bg-blue-100 text-blue-600 px-2.5 py-1 rounded font-semibold transition"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleToggleStatus(t._id, "teacher")}
                          className="prism-control text-xs bg-gray-100 hover:bg-gray-200 text-gray-700 px-2.5 py-1 rounded transition font-medium"
                        >
                          Toggle
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {/* 6. EDIT TEACHER MODAL */}
      {activeModal === "editTeacher" && editingTeacher && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-800">Edit Faculty Profile</h3>
              <CloseButton aria-label="Close" onClick={() => setActiveModal("viewTeachers")} className="text-gray-400 hover:text-gray-600"></CloseButton>
            </div>
            <form onSubmit={handleEditTeacher} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Full Name</label>
                <input
                  required
                  value={editingTeacher.name}
                  onChange={(e) => setEditingTeacher({ ...editingTeacher, name: e.target.value })}
                  className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-green-500"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Faculty ID Number <span className="text-gray-400 font-normal">(auto-suggested • editable)</span></label>
                <input
                  required
                  value={editingTeacher.id_no}
                  onChange={(e) => setEditingTeacher({ ...editingTeacher, id_no: e.target.value })}
                  className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-green-500"
                />
              </div>
              <div><label className="text-xs font-semibold text-gray-600 block mb-1">Email Address</label><input type="email" required maxLength="160" value={editingTeacher.email || ""} onChange={(e) => setEditingTeacher({ ...editingTeacher, email: e.target.value })} className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-green-500" /></div>
              <div><label className="text-xs font-semibold text-gray-600 block mb-1">Phone Number (optional)</label><input type="tel" maxLength="30" value={editingTeacher.phone || ""} onChange={(e) => setEditingTeacher({ ...editingTeacher, phone: e.target.value })} className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-green-500" /></div>
              <div><label className="text-xs font-semibold text-gray-600 block mb-1">Update Profile Photo (optional)</label><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files?.[0]; if (file && file.size > 5 * 1024 * 1024) { alert("Profile photo must be 5 MB or smaller."); e.target.value = ""; return; } setTeacherEditPhoto(file || null); }} className="prism-field w-full text-xs text-gray-600" /><p className="text-[10px] text-gray-500 mt-1">JPG, PNG or WEBP • max 5 MB</p></div>
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Course / Department</label>
                <select
                  required
                  value={editingTeacher.department}
                  onChange={(e) => setEditingTeacher({ ...editingTeacher, department: e.target.value, departmentId: e.target.value, programIds: [], programChanged: true })}
                  className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-green-500 bg-white"
                >
                  <option value="">-- Select Department --</option>
                  {departments.filter((department) => department.status !== false).map((department) => (
                    <option key={department._id} value={department._id}>{department.departmentName} ({department.departmentCode})</option>
                  ))}
                </select>
              </div>
              <FacultyPrograms key={editingTeacher.department} department={editingTeacher.department} courses={courses}
                value={editingTeacher.programIds} onChange={(programIds) => setEditingTeacher({ ...editingTeacher, programIds, programChanged: true })}
                required={editingTeacher.programChanged} loading={catalogState.loading} error={catalogState.error} />
              <button type="submit" className="prism-control w-full py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-semibold transition">
                Update Teacher
              </button>
            </form>
          </div>
        </WorkspaceDialog>
      )}

      {/* 7. VIEW & EDIT COURSES MODAL */}
      {activeModal === "viewCourses" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-2xl w-full p-6 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-800">Registered Degrees & Courses ({courses.length})</h3>
              <CloseButton aria-label="Close" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
            </div>
            <div className="prism-table-scroll overflow-auto flex-1">
              <table className="prism-table w-full text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase border-b text-gray-500">
                  <tr>
                    <th className="p-3">Course Name</th>
                    <th className="p-3">Code</th>
                    <th className="p-3">Duration</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {courses.length === 0 && <tr><td colSpan="4" className="prism-table-empty">No courses to display.</td></tr>}
                  {courses.map((c) => (
                    <tr id={"search-record-" + c._id} tabIndex={-1} key={c._id} className="hover:bg-gray-50">
                      <td className="p-3 font-semibold text-gray-800">{c.courseName}</td>
                      <td className="p-3 font-mono text-xs text-gray-600">{c.courseCode}</td>
                      <td className="p-3 text-gray-600">{c.durationYears} Years</td>
                      <td className="p-3 text-right">
                        <button
                          onClick={() => {
                            setEditingCourse({ _id: c._id, courseName: c.courseName, courseCode: c.courseCode, durationYears: c.durationYears, departmentId: c.departmentId || c.department?._id || (typeof c.department === "string" ? c.department : "") });
                            setActiveModal("editCourse");
                          }}
                          className="prism-tertiary prism-control text-xs bg-blue-50 hover:bg-blue-100 text-blue-600 px-3 py-1 rounded font-semibold transition"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {/* 8. EDIT COURSE MODAL */}
      {activeModal === "editCourse" && editingCourse && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-800">Edit Degree Course</h3>
              <CloseButton aria-label="Close" onClick={() => setActiveModal("viewCourses")} className="text-gray-400 hover:text-gray-600"></CloseButton>
            </div>
            <form onSubmit={handleEditCourse} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Course Name</label>
                <input
                  required
                  value={editingCourse.courseName}
                  onChange={(e) => setEditingCourse({ ...editingCourse, courseName: e.target.value })}
                  className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Course Code</label>
                <input
                  required
                  value={editingCourse.courseCode}
                  onChange={(e) => setEditingCourse({ ...editingCourse, courseCode: e.target.value.toUpperCase() })}
                  className="prism-field w-full border rounded-lg p-2 text-sm uppercase outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Duration (Years)</label>
                <input
                  type="number"
                  min="1"
                  max="5"
                  value={editingCourse.durationYears}
                  onChange={(e) => setEditingCourse({ ...editingCourse, durationYears: Number(e.target.value) })}
                  className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Department</label>
                <select
                  required
                  value={editingCourse?.departmentId || editingCourse?.department?._id || (typeof editingCourse?.department === "string" ? editingCourse.department : "") || ""}
                  onChange={(e) => setEditingCourse((prev) => ({ ...prev, departmentId: e.target.value }))}
                  className="prism-field w-full border rounded-lg p-2 text-sm bg-white"
                >
                  <option value="">-- Select Department --</option>
                  {departments
                    .filter((department) => department.status !== false)
                    .map((department) => (
                      <option key={department._id} value={department._id}>
                        {department.departmentName} ({department.departmentCode})
                      </option>
                    ))}
                </select>
              </div>
              <button type="submit" className="prism-control prism-primary w-full py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-sm font-semibold transition">
                Update Course
              </button>
            </form>
          </div>
        </WorkspaceDialog>
      )}

      {/* 9. EDIT SUBJECT MODAL */}
      {activeModal === "editSubject" && editingSubject && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-800">Edit Subject Details</h3>
              <CloseButton aria-label="Close" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600"></CloseButton>
            </div>
            <form onSubmit={handleEditSubject} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Select Degree / Course</label>
                <select
                  required
                  value={editingSubject.courseId || ""}
                  onChange={(e) => {
                    const courseId = e.target.value;
                    const selectedCourse = courses.find((course) => String(course._id) === String(courseId));
                    const maxSemester = Number(selectedCourse?.durationYears || 3) * 2;
                    setEditingSubject((prev) => ({
                      ...prev,
                      courseId,
                      semester: Number(prev.semester) > maxSemester ? 1 : Number(prev.semester || 1),
                      subjectCode: generateSubjectCode(courseId),
                    }));
                  }}
                  className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500 bg-white"
                >
                  <option value="">-- Choose Course --</option>
                  {courses.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.courseName} ({c.courseCode}) - {c.durationYears || 3} Years
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Subject Name</label>
                <input
                  required
                  value={editingSubject.subjectName}
                  onChange={(e) => setEditingSubject({ ...editingSubject, subjectName: e.target.value })}
                  className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Subject Code</label>
                <input
                  required
                  value={editingSubject.subjectCode}
                  onChange={(e) => setEditingSubject({ ...editingSubject, subjectCode: e.target.value.toUpperCase() })}
                  className="prism-field w-full border rounded-lg p-2 text-sm uppercase outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Semester</label>
                  <select
                    required
                    value={String(editingSubject.semester ?? "")}
                    onChange={(e) => setEditingSubject({ ...editingSubject, semester: e.target.value })}
                    className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500 bg-white"
                  >
                    <option value="">Choose semester</option>
                    {Array.from({ length: Number(courses.find((course) => String(course._id) === String(editingSubject.courseId))?.durationYears || 3) * 2 }, (_, index) => index + 1).map((semester) => (
                      <option key={semester} value={String(semester)}>Semester {semester}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Credits</label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={editingSubject.credits ?? ""}
                    onChange={(e) => setEditingSubject({ ...editingSubject, credits: e.target.value })}
                    className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Faculty In-Charge</label>
                <select
                  value={editingSubject.teacherId}
                  onChange={(e) => setEditingSubject({ ...editingSubject, teacherId: e.target.value })}
                  className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                >
                  <option value="">-- Unassigned --</option>
                  {teachers.map((t) => (
                    <option key={t._id} value={t._id}>{t.name} ({t.id_no})</option>
                  ))}
                </select>
              </div>
              <button type="submit" className="prism-control prism-primary w-full py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-sm font-semibold transition">
                Update Subject
              </button>
            </form>
          </div>
        </WorkspaceDialog>
      )}

      {/* 10. ADD COURSE MODAL */}
      {activeModal === "departmentManagement" && (
        <DepartmentManagementPanel token={token} onClose={() => setActiveModal(null)} onChanged={loadDashboardData} />
      )}

      {activeModal === "addCourse" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-800">Add Course</h3>
              <CloseButton aria-label="Close Add Course" onClick={() => { setCourseErrors({}); setActiveModal(null); }} className="text-gray-400 hover:text-gray-600"></CloseButton>
            </div>
            <form
              onSubmit={handleAddCourse}
              onChange={() => setCourseErrors({})}
              onInvalid={(event) => {
                const field = event.target.id.replace("add-course-", "");
                const message = event.target.validationMessage;
                setCourseErrors((previous) => ({ ...previous, [field]: message }));
              }}
              className="space-y-3"
            >
              <div>
                <label htmlFor="add-course-name" className="text-xs font-semibold text-gray-600 block mb-1">Course Name</label>
                <input
                  {...courseField("name")}
                  minLength="3"
                  maxLength="100"
                  placeholder="e.g. Master of Computer Applications"
                  value={courseForm.courseName}
                  onChange={(e) => setCourseForm({ ...courseForm, courseName: e.target.value })}
                  className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                />
                {courseError("name")}
              </div>
              <div>
                <label htmlFor="add-course-code" className="text-xs font-semibold text-gray-600 block mb-1">Course Code</label>
                <input
                  {...courseField("code")}
                  minLength="2"
                  maxLength="20"
                  pattern="[A-Za-z0-9]{2,20}"
                  placeholder="e.g. MCA"
                  value={courseForm.courseCode}
                  onChange={(e) => setCourseForm({ ...courseForm, courseCode: e.target.value.toUpperCase() })}
                  className="prism-field w-full border rounded-lg p-2 text-sm uppercase outline-none focus:ring-2 focus:ring-purple-500"
                />
                {courseError("code")}
              </div>
              <div>
  <label htmlFor="add-course-department" className="text-xs font-semibold text-gray-600 block mb-1">Department</label>
  <select
    {...courseField("department")}
    value={courseForm.departmentId}
    onChange={(e) => setCourseForm({ ...courseForm, departmentId: e.target.value })}
    className="prism-field w-full border rounded-lg p-2 text-sm bg-white focus-visible:ring-2 focus-visible:ring-purple-500"
  >
    <option value="">-- Select Department --</option>
    {departments
      .filter((department) => department.status !== false)
      .map((department) => (
        <option key={department._id} value={department._id}>
          {department.departmentName} ({department.departmentCode})
        </option>
      ))}
  </select>
                {courseError("department")}
</div>
              <div>
                <label htmlFor="add-course-duration" className="text-xs font-semibold text-gray-600 block mb-1">Duration (in Years)</label>
                <select
                  {...courseField("duration")}
                  value={courseForm.durationYears}
                  onChange={(e) => setCourseForm({ ...courseForm, durationYears: Number(e.target.value) })}
                  className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500 bg-white"
                >
                  <option value={1}>1 Year (2 Semesters)</option>
                  <option value={2}>2 Years (4 Semesters)</option>
                  <option value={3}>3 Years (6 Semesters)</option>
                  <option value={4}>4 Years (8 Semesters)</option>
                  <option value={5}>5 Years (10 Semesters)</option>
                </select>
                {courseError("duration")}
              </div>
              {courseError("form")}
              <button type="submit" className="prism-control prism-primary w-full py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-sm font-semibold transition">
                Create Course
              </button>
            </form>
          </div>
        </WorkspaceDialog>
      )}

      {/* 11. ADD SUBJECT MODAL */}
      {activeModal === "addSubject" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-800">Add Subject</h3>
              <CloseButton aria-label="Close" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
            </div>
            <form onSubmit={handleAddSubject} className="space-y-3">
              <div>
                <label htmlFor="add-subject-course" className="text-xs font-semibold text-gray-600 block mb-1">Select Degree / Course</label>
                <select id="add-subject-course"
                  required
                  value={subjectForm.courseId}
                  onChange={(e) => {
                    const courseId = e.target.value;
                    setSubjectForm((prev) => ({ ...prev, courseId, semester: 1, credits: 4, subjectCode: generateSubjectCode(courseId) }));
                    setSubjectSemesterCustom(false);
                    setSubjectCreditsCustom(false);
                  }}
                  className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500 bg-white"
                >
                  <option value="">-- Choose Course --</option>
                  {courses.map((c) => <option key={c._id} value={c._id}>{c.courseCode || c.courseName} — {c.courseName} ({c.durationYears || 3} Years)</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="add-subject-name" className="text-xs font-semibold text-gray-600 block mb-1">Subject Name</label>
                <input id="add-subject-name"
                  required
                  minLength="2"
                  maxLength="100"
                  placeholder="e.g. JAVA"
                  value={subjectForm.subjectName}
                  onChange={(e) => setSubjectForm({ ...subjectForm, subjectName: e.target.value })}
                  className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
              <div>
                <label htmlFor="add-subject-code" className="text-xs font-semibold text-gray-600 block mb-1">Subject Code</label>
                <input id="add-subject-code"
                  required
                  minLength="2"
                  maxLength="20"
                  pattern="[A-Za-z0-9\-]{2,20}"
                  placeholder="Auto-generated, e.g. MCA001"
                  value={subjectForm.subjectCode}
                  onChange={(e) => setSubjectForm({ ...subjectForm, subjectCode: e.target.value.toUpperCase() })}
                  className="prism-field w-full border rounded-lg p-2 text-sm uppercase outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="add-subject-semester" className="text-xs font-semibold text-gray-600 block mb-1">Semester</label>
                  <select id="add-subject-semester"
                    required
                    value={String(subjectForm.semester)}
                    onChange={(e) => setSubjectForm((prev) => ({ ...prev, semester: Number(e.target.value) }))}
                    className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500 bg-white"
                  >
                    {(() => {
                      const selectedCourse = courses.find((c) => c._id === subjectForm.courseId);
                      const totalSemesters = Number(selectedCourse?.durationYears || 3) * 2;
                      return <>{Array.from({ length: totalSemesters }, (_, i) => i + 1).map((sem) => <option key={sem} value={String(sem)}>Semester {sem}</option>)}</>;
                    })()}
                  </select>
                </div>
                <div>
                  <label htmlFor="add-subject-credits" className="text-xs font-semibold text-gray-600 block mb-1">Credits</label>
                  <select id="add-subject-credits"
                    required
                    value={subjectCreditsCustom ? "CUSTOM" : String(subjectForm.credits)}
                    onChange={(e) => {
                      if (e.target.value === "CUSTOM") { setSubjectCreditsCustom(true); setSubjectForm((prev) => ({ ...prev, credits: "" })); }
                      else { setSubjectCreditsCustom(false); setSubjectForm((prev) => ({ ...prev, credits: Number(e.target.value) })); }
                    }}
                    className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500 bg-white"
                  >
                    {[1, 2, 3, 4, 5, 6].map((credit) => <option key={credit} value={String(credit)}>{credit} {credit === 1 ? "Credit" : "Credits"}</option>)}
                    <option value="CUSTOM">Enter manually…</option>
                  </select>
                  {subjectCreditsCustom && <input aria-label="Custom credits" type="number" required min="1" max="20" value={subjectForm.credits} onChange={(e) => setSubjectForm((prev) => ({ ...prev, credits: e.target.value }))} placeholder="Enter credits (1–20)" className="prism-field mt-2 w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500" />}
                </div>
              </div>
              <button type="submit" className="prism-control prism-primary w-full py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-sm font-semibold transition">
                Save Subject
              </button>
            </form>
          </div>
        </WorkspaceDialog>
      )}

      {/* 12. SUBJECT ALLOCATION MODAL */}
      {activeModal === "assignTeacher" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-lg w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-2">
              <h3 className="text-lg font-bold text-gray-800">Allocate Subject</h3>
              <CloseButton aria-label="Close" type="button" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
            </div>
            <p className="text-sm text-gray-500 mb-4">Choose the course, semester, subject, teacher, and then the divisions that will study this subject.</p>
            <form onSubmit={handleAssignTeacher} className="space-y-4">
              <div><label className="text-xs font-semibold text-gray-600 block mb-1">1. Course</label>
                <label className="mb-2 grid gap-1 text-xs font-semibold text-gray-600">Department
                  <select required value={allocationDepartment} onChange={(event) => setAssignForm({ departmentId: event.target.value, courseName: "", semester: "", subjectId: "", teacherId: "", divisions: [] })}
                    className="prism-field w-full rounded-lg border bg-white p-2.5 text-sm">
                    <option value="">Choose department</option>
                    {departments.filter((item) => item.status !== false).map((item) => <option key={item._id} value={item._id}>{item.departmentName}</option>)}
                  </select>
                </label>
                <select required disabled={!allocationDepartment} value={assignForm.courseName} onChange={e => setAssignForm({ ...assignForm, courseName: e.target.value, semester: "", subjectId: "", teacherId: "", divisions: [] })} className="prism-field w-full border rounded-lg p-2.5 text-sm bg-white">
                  <option value="">Choose course</option>{courses.filter((item) => (item.department?._id || item.department) === allocationDepartment).map(c => <option key={c._id} value={c.courseName}>{c.courseName}</option>)}
                </select>
              </div>
              <div><label className="text-xs font-semibold text-gray-600 block mb-1">2. Semester</label>
                <select required disabled={!assignForm.courseName} value={assignForm.semester} onChange={e => setAssignForm({ ...assignForm, semester: e.target.value, subjectId: "", teacherId: "", divisions: [] })} className="prism-field w-full border rounded-lg p-2.5 text-sm bg-white disabled:bg-gray-100">
                  <option value="">Choose semester</option>{Array.from(new Set([
                    ...Array.from({ length: Math.max(1, Number(courses.find(c => c.courseName === assignForm.courseName)?.durationYears || 2) * 2) }, (_, i) => i + 1),
                    ...subjects.filter(s => (s.course?.courseName || "") === assignForm.courseName).map(s => Number(s.semester)).filter(n => Number.isInteger(n) && n >= 1 && n <= 20),
                  ])).sort((a, b) => a - b).map(n => <option key={n} value={String(n)}>Semester {n}</option>)}
                </select>
              </div>
              <div><label className="text-xs font-semibold text-gray-600 block mb-1">3. Subject</label>
                <select required disabled={!assignForm.courseName || !assignForm.semester} value={assignForm.subjectId} onChange={e => { const sub = subjects.find(x => x._id === e.target.value); setAssignForm({ ...assignForm, subjectId: e.target.value, teacherId: sub?.teacher?._id || "", divisions: sub?.divisions || [] }); }} className="prism-field w-full border rounded-lg p-2.5 text-sm bg-white disabled:bg-gray-100">
                  <option value="">Choose subject</option>{subjects.filter(s => (s.course?.courseName || "") === assignForm.courseName && String(s.semester) === String(assignForm.semester)).map(s => <option key={s._id} value={s._id}>{s.subjectName} ({s.subjectCode})</option>)}
                </select>
                {assignForm.courseName && assignForm.semester && !subjects.some(s => (s.course?.courseName || "") === assignForm.courseName && String(s.semester) === String(assignForm.semester)) && <p className="mt-1 text-xs text-amber-700">No subjects found for this course and semester. Add a subject first.</p>}
              </div>
              <div><label className="text-xs font-semibold text-gray-600 block mb-1">4. Teacher</label>
                <select required disabled={!assignForm.subjectId} value={assignForm.teacherId} onChange={e => setAssignForm({ ...assignForm, teacherId: e.target.value })} className="prism-field w-full border rounded-lg p-2.5 text-sm bg-white disabled:bg-gray-100">
                  <option value="">Choose teacher</option>{teachers.filter((teacher) => {
                    const subject = subjects.find((item) => item._id === assignForm.subjectId);
                    const program = courses.find((item) => item.courseName === assignForm.courseName);
                    return teacher.status !== false && (subject?.teacher?._id === teacher._id || teacher.eligibleProgramIds?.includes(program?._id));
                  }).map(t => <option key={t._id} value={t._id}>{t.name} ({t.id_no})</option>)}
                </select>
              </div>
              <div><label className="text-xs font-semibold text-gray-600 block mb-2">5. Divisions</label>
                {!assignForm.subjectId ? <p className="text-xs text-gray-500">Select a subject first.</p> : allocationDivisions.length === 0 ? <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">No divisions are configured for this course and semester yet. Create them in Division Management first.</p> : <div className="grid grid-cols-2 gap-2 rounded-lg border p-3">{allocationDivisions.map(d => <label key={d._id} className="flex items-center gap-2 rounded-md bg-slate-50 px-3 py-2 text-sm"><input type="checkbox" checked={assignForm.divisions.includes(d.name)} onChange={e => setAssignForm({ ...assignForm, divisions: e.target.checked ? [...new Set([...assignForm.divisions, d.name])] : assignForm.divisions.filter(n => n !== d.name) })} />Division {d.name}</label>)}</div>}
                <p className="mt-1 text-xs text-gray-500">Select every division that should have this subject. Leave none selected only if the subject is available to all divisions by default.</p>
              </div>
              <button type="submit" disabled={!assignForm.courseName || !assignForm.semester || !assignForm.subjectId || !assignForm.teacherId} className="prism-control w-full py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed">Save Allocation</button>
            </form>
          </div>
        </WorkspaceDialog>
      )}

      {/* 13. ENROLL STUDENT MODAL */}
      {activeModal === "addStudent" && (
        <RegistrationDialog title="Enroll Student" description="Set up the student’s enrollment and campus account."
          action="Enroll Student" busy={enrolling} disabled={!admissionCalendar || !!admissionCalendarError}
          dirty={Boolean(studentPhoto || studentForm.departmentId || studentForm.surname || studentForm.firstName || studentForm.email || studentForm.password)}
          error={registrationError || Object.values(studentErrors).find(Boolean) || admissionCalendarError || enrollmentPreviewError || enrollmentDivisions.error} nativeValidationToast
          onInvalidFields={(errors) => setStudentErrors((previous) => ({ photo: previous.photo, ...errors }))}
          onFieldChange={(field) => setStudentErrors((previous) => previous[field] ? { ...previous, [field]: "" } : previous)} onSubmit={handleAddStudent} onClose={closeRegistration}>
          <RegistrationSection title="Academic details">
            <RegistrationField label="Department" error={studentErrors.department}>
              <select data-field="department" required value={studentForm.departmentId || ""} onChange={(e) => setStudentForm({ ...studentForm, departmentId: e.target.value, course: "", semester: 1, year: "1st Year", division: "" })}>
                <option value="">Select department</option>
                {departments.filter((item) => item.status !== false).map((item) => <option key={item._id} value={item._id}>{item.departmentName}</option>)}
              </select>
            </RegistrationField>
            <RegistrationField label="Degree program" error={studentErrors.course}>
              <select data-field="course" required disabled={!studentForm.departmentId} value={studentForm.course} onChange={(e) => setStudentForm({ ...studentForm, course: e.target.value, semester: 1, year: "1st Year", division: "" })}>
                <option value="">Select program</option>
                {courses.filter((item) => (item.department?._id || item.department) === studentForm.departmentId).map((item) => <option key={item._id} value={item.courseName}>{item.courseName} ({item.courseCode})</option>)}
              </select>
            </RegistrationField>
            <RegistrationField label="Admission year" error={studentErrors.admissionYear}>
              <select data-field="admissionYear" required value={admissionYear} disabled={!admissionCalendar} onChange={(e) => setStudentForm({ ...studentForm, admissionYear: e.target.value })}>
                {!admissionCalendar && <option value="">Loading admission years</option>}
                {admissionCalendar && Array.from({ length: admissionCalendar.currentYear - admissionCalendar.firstYear + 1 },
                  (_, index) => admissionCalendar.currentYear - index).map((year) => <option key={year}>{year}</option>)}
              </select>
            </RegistrationField>
            <RegistrationField label="Semester" error={studentErrors.semester}>
              <select data-field="semester" required disabled={!studentForm.course} value={studentForm.semester} onChange={(e) => { const semester = Number(e.target.value); setStudentForm({ ...studentForm, semester, year: calculateYearFromSem(semester), division: "" }); }}>
                {Array.from({ length: (courses.find((item) => item.courseName === studentForm.course)?.durationYears || 3) * 2 }, (_, index) => index + 1)
                  .map((semester) => <option key={semester} value={semester}>Semester {semester}</option>)}
              </select>
            </RegistrationField>
            <RegistrationField label="Division" error={studentErrors.division}>
              <select data-field="division" value={studentForm.division || ""} disabled={!studentForm.course || enrollmentDivisions.loading || !!enrollmentDivisions.error}
                onChange={(e) => setStudentForm({ ...studentForm, division: e.target.value })}>
                <option value="">{enrollmentDivisions.loading ? "Loading divisions…" : "Assign later"}</option>
                {enrollmentDivisions.items.map((item) => <option key={item._id} value={item.name}>Division {item.name}</option>)}
              </select>
            </RegistrationField>
            <RegistrationField label="Enrollment number preview">
              <input aria-label="Enrollment format preview" readOnly value={enrollmentPreview} placeholder={enrollmentPreviewLoading ? "Generating preview…" : "Select program and admission year"} />
            </RegistrationField>
            <small className="registration-wide">Academic year level: {studentForm.year}. The final enrollment number is generated when the student is enrolled.</small>
          </RegistrationSection>
          <RegistrationSection title="Personal details">
            {[["surname", "Surname", true], ["firstName", "First name", true], ["secondName", "Second name", false]].map(([key, label, required]) =>
              <RegistrationField label={label} key={key} error={studentErrors[key]}><input name={"new-student-" + key} data-field={key} required={required} maxLength={50}
                pattern={String.raw`.*\p{L}.*`} title={`Enter a ${label.toLowerCase()} with letters.`}
                value={studentForm[key]} onChange={(e) => setStudentForm({ ...studentForm, [key]: e.target.value.toUpperCase() })} /></RegistrationField>
            )}
          </RegistrationSection>
          <RegistrationSection title="Contact and account">
            <RegistrationField label="Email address" error={studentErrors.email}><input data-field="email" name="new-student-email" type="email" autoComplete="off" required maxLength={160} value={studentForm.email} onChange={(e) => setStudentForm({ ...studentForm, email: e.target.value })} /></RegistrationField>
            <RegistrationPhone name="new-student-phone" error={studentErrors.phone} value={studentForm.phone}
              onChange={(phone) => setStudentForm({ ...studentForm, phone })} />
            <RegistrationPassword name="new-student-password" error={studentErrors.password} value={studentForm.password}
              onChange={(password) => setStudentForm({ ...studentForm, password })} />
          </RegistrationSection>
          <RegistrationSection title="Profile photograph">
            <RegistrationPhoto name="new-student-photo" file={studentPhoto} onChange={setStudentPhoto} error={studentErrors.photo} onError={(photo) => setStudentErrors((previous) => ({ ...previous, photo }))} />
          </RegistrationSection>
        </RegistrationDialog>
      )}

      {activeModal === "addTeacher" && (
        <RegistrationDialog title="Add Teacher" description="Create a faculty account and set its eligible degree programs."
          action="Register Faculty" busy={registeringTeacher} nativeValidationToast
          dirty={Boolean(teacherPhoto || teacherForm.name || teacherForm.email || teacherForm.phone || teacherForm.password || teacherForm.department)}
          error={registrationError || Object.values(teacherErrors).find(Boolean)} onSubmit={handleAddTeacher} onClose={closeRegistration}>
          <RegistrationSection title="Faculty details">
            <RegistrationField label="Full name" error={teacherErrors.name}><input name="new-faculty-name" required minLength={2} maxLength={100} value={teacherForm.name} onChange={(e) => setTeacherForm({ ...teacherForm, name: e.target.value })} /></RegistrationField>
            <RegistrationField label="Faculty ID" error={teacherErrors.id_no}><input name="new-faculty-id" required minLength={3} maxLength={30} value={teacherForm.id_no} onChange={(e) => setTeacherForm({ ...teacherForm, id_no: e.target.value })} /></RegistrationField>
          </RegistrationSection>
          <RegistrationSection title="Contact and security">
            <RegistrationField label="Email address" error={teacherErrors.email}><input name="new-faculty-email" type="email" autoComplete="off" required maxLength={160} value={teacherForm.email} onChange={(e) => setTeacherForm({ ...teacherForm, email: e.target.value })} /></RegistrationField>
            <RegistrationPhone name="new-faculty-phone" error={teacherErrors.phone} value={teacherForm.phone}
              onChange={(phone) => setTeacherForm({ ...teacherForm, phone })} />
            <RegistrationPassword name="new-faculty-password" error={teacherErrors.password} value={teacherForm.password}
              onChange={(password) => setTeacherForm({ ...teacherForm, password })} />
          </RegistrationSection>
          <RegistrationSection title="Academic association">
            <RegistrationField label="Department" error={teacherErrors.department}>
              <select required value={teacherForm.department} onChange={(e) => setTeacherForm({ ...teacherForm, department: e.target.value, programIds: [] })}>
                <option value="">Select department</option>
                {departments.filter((item) => item.status !== false).map((item) => <option key={item._id} value={item._id}>{item.departmentName}</option>)}
              </select>
            </RegistrationField>
            <FacultyPrograms key={teacherForm.department} department={teacherForm.department} courses={courses}
              value={teacherForm.programIds} onChange={(programIds) => setTeacherForm({ ...teacherForm, programIds })}
              validationError={teacherErrors.programIds} loading={catalogState.loading} error={catalogState.error} />
          </RegistrationSection>
          <RegistrationSection title="Profile photograph">
            <RegistrationPhoto name="new-faculty-photo" file={teacherPhoto} onChange={setTeacherPhoto} error={teacherErrors.photo} onError={(photo) => setTeacherErrors((previous) => ({ ...previous, photo }))} />
          </RegistrationSection>
        </RegistrationDialog>
      )}


      {/* 15. ADMIN PROFILE & SECURITY MODAL */}



      {activeModal === "adminAnnouncements" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-5">
              <div>
                <h3 className="text-lg font-bold text-gray-800">
                  <span className="prism-module-icon"><WorkspaceGlyph label="Announcements" /></span> Campus Notices & Events
                </h3>
                <p className="text-xs text-gray-500 mt-1">
                  Publish hackathons, sports events, seminars, fees, exams, holidays, circulars and important campus information.
                </p>
              </div>

              <CloseButton aria-label="Close"
                type="button"
                onClick={() => setActiveModal(null)}
                className="text-gray-400 hover:text-gray-700 text-xl"
              ></CloseButton>
            </div>

            <form onSubmit={handleSendAnnouncement} className="space-y-4">
              <div className="grid md:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">
                    Notice / Event Title
                  </label>
                  <input
                    required
                    minLength="2"
                    maxLength="160"
                    value={announcementForm.title}
                    onChange={(e) =>
                      setAnnouncementForm({
                        ...announcementForm,
                        title: e.target.value,
                      })
                    }
                    className="prism-field w-full border rounded-lg p-2.5 text-sm"
                    placeholder="e.g. Annual Coding Hackathon 2026"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">
                    Type
                  </label>
                  <select
                    value={announcementForm.type}
                    onChange={(e) =>
                      setAnnouncementForm({
                        ...announcementForm,
                        type: e.target.value,
                      })
                    }
                    className="prism-field w-full border rounded-lg p-2.5 text-sm bg-white"
                  >
                    <option>Announcement</option>
                    <option>Hackathon</option>
                    <option>Sports Event</option>
                    <option>Seminar</option>
                    <option>Workshop</option>
                    <option>Cultural Event</option>
                    <option>Exam</option>
                    <option>Fees</option>
                    <option>Holiday</option>
                    <option>Circular</option>
                    <option>Important Notice</option>
                    <option>Other</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">
                  Full Message
                </label>
                <textarea
                  required
                  minLength="2"
                  maxLength="5000"
                  rows="7"
                  value={announcementForm.message}
                  onChange={(e) =>
                    setAnnouncementForm({
                      ...announcementForm,
                      message: e.target.value,
                    })
                  }
                  className="prism-field w-full border rounded-lg p-2.5 text-sm resize-y"
                  placeholder="Write the complete notice. Long messages are supported."
                />
              </div>

              <div className="grid md:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">
                    Event Date <span className="text-gray-400">(optional)</span>
                  </label>
                  <input
                    type="date"
                    min={getTodayStr()}
                    value={announcementForm.eventDate}
                    onChange={(e) => {
                      const selectedDate = e.target.value;
                      if (selectedDate && selectedDate < getTodayStr()) {
                        alert("Past dates are not allowed. Please select today or a future date.");
                        setAnnouncementForm((prev) => ({ ...prev, eventDate: "" }));
                        return;
                      }
                      setAnnouncementForm((prev) => ({
                        ...prev,
                        eventDate: selectedDate,
                      }));
                    }}
                    className="prism-field w-full border rounded-lg p-2.5 text-sm"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">
                    Venue <span className="text-gray-400">(optional)</span>
                  </label>
                  <input
                    maxLength="200"
                    value={announcementForm.venue}
                    onChange={(e) =>
                      setAnnouncementForm({
                        ...announcementForm,
                        venue: e.target.value,
                      })
                    }
                    className="prism-field w-full border rounded-lg p-2.5 text-sm"
                    placeholder="Seminar Hall / College Ground"
                  />
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">
                    Start Time <span className="text-gray-400">(optional)</span>
                  </label>
                  <input
                    type="time"
                    value={announcementForm.startTime}
                    onChange={(e) =>
                      setAnnouncementForm({
                        ...announcementForm,
                        startTime: e.target.value,
                      })
                    }
                    className="prism-field w-full border rounded-lg p-2.5 text-sm"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">
                    End Time <span className="text-gray-400">(optional)</span>
                  </label>
                  <input
                    type="time"
                    value={announcementForm.endTime}
                    onChange={(e) =>
                      setAnnouncementForm({
                        ...announcementForm,
                        endTime: e.target.value,
                      })
                    }
                    className="prism-field w-full border rounded-lg p-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid md:grid-cols-3 gap-3">
                <div className="md:col-span-1">
                  <label className="text-xs font-semibold text-gray-600 block mb-1">
                    Audience
                  </label>
                  <select
                    value={announcementForm.audience}
                    onChange={(e) =>
                      setAnnouncementForm({
                        ...announcementForm,
                        audience: e.target.value,
                      })
                    }
                    className="prism-field w-full border rounded-lg p-2.5 text-sm bg-white"
                  >
                    <option value="students">Students only</option>
                    <option value="all">Students + Teachers</option>
                    <option value="teachers">Teachers only</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">
                    Course
                  </label>
                  <select
                    value={announcementForm.targetCourse}
                    onChange={(e) =>
                      setAnnouncementForm({
                        ...announcementForm,
                        targetCourse: e.target.value,
                      })
                    }
                    className="prism-field w-full border rounded-lg p-2.5 text-sm bg-white"
                  >
                    <option value="ALL">All Courses</option>
                    {courses.map((course) => (
                      <option key={course._id} value={course.courseName}>
                        {course.courseName} ({course.courseCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">
                    Semester
                  </label>
                  <select
                    value={announcementForm.targetSemester}
                    onChange={(e) =>
                      setAnnouncementForm({
                        ...announcementForm,
                        targetSemester: Number(e.target.value),
                      })
                    }
                    className="prism-field w-full border rounded-lg p-2.5 text-sm bg-white"
                  >
                    <option value={0}>All Semesters</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((semester) => (
                      <option key={semester} value={semester}>
                        Semester {semester}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-lg border border-orange-100 bg-orange-50 p-3">
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Photo / PDF Attachment{" "}
                  <span className="font-normal text-gray-400">(optional)</span>
                </label>

                <input
                  id="adminAnnouncementAttachment"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(e) =>
                    setAnnouncementFile(e.target.files?.[0] || null)
                  }
                  className="prism-field w-full text-xs"
                />

                <p className="text-[10px] text-gray-500 mt-1">
                  PDF / JPG / PNG / WEBP • max 10 MB
                </p>
              </div>

              <div className="rounded-xl bg-blue-50 border border-blue-100 p-3 text-xs text-blue-800">
                Publishing with an event date automatically adds that date to the student academic calendar and sends the notice through the notification bell.
              </div>

              <button
                type="submit"
                disabled={sendingAnnouncement}
                className="prism-control prism-primary w-full py-2.5 bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white rounded-lg font-semibold"
              >
                {sendingAnnouncement
                  ? "Publishing..."
                  : "Publish Notice & Notify 📢"}
              </button>
            </form>
          </div>
        </WorkspaceDialog>
      )}


      {activeModal === "courseTrackerManager" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-4xl w-full p-6 shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-800"><span className="prism-module-icon"><WorkspaceGlyph label="Courses" /></span> Course Tracker Manager</h3>
                <p className="text-xs text-gray-500">Organize syllabus units and publish them for faculty and students.</p>
              </div>
              <CloseButton aria-label="Close" onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
            </div>

            <div className="grid md:grid-cols-[1fr_auto] gap-3 mb-4">
              <select
                value={trackerSubjectId}
                onChange={async (e) => { setTrackerSubjectId(e.target.value); await loadCourseTracker(e.target.value); }}
                className="prism-field w-full border rounded-lg p-2 text-sm bg-white outline-none"
              >
                <option value="">-- Select Subject --</option>
                {courseTrackerSubjects.map((sub) => (
                  <option key={sub._id} value={sub._id}>{sub.subjectCode} - {sub.subjectName} (Sem {sub.semester})</option>
                ))}
              </select>
              <label className="flex items-center gap-2 border rounded-lg px-3 text-sm font-semibold">
                <input type="checkbox" checked={trackerPublished} onChange={(e) => setTrackerPublished(e.target.checked)} />
                Publish to students
              </label>
            </div>

            <div className="phase6-syllabus-admin"><strong>{trackerUnits.length} units</strong><span>{trackerUnits.reduce((total, unit) => total + unit.subUnits.length, 0)} topics</span><span>{trackerPublished ? "Published" : "Draft"}</span></div>
            <div className="phase6-admin-units overflow-y-auto flex-1 space-y-3 pr-1">
              {loadingTracker ? (
                <p className="prism-loading-line text-center text-gray-400 py-10">Loading tracker...</p>
              ) : trackerUnits.length === 0 ? (
                <div className="rounded-xl border border-dashed p-8 text-center text-gray-400">
                  No units yet. Click <b>Add Unit</b> to start.
                </div>
              ) : (
                trackerUnits.map((unit, unitIndex) => (
                  <div key={unitIndex} className="border rounded-xl p-4 bg-gray-50">
                    <div className="flex gap-2 items-center mb-3">
                      <span className="text-xs font-bold text-gray-500 w-12">Unit {unitIndex + 1}</span>
                      <input
                        value={unit.title}
                        onChange={(e) => updateTrackerUnitTitle(unitIndex, e.target.value)}
                        placeholder="e.g. Introduction to DBMS"
                        maxLength={150}
                        className="prism-field flex-1 border rounded-lg p-2 text-sm bg-white outline-none"
                      />
                      <button type="button" onClick={() => removeTrackerUnit(unitIndex)} className="prism-destructive prism-control text-xs bg-red-50 text-red-600 px-3 py-2 rounded-lg font-semibold">Remove</button>
                    </div>
                    <div className="space-y-2 ml-12">
                      {unit.subUnits.map((sub, subIndex) => (
                        <div key={subIndex} className="flex gap-2 items-center">
                          <span className="text-xs text-gray-400 w-12">{unitIndex + 1}.{subIndex + 1}</span>
                          <input
                            value={sub.title}
                            onChange={(e) => updateTrackerSubUnitTitle(unitIndex, subIndex, e.target.value)}
                            placeholder="Subunit topic"
                            maxLength={150}
                            className="prism-field flex-1 border rounded-lg p-2 text-sm bg-white outline-none"
                          />
                          <button aria-label="Remove sub-unit" type="button" onClick={() => removeTrackerSubUnit(unitIndex, subIndex)} className="text-xs text-red-500 px-2"><span className="prism-module-icon"><WorkspaceGlyph label="Close" /></span></button>
                        </div>
                      ))}
                      <button type="button" onClick={() => addTrackerSubUnit(unitIndex)} className="prism-control text-xs bg-blue-50 text-blue-700 px-3 py-1.5 rounded-lg font-semibold">+ Add Subunit</button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex justify-between gap-2 mt-4 pt-4 border-t">
              <button type="button" onClick={addTrackerUnit} className="prism-control bg-blue-50 hover:bg-blue-100 text-blue-700 px-4 py-2 rounded-lg text-sm font-bold">+ Add Unit</button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setActiveModal(null)} className="prism-secondary prism-control bg-gray-100 hover:bg-gray-200 px-4 py-2 rounded-lg text-sm font-semibold">Cancel</button>
                <button type="button" disabled={savingTracker} onClick={saveCourseTracker} className="prism-control prism-primary bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white px-5 py-2 rounded-lg text-sm font-bold">{savingTracker ? "Saving..." : "Save Tracker"}</button>
              </div>
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {activeModal === "adminProfile" && (
        <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="prism-surface bg-white rounded-xl max-w-md w-full p-6 shadow-2xl max-h-[94dvh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-800">Admin Profile Settings</h3>
                <p className="text-xs text-gray-500">Security verification required to save profile updates</p>
              </div>
              <CloseButton aria-label="Close" disabled={profileSaving} onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-gray-600 text-lg"></CloseButton>
            </div>
            {isEditingAdminProfile ? (
<form onSubmit={handleUpdateAdminProfile} className="space-y-3">                <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Admin ID</label>
                <input
                  disabled
                  value={user.id_no || ""}
                  className="prism-field w-full border rounded-lg p-2 text-sm bg-gray-100 text-gray-500 outline-none cursor-not-allowed"
                />
              </div>

              <div>
                <label htmlFor="admin-profile-name" className="text-xs font-semibold text-gray-600 block mb-1">
                  Full Name <span className="text-red-500">*</span>
                </label>
                <input
                  id="admin-profile-name"
                  required
                  minLength={2}
                  maxLength={100}
                  disabled={profileSaving}
                  type="text"
                  value={adminProfileForm.name}
                  onChange={(e) => setAdminProfileForm({ ...adminProfileForm, name: e.target.value })}
                  className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label htmlFor="admin-profile-email" className="text-xs font-semibold text-gray-600 block mb-1">
                  Email Address <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  id="admin-profile-email"
                  maxLength={160}
                  disabled={profileSaving}
                  type="email"
                  value={adminProfileForm.email}
                  onChange={(e) => {
                    setAdminProfileForm({ ...adminProfileForm, email: e.target.value });
                    setProfileEmailTarget("");
                    setProfileEmailCode("");
                  }}
                  className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              {profileEmailTarget && (
                <div className="space-y-1">
                  <label htmlFor="admin-profile-email-code" className="block text-xs font-semibold text-gray-600">Verification code</label>
                  <p role="status" className="text-xs text-gray-600">Enter the six-digit code sent to {profileEmailTarget}.</p>
                  <input id="admin-profile-email-code" required inputMode="numeric" autoComplete="one-time-code"
                    className="prism-field w-full rounded-lg border p-2 text-sm" value={profileEmailCode} disabled={profileSaving}
                    maxLength={6} pattern="[0-9]{6}" onChange={(e) => setProfileEmailCode(e.target.value.replace(/\D/g, ""))} />
                  <button type="button" className="prism-control text-xs underline" disabled={profileSaving}
                    onClick={(e) => handleUpdateAdminProfile(e, true)}>Request another code</button>
                </div>
              )}
              <button
  type="button"
  onClick={() => {
    if (showPasswordFields) {
      setAdminProfileForm((prev) => ({
        ...prev,
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      }));
    }

    setShowPasswordFields((prev) => !prev);
  }}
  className="prism-control w-full rounded-lg border border-blue-100 bg-blue-50 px-4 py-2.5 text-left text-sm font-semibold text-blue-700"
>
  {showPasswordFields
    ? "🔒 Hide Password Change"
    : "🔒 Change Password"}
</button>
{showPasswordFields && (
              <div className="pt-3 border-t space-y-2">
                <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">
                  
                  Password Verification <span className="text-red-500">*</span>
                </p>
                <div>
                  <label className="text-[11px] font-semibold text-gray-600 block mb-0.5">Current Password</label>
                  <input
                    required
                    type="password"
                    placeholder="Enter current password"
                    value={adminProfileForm.currentPassword}
                    onChange={(e) => setAdminProfileForm({ ...adminProfileForm, currentPassword: e.target.value })}
                    className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-gray-600 block mb-0.5">New Password</label>
                  <p id="admin-password-policy" className="mb-1 text-xs text-gray-600">Use at least 8 characters and at most 72 UTF-8 bytes, with uppercase, lowercase, a number and a special character.</p>
                  <input
                    type="password"
                    placeholder="Enter new password"
                    aria-describedby="admin-password-policy"
                    value={adminProfileForm.newPassword}
                    onChange={(e) => setAdminProfileForm({ ...adminProfileForm, newPassword: e.target.value })}
                    className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div>
  <label className="text-[11px] font-semibold text-gray-600 block mb-0.5">
    Confirm New Password
  </label>

  <input
    type="password"
    placeholder="Re-enter new password"
    value={adminProfileForm.confirmPassword}
    onChange={(e) =>
      setAdminProfileForm({
        ...adminProfileForm,
        confirmPassword: e.target.value,
      })
    }
    className="prism-field w-full border rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-orange-500"
  />
</div>
              </div>
)}
              <button
  type="button"
  disabled={profileSaving}
  onClick={() => {
    setAdminProfileForm((prev) => ({
      ...prev,
      name: user?.name || "",
      email: user?.email || "",
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    }));
    setIsEditingAdminProfile(false);
  }}
  className="prism-secondary prism-control w-full py-2.5 border border-gray-300 text-gray-700 rounded-lg text-sm font-semibold transition hover:bg-gray-50 mb-2"
>
  Cancel
</button>

              <button
                type="submit"
                disabled={profileSaving || (!!profileEmailTarget && profileEmailCode.length !== 6)}
                className="prism-control prism-primary w-full py-2.5 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-sm font-semibold transition mt-4 shadow"
              >
                {profileSaving ? "Saving…" : profileEmailTarget ? "Verify and save" : "Save Changes"}
              </button>
            </form>

) : (
  <div className="space-y-4 px-6 py-6">

    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
        Admin ID
      </p>
      <p className="mt-1 rounded-lg bg-gray-50 px-3 py-2 text-sm font-medium text-gray-800">
        {user?.id_no || "—"}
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
        Email Address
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
        {user?.role || "admin"}
      </p>
    </div>

    <button
      type="button"
      onClick={() => {
        setAdminProfileForm((prev) => ({
          ...prev,
          name: user?.name || "",
          email: user?.email || "",
          currentPassword: "",
          newPassword: "",
          confirmPassword: "",
        }));
        setShowPasswordFields(false);
        setProfileEmailTarget("");
        setProfileEmailCode("");
        setIsEditingAdminProfile(true);
      }}
      className="prism-control prism-primary w-full rounded-xl bg-orange-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-orange-700"
    >
      <span className="prism-module-icon"><WorkspaceGlyph label="Edit" /></span> Edit Profile
    </button>

  </div>
)}
          </div>
        </WorkspaceDialog>
      )}
      {activeModal === "feesManagement" && <WorkspaceDialog className="fixed inset-0 z-40 overflow-y-auto bg-slate-950/60 p-4 md:p-8"><div className="prism-surface mx-auto max-w-7xl rounded-2xl bg-white p-5 shadow-2xl"><AdminFeesPanel onClose={() => setActiveModal(null)} /></div></WorkspaceDialog>}
    </WorkspaceShell>
  );
}
