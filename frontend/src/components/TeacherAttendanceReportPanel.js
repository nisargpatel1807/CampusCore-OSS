import AttendanceInsights from "./prism/AttendanceInsights";
import CloseButton from "./prism/CloseButton";
import { WorkspaceDialog, WorkspaceGlyph } from "./prism/Workspace";
import { useCampusDate } from "./prism/campusDate";
import { csvCell } from "../utils/csvCell";
import { API_ORIGIN } from "../utils/apiOrigin";
import React, { useState } from "react";
import axios from "axios";

const formatPercent = (value) => `${Number(value || 0).toFixed(2).replace(/\.00$/, "")}%`;

const downloadCsv = (rows, filename) => {
  const header = ["Student Name", "Enrollment No", "Course", "Semester", "Division", "Subject Code", "Subject", "Total Lectures", "Present", "Absent", "Attendance %", "Required %", "Status"];
  const body = rows.map((row) => [row.studentName, row.enrollmentNo, row.course, row.semester, row.division, row.subjectCode, row.subjectName, row.totalLectures, row.attended, row.absent, row.percentage, row.requiredPercent, row.belowRequired ? "Below Required" : "Good"]);
  const csv = [header, ...body].map((line) => line.map(csvCell).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

export default function TeacherAttendanceReportPanel({ onClose, subjects = [] }) {
  const { key: today } = useCampusDate();
  const [course, setCourse] = useState("");
  const [subjectId, setSubjectId] = useState("ALL");
  const [division, setDivision] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [selectedEndDate, setToDate] = useState("");
  const toDate = selectedEndDate || today;
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const token = localStorage.getItem("token");

  const courses = [...new Set(subjects.map((subject) => subject.course?.courseName).filter(Boolean))].sort();
  const courseSubjects = course ? subjects.filter((subject) => subject.course?.courseName === course) : subjects;
  const selectedSubjects = subjectId === "ALL" ? courseSubjects : courseSubjects.filter((subject) => subject._id === subjectId);
  const divisions = ["ALL", ...new Set(selectedSubjects.flatMap((subject) => subject.divisions || []).filter(Boolean))];

  const loadReport = async () => {
    if (loading) return;
    if (fromDate > today || toDate > today) return setError("Attendance report dates cannot be in the future.");
    if (fromDate && fromDate > toDate) return setError("From date cannot be after to date.");
    if (!divisions.includes(division)) return setError("Select an allocated division.");
    try {
      setError("");
      setLoading(true);
      const params = new URLSearchParams();
      if (course) params.set("course", course);
      if (subjectId !== "ALL") params.set("subjectId", subjectId);
      if (division !== "ALL") params.set("division", division);
      if (fromDate) params.set("fromDate", fromDate);
      params.set("toDate", toDate);
      const res = await axios.get(`${API_ORIGIN}/api/attendance-reports/teacher?${params.toString()}`, { headers: { Authorization: `Bearer ${token}` } });
      setReport(res.data);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load attendance report.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="prism-surface bg-white rounded-2xl max-w-7xl w-full p-4 sm:p-6 shadow-2xl max-h-[94dvh] overflow-y-auto">
        <div className="flex justify-between items-start gap-4 mb-4">
          <div><h3 className="text-xl font-bold text-gray-800"><span className="prism-module-icon"><WorkspaceGlyph label="Reports" /></span> Attendance Report</h3><p className="text-xs text-gray-500 mt-1">Filter students by subject, division and date range. Students below the required percentage are highlighted red.</p></div>
          <CloseButton type="button" onClick={onClose} aria-label="Close attendance report" className="text-gray-400 hover:text-gray-700 text-xl"></CloseButton>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-6 gap-2 p-3 bg-gray-50 rounded-xl border mb-4">
          <select aria-label="Report course" value={course} onChange={(e) => { setCourse(e.target.value); setSubjectId("ALL"); setDivision("ALL"); }} className="prism-field border rounded-lg p-2 text-xs bg-white"><option value="">All My Courses</option>{courses.map((name) => <option key={name}>{name}</option>)}</select>
          <select aria-label="Report subject" value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setDivision("ALL"); }} className="prism-field border rounded-lg p-2 text-xs bg-white"><option value="ALL">All My Subjects</option>{courseSubjects.map((s) => <option key={s._id} value={s._id}>{s.subjectName} ({s.subjectCode})</option>)}</select>
          <select aria-label="Report division" value={division} onChange={(e) => setDivision(e.target.value)} className="prism-field border rounded-lg p-2 text-xs bg-white">{divisions.map((d) => <option key={d} value={d}>{d === "ALL" ? "All Divisions" : `Division ${d}`}</option>)}</select>
          <input aria-label="Report start date" type="date" max={toDate < today ? toDate : today} value={fromDate} onChange={(e) => { setFromDate(e.target.value); setError(""); }} className="prism-field border rounded-lg p-2 text-xs bg-white" />
          <input aria-label="Report end date" type="date" min={fromDate || undefined} max={today} value={toDate} onChange={(e) => { setToDate(e.target.value); setError(""); }} className="prism-field border rounded-lg p-2 text-xs bg-white" />
          <button type="button" onClick={loadReport} disabled={loading} className="prism-control prism-primary rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold disabled:opacity-50">{loading ? "Loading..." : "Generate Report"}</button>
        </div>

        {error && <div role="alert" className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}
        {!report ? <div className="flex-1 flex items-center justify-center text-sm text-gray-400">Select filters and click Generate Report.</div> : (
          <>
          <AttendanceInsights report={report} />
          <div className="prism-table-scroll overflow-x-auto border rounded-xl">
            <div className="sticky top-0 z-10 bg-white border-b p-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-gray-600"><span className="font-bold">Required:</span> {report.minimumRequiredPercent}% &nbsp;•&nbsp; <span className="font-bold text-red-600">Below required:</span> {report.rows.filter((r) => r.belowRequired).length}</p>
              <button type="button" onClick={() => downloadCsv(report.rows, "CampusCore_Attendance_Report.csv")} className="prism-tertiary prism-control px-3 py-2 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-semibold">Download CSV</button>
            </div>
            <table className="prism-table w-full text-xs text-left">
              <thead className="bg-gray-100 text-gray-700 uppercase"><tr><th className="p-3">Student</th><th>Course</th><th>Sem</th><th>Div</th><th>Subject</th><th>Total</th><th>Present</th><th>Absent</th><th>Attendance</th><th>Required</th></tr></thead>
              <tbody className="divide-y">
                {report.rows.map((row) => <tr key={`${row.subjectId}-${row.studentId}`} className={row.belowRequired ? "bg-red-50/70" : ""}>
                  <td className="p-3"><p className="font-semibold text-gray-800">{row.studentName}</p><p className="font-mono text-[10px] text-gray-500">{row.enrollmentNo}</p></td>
                  <td>{row.course}</td><td>{row.semester}</td><td>{row.division}</td><td><p className="font-semibold">{row.subjectName}</p><p className="text-[10px] text-gray-500">{row.subjectCode}</p></td>
                  <td>{row.totalLectures}</td><td className="text-green-700 font-semibold">{row.attended}</td><td className="text-red-700 font-semibold">{row.absent}</td><td><span className={`font-bold ${row.belowRequired ? "text-red-700" : "text-green-700"}`}>{formatPercent(row.percentage)}</span></td><td>{row.requiredPercent}%</td>
                </tr>)}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
    </WorkspaceDialog>
  );
}
