import AttendanceInsights from "./prism/AttendanceInsights";
import { campusDate, useCampusDate } from "./prism/campusDate";
import CloseButton from "./prism/CloseButton";
import { WorkspaceDialog, WorkspaceGlyph } from "./prism/Workspace";
import { csvCell } from "../utils/csvCell";
import { API_ORIGIN } from "../utils/apiOrigin";
import React, { useEffect, useMemo, useState } from "react";
import axios from "axios";
import AdminAttendanceCorrections from "./AdminAttendanceCorrections";

const downloadCsv = (rows) => {
  const header = ["Student Name", "Enrollment No", "Course", "Semester", "Division", "Subject Code", "Subject", "Total Lectures", "Present", "Absent", "Attendance %", "Required %", "Status"];
  const body = rows.map((r) => [r.studentName, r.enrollmentNo, r.course, r.semester, r.division, r.subjectCode, r.subjectName, r.totalLectures, r.attended, r.absent, r.percentage, r.requiredPercent, r.belowRequired ? "Below Required" : "Good"]);
  const blob = new Blob([[header, ...body].map((line) => line.map(csvCell).join(",")).join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "CampusCore_Admin_Attendance_Report.csv"; a.click(); URL.revokeObjectURL(url);
};

export default function AdminAttendanceReportPanel({ onClose, courses = [], subjects = [] }) {
  const [course, setCourse] = useState("ALL");
  const [semester, setSemester] = useState("ALL");
  const [division, setDivision] = useState("ALL");
  const [subjectId, setSubjectId] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const { key: today } = useCampusDate();
  const [selectedEndDate, setToDate] = useState("");
  const toDate = selectedEndDate || today;
  const [report, setReport] = useState(null);
  const [divisionOptions, setDivisionOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const token = localStorage.getItem("token");

  const visibleSubjects = useMemo(() => subjects.filter((s) => (semester === "ALL" || String(s.semester) === String(semester)) && (course === "ALL" || s.course?.courseName === course)), [subjects, semester, course]);

  useEffect(() => {
    const loadDivisions = async () => {
      if (course === "ALL" || semester === "ALL") { setDivisionOptions([]); return; }
      try {
        const res = await axios.get(`${API_ORIGIN}/api/divisions`, { headers: { Authorization: `Bearer ${token}` }, params: { course, semester } });
        setDivisionOptions(res.data || []);
        if (division !== "ALL" && !(res.data || []).some(d => d.name === division)) setDivision("ALL");
      } catch (e) { setDivisionOptions([]); }
    };
    loadDivisions();
  }, [course, semester]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadReport = async () => {
    const currentDay = campusDate().key;
    const endDate = selectedEndDate || currentDay;
    if (fromDate > currentDay || endDate > currentDay) return setError("Attendance report dates cannot be in the future.");
    if (fromDate && fromDate > endDate) return setError("From date cannot be after to date.");
    try {
      setLoading(true); setError("");
      const params = new URLSearchParams({ course, semester, division, subjectId });
      if (fromDate) params.set("fromDate", fromDate);
      params.set("toDate", endDate);
      const res = await axios.get(`${API_ORIGIN}/api/attendance-reports/admin?${params.toString()}`, { headers: { Authorization: `Bearer ${token}` } });
      setReport(res.data);
    } catch (err) { setError(err.response?.data?.message || "Failed to load admin attendance report."); } finally { setLoading(false); }
  };

  return (
    <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="prism-surface bg-white rounded-2xl max-w-7xl w-full p-4 sm:p-6 shadow-2xl max-h-[94dvh] overflow-y-auto">
        <div className="flex justify-between items-start gap-4 mb-4"><div><h3 className="text-xl font-bold text-gray-800"><span className="prism-module-icon"><WorkspaceGlyph label="Attendance" /></span> Attendance Control & Report</h3><p className="text-xs text-gray-500 mt-1">Filter attendance by course, semester, division and subject.</p></div><CloseButton type="button" onClick={onClose} aria-label="Close attendance report" className="text-gray-400 hover:text-gray-700 text-xl"></CloseButton></div>
        <AdminAttendanceCorrections subjects={subjects} token={token} onUpdated={report ? loadReport : undefined} />
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3 p-4 bg-gray-50 rounded-xl border mb-4">
          <select aria-label="Report course" value={course} onChange={(e) => { setCourse(e.target.value); setSubjectId("ALL"); }} className="prism-field border rounded-lg p-2 text-xs bg-white"><option value="ALL">All Courses</option>{courses.map((c) => <option key={c._id} value={c.courseName}>{c.courseName}</option>)}</select>
          <select aria-label="Report semester" value={semester} onChange={(e) => setSemester(e.target.value)} className="prism-field border rounded-lg p-2 text-xs bg-white"><option value="ALL">All Semesters</option>{[1,2,3,4,5,6,7,8].map((s) => <option key={s} value={s}>Sem {s}</option>)}</select>
          <select aria-label="Report division" value={division} onChange={(e) => setDivision(e.target.value)} className="prism-field border rounded-lg p-2 text-xs bg-white"><option value="ALL">All Divisions</option>{divisionOptions.map(d => <option key={d._id} value={d.name}>Division {d.name}</option>)}</select>
          <select aria-label="Report subject" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="prism-field border rounded-lg p-2 text-xs bg-white"><option value="ALL">All Subjects</option>{visibleSubjects.map((s) => <option key={s._id} value={s._id}>{s.subjectName} ({s.subjectCode})</option>)}</select>
          <input aria-label="Report start date" type="date" max={toDate < today ? toDate : today} value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="prism-field border rounded-lg p-2 text-xs bg-white" />
          <input aria-label="Report end date" type="date" min={fromDate || undefined} max={today} value={toDate} onChange={(e) => setToDate(e.target.value)} className="prism-field border rounded-lg p-2 text-xs bg-white" />
          <button type="button" onClick={loadReport} disabled={loading} className="prism-control prism-primary rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold disabled:opacity-50">{loading ? "Loading..." : "Generate"}</button>
        </div>
        {error && <div role="alert" className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}
        {!report ? <div className="flex-1 flex items-center justify-center text-sm text-gray-400">Choose filters and generate the report.</div> : (
          <>
          <AttendanceInsights report={report} />
          <div className="prism-table-scroll overflow-x-auto border rounded-xl">
            <div className="sticky top-0 z-10 bg-white border-b p-3 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-gray-600"><b>Required:</b> {report.minimumRequiredPercent}% &nbsp;•&nbsp; <b>Students:</b> {report.totals.students} &nbsp;•&nbsp; <b className="text-red-600">Below required:</b> {report.totals.belowRequired}</p><button type="button" onClick={() => downloadCsv(report.rows)} className="prism-tertiary prism-control px-3 py-2 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-semibold">Download CSV</button></div>
            <table className="prism-table w-full text-xs text-left"><thead className="bg-gray-100 text-gray-700 uppercase"><tr><th className="p-3">Student</th><th>Course</th><th>Sem</th><th>Div</th><th>Subject</th><th>Total</th><th>Present</th><th>Absent</th><th>Attendance</th><th>Status</th></tr></thead><tbody className="divide-y">
              {report.rows.map((row) => <tr key={`${row.subjectId}-${row.studentId}`} className={row.belowRequired ? "bg-red-50/70" : ""}><td className="p-3"><p className="font-semibold text-gray-800">{row.studentName}</p><p className="text-[10px] font-mono text-gray-500">{row.enrollmentNo}</p></td><td>{row.course}</td><td>{row.semester}</td><td>{row.division}</td><td><p className="font-semibold">{row.subjectName}</p><p className="text-[10px] text-gray-500">{row.subjectCode}</p></td><td>{row.totalLectures}</td><td className="text-green-700 font-semibold">{row.attended}</td><td className="text-red-700 font-semibold">{row.absent}</td><td className={`font-bold ${row.belowRequired ? "text-red-700" : "text-green-700"}`}>{Number(row.percentage || 0).toFixed(2)}%</td><td className={`font-bold ${row.belowRequired ? "text-red-700" : "text-green-700"}`}>{row.belowRequired ? "Below Required" : "Good"}</td></tr>)}
            </tbody></table>
          </div>
          </>
        )}
      </div>
    </WorkspaceDialog>
  );
}
