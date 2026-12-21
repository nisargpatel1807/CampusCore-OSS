import { useEffect, useId, useState } from "react";
import axios from "axios";
import { WorkspaceGlyph, WorkspacePanel } from "./Workspace";
import { attendancePoints, staffInsights, timetableRoomLabel } from "./workspaceData";
import { API_ORIGIN } from "../../utils/apiOrigin";
import { summarizeSyllabus } from "./SyllabusProgress";
import { useCampusDate } from "./campusDate";
import { useNavigate } from "react-router-dom";

const api = API_ORIGIN + "/api";
const titles = {
  admin: "Reports & Analytics", teacher: "Class Analytics",
  student: "My Performance", staff: "Service Insights",
};
const monthLabel = (key) => /^\d{4}-\d{2}$/.test(key)
  ? new Date(key + "-01T12:00:00Z").toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" })
  : key;

export function useWorkspaceData(endpoint, params) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({ loading: Boolean(endpoint) });
  const query = new URLSearchParams(params).toString();
  useEffect(() => {
    if (!endpoint) return;
    const controller = new AbortController();
    setState({ loading: true });
    axios.get(api + endpoint + (query ? "?" + query : ""), {
      headers: { Authorization: "Bearer " + localStorage.getItem("token") }, signal: controller.signal,
    }).then(({ data }) => {
      if (controller.signal.aborted) return;
      const isAdminChart = endpoint === "/admin/workspace-insights";
      if ((isAdminChart && (!Array.isArray(data?.monthly) || !Array.isArray(data?.categories))) || (endpoint === "/admin/workspace-activity" && !Array.isArray(data))) {
        setState({ error: "The server returned an unexpected analytics response." });
      } else setState({ data });
    }).catch((error) => {
      if (controller.signal.aborted) return;
      const status = error.response?.status;
      const denied = status === 401 || status === 403;
      setState({ denied, error: denied ? "Your current session cannot access this report." : status === 404 ? "The report is unavailable on the connected API." : "The report could not be loaded." });
    });
    return () => controller.abort();
  }, [endpoint, query, revision]);
  return { ...state, retry: () => setRevision((value) => value + 1) };
}

function SparkChart({ title, points, percent, controls }) {
  const id = useId();
  if (!points.length) return <div className="signature8-chart"><div className="workspace81-panel-heading"><h3><WorkspaceGlyph label="Reports" />{title}</h3>{controls}</div><p className="signature8-empty-note">No valid records in the selected period.</p></div>;
  const largestValue = Math.max(1, ...points.map(({ value }) => value));
  const step = percent ? 25 : Math.ceil(largestValue / 4);
  const maximum = percent ? 100 : step * Math.ceil(largestValue / step);
  const ticks = Array.from({ length: maximum / step + 1 }, (_, index) => index * step);
  const valueText = (value) => value.toLocaleString("en-IN") + (percent ? "%" : "");
  const coords = points.map(({ value }, i) => [50 + i * 432 / Math.max(1, points.length - 1), 134 - value / maximum * 112]);
  const line = coords.map((point) => point.join(",")).join(" ");
  return <div className="signature8-chart">
    <div className="workspace81-panel-heading"><h3><WorkspaceGlyph label="Reports" />{title}</h3>{controls}</div>
    <div className="signature8-chart-head workspace81-chart-caption"><small>{percent ? "Recorded attendance (%)" : "New records by month"}</small><strong>{valueText(points.at(-1).value)} <small>{monthLabel(points.at(-1).label)}</small></strong></div>
    <svg viewBox="0 0 520 165" role="group" aria-label={title}>
      <defs><linearGradient id={id} x2="0" y2="1"><stop stopColor="currentColor" stopOpacity=".29"/><stop offset="1" stopColor="currentColor" stopOpacity=".02"/></linearGradient></defs>
      {ticks.map((tick) => <g key={tick}>
        <path d={`M45 ${134 - tick / maximum * 112} H495`} stroke="#dce5ee" />
        <text x="39" y={138 - tick / maximum * 112} textAnchor="end">{valueText(tick)}</text>
      </g>)}
      {coords.length > 1 && <><polygon points={`${coords[0][0]},134 ${line} ${coords.at(-1)[0]},134`} fill={`url(#${id})`} />
        <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2.7" /></>}
      {points.map((point, i) => <g key={point.label}>
        <circle cx={coords[i][0]} cy={coords[i][1]} r="4.8" fill="white" stroke="currentColor" strokeWidth="2.5" tabIndex={0} aria-label={monthLabel(point.label) + ": " + valueText(point.value)}>
          <title>{monthLabel(point.label)}: {valueText(point.value)}{point.detail ? " · " + point.detail : ""}</title>
        </circle>
        {(points.length <= 6 || i % 2 === 0 || i === points.length - 1) && <text x={coords[i][0]} y="153" textAnchor="middle">{monthLabel(point.label)}</text>}
      </g>)}
    </svg>
    <details className="signature8-chart-data"><summary>View chart data</summary>
      <ul className="signature8-list">{points.map((point) => <li key={point.label}>
        <span>{monthLabel(point.label)}{point.detail && <small> · {point.detail}</small>}</span><strong>{valueText(point.value)}</strong>
      </li>)}</ul>
    </details>
  </div>;
}

function Breakdown({ title, rows, percent }) {
  const max = percent ? 100 : Math.max(1, ...rows.map((row) => row.value));
  return <div className="signature8-chart"><h3>{title}</h3>
    {!rows.length && <p className="signature8-empty-note">No records to show.</p>}
    {rows.map((row) => <div className="signature8-chart-row" key={row.label}>
      <span>{row.label}</span><progress aria-label={row.label} max={max} value={row.value}/><strong>{row.value}{percent ? "%" : ""}</strong>
    </div>)}
  </div>;
}

export function TimetablePreview({ onOpen }) {
  const { key: date } = useCampusDate();
  const { data, loading, error } = useWorkspaceData("/timetable/me/week", { date });
  const rows = (data?.week?.find((day) => day.date === date)?.entries || []).filter((entry) => entry.type !== "Break");
  return <section className="signature8-panel">
    <div className="signature8-chart-head"><h3><WorkspaceGlyph label="Timetable" /> Today’s timetable</h3>
      <button type="button" className="signature8-inline-action" onClick={onOpen}>View timetable</button>
    </div>
    {loading || error || !rows.length ? <p className="signature8-empty-note">{loading ? "Loading classes…" : error || "No classes scheduled today."}</p> :
      <ul className="signature8-list">{[...rows].sort((a, b) => String(a.startTime).localeCompare(String(b.startTime))).slice(0, 3).map((row, index) => <li key={row._id || index}>
        <span><strong>{row.subject?.subjectName || row.subjectName || row.title || "Class"}</strong><br/><small>{timetableRoomLabel(row)}</small></span>
        <small>{[row.startTime, row.endTime].filter(Boolean).join(" – ")}</small>
      </li>)}</ul>}
  </section>;
}

function ReportState({ title, state }) {
  return <div className="signature8-panel">
    <div className="workspace81-panel-heading"><h3>{title}</h3></div>
    <p role={state.error ? "alert" : "status"} className="signature8-empty-note">{state.error || "Loading report…"}</p>
    {state.error && !state.denied && <button type="button" className="signature8-inline-action" onClick={state.retry}>Retry</button>}
  </div>;
}

const donutColors = ["#be123c", "#7c3aed", "#0284c7", "#059669", "#c07608", "#0e7490", "#4f46e5"];
function CourseDonut({ rows }) {
  const [selectedCourse, setSelectedCourse] = useState("");
  const [allCourses, setAllCourses] = useState(false);
  const details = useWorkspaceData(selectedCourse ? "/admin/workspace-course-detail" : null, { course: selectedCourse });
  const total = rows.reduce((sum, item) => sum + item.value, 0);
  let distance = 0;
  const segments = rows.map((item, index) => {
    const size = total ? 100 * item.value / total : 0;
    const segment = { ...item, size, offset: distance, color: donutColors[index % donutColors.length] };
    distance += size;
    return segment;
  });
  const percentage = (size) => size.toLocaleString("en-IN", { maximumFractionDigits: 1 }) + "%";
  return <section className="signature8-chart">
    <div className="workspace81-panel-heading"><h3><WorkspaceGlyph label="Courses" /> Course distribution</h3>{total > 0 && <button type="button" className="signature8-inline-action" onClick={() => setAllCourses(true)}>View details</button>}</div>
    {!total ? <p className="signature8-empty-note">No student records are available for course distribution.</p> :
      <div className="workspace81-donut-layout">
        <svg viewBox="0 0 120 120" role="group" aria-label={total + " student records grouped by course"}>
          <circle cx="60" cy="60" r="47" fill="none" stroke="#edf1f6" strokeWidth="17" />
          <g transform="rotate(-90 60 60)">{segments.map((segment) => <circle
            key={segment.label} role="button" tabIndex={0} aria-label={"Open " + segment.label + " course details"} onClick={() => setSelectedCourse(segment.label)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedCourse(segment.label); } }} cx="60" cy="60" r="47" fill="none" stroke={segment.color} strokeWidth="17" pathLength="100"
            strokeDasharray={Math.max(segment.size - (segments.length > 1 ? 0.75 : 0), 0.02) + " 100"} strokeDashoffset={-segment.offset}>
            <title>{segment.label + " · " + segment.value + " (" + percentage(segment.size) + ")"}</title>
          </circle>)}</g>
          <text className="workspace81-donut-total" x="60" y="60" textAnchor="middle">{total.toLocaleString("en-IN")}</text>
          <text className="workspace81-donut-caption" x="60" y="75" textAnchor="middle">Students</text>
        </svg>
        <ul aria-label="Count and share by degree course">{segments.map((segment) => <li key={segment.label}>
          <span style={{ background: segment.color }} aria-hidden="true"/><button type="button" className="workspace82-course-legend" title={segment.label} aria-label={"Open " + segment.label + " course details"} onClick={() => setSelectedCourse(segment.label)}>{segment.code || segment.label}</button>
          <span>{segment.value} · {percentage(segment.size)}</span>
        </li>)}</ul>
      </div>}
    {(allCourses || selectedCourse) && <WorkspacePanel portal wide title={selectedCourse || "Course distribution details"} onClose={() => { setAllCourses(false); setSelectedCourse(""); }}>
      {selectedCourse ? <>
        {allCourses && <button type="button" className="signature8-inline-action" onClick={() => setSelectedCourse("")}>Back to distribution</button>}
        {details.loading || details.error ? <ReportState title="Course details" state={details}/> : details.data && <>
          <p>{details.data.code && details.data.code + " · "}{details.data.total} enrolled students</p>
          <div className="workspace82-card-grid"><Breakdown title="By semester" rows={details.data.semesters}/><Breakdown title="By division" rows={details.data.divisions}/></div>
          <h3>Student directory</h3><p className="workspace82-meta">Showing up to 50 students in this course.</p>
          <ul className="signature8-list">{details.data.students.map((student) => <li key={student.id}><span>{student.name} · {student.enrollment}</span><span>Sem {student.semester || "—"} · {student.division || "Unassigned"}</span></li>)}</ul>
        </>}
      </> : <ul className="signature8-list">{rows.map((row) => <li key={row.label}><button type="button" className="signature8-inline-action" onClick={() => setSelectedCourse(row.label)}>{row.code && row.code + " · "}{row.label}</button><strong>{row.value}</strong></li>)}</ul>}
    </WorkspacePanel>}
  </section>;
}

const activityDate = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
function ActivityRows({ items, onChoose }) {
  return <ul className="workspace81-activity-list">{items.map((item) => <li key={item.id}>
    <WorkspaceGlyph label={item.type || "Notifications"} />
    <div>{item.link?.startsWith("/admin/dashboard?") ? <button className="workspace81-activity-link" type="button" onClick={() => onChoose(item.link)}>{item.title}</button> : <strong>{item.title}</strong>}
      {item.context && <small>{item.context}</small>}</div>
    <time dateTime={item.createdAt}>{activityDate.format(new Date(item.createdAt))}</time>
  </li>)}</ul>;
}

function AdminActivity() {
  const [limit, setLimit] = useState(20);
  const activity = useWorkspaceData("/admin/workspace-activity", { limit });
  const [expanded, setExpanded] = useState(false);
  const navigate = useNavigate();
  const choose = (link) => { setExpanded(false); navigate(link); };
  if ((activity.loading || activity.error) && !expanded) return <div className="workspace81-activity"><ReportState title="Recent activities" state={activity}/></div>;
  const items = activity.data || [];
  return <section className="signature8-panel workspace81-activity">
    <div className="workspace81-panel-heading"><h3><WorkspaceGlyph label="Calendar" /> Recent activities</h3>
      {items.length > 0 && <button type="button" className="signature8-inline-action" onClick={() => setExpanded(true)}>View all</button>}
    </div>
    {items.length ? <ActivityRows items={items.slice(0, 10)} onChoose={choose}/> : <p className="signature8-empty-note">No recorded activity is available yet.</p>}
    {expanded && <WorkspacePanel title="Recent activities" onClose={() => setExpanded(false)}>{activity.loading || activity.error ? <ReportState title="Recent activities" state={activity}/> : <ActivityRows items={items} onChoose={choose}/>}{items.length >= limit && limit < 100 && <button type="button" className="signature8-inline-action" onClick={() => setLimit(limit + 20)}>Load more activity</button>}</WorkspacePanel>}
  </section>;
}

function syllabusRows(data) {
  return (Array.isArray(data) ? data : []).flatMap(({ subject, units, completedSubUnits }) => {
    if (!subject) return [];
    const { total, done } = summarizeSyllabus({ units, completedSubUnits });
    if (!total) return [];
    return [{ label: subject.subjectName || subject.subjectCode, value: Math.round(100 * done / total) }];
  });
}

function StudentSyllabus({ onOpen, state }) {
  if (state.loading || state.error) return <ReportState title="Course progress" state={state}/>;
  return <div className="signature8-panel workspace81-student-progress">
    <div className="workspace81-panel-heading"><h3><WorkspaceGlyph label="Course" /> Course progress</h3>
      <button type="button" className="signature8-inline-action" onClick={onOpen}>View tracker</button></div>
    <Breakdown title="Published syllabus" rows={syllabusRows(state.data).slice(0, 4)} percent/>
  </div>;
}

function StudentOutcomes({ tasks = [], marks, trackers }) {
  const quizzes = useWorkspaceData("/student/quizzes");
  const quizRows = (Array.isArray(quizzes.data) ? quizzes.data : []).filter(({ hasAttempted, attemptData }) => hasAttempted && attemptData?.totalQuestions > 0)
    .map(({ title, attemptData }) => ({ label: title, value: Math.round(100 * attemptData.score / attemptData.totalQuestions) }));
  const resultRows = (marks.data?.semesters || []).filter(({ maxMarks }) => maxMarks > 0)
    .map(({ semester, percentage }) => ({ label: "Semester " + semester, value: percentage }));
  const progressRows = syllabusRows(trackers.data);
  return <div className="signature8-performance">
    <div className="signature8-panel"><h3>Assignments</h3><p className="signature8-empty-note">{tasks.length} pending {tasks.length === 1 ? "assignment" : "assignments"}</p></div>
    {[
      ["Quiz scores", quizzes, quizRows], ["Published results", marks, resultRows], ["Faculty-reported syllabus progress", trackers, progressRows],
    ].map(([title, state, rows]) => state.error || state.loading ?
      <p key={title} className="signature8-empty-note" role="status">{title} · {state.error || "Loading…"}</p>
      : <Breakdown key={title} title={title} rows={rows} percent />)}
  </div>;
}

function completeKnownMonths(points) {
  const values = new Map(points.map((point) => [point.label, point]));
  const date = new Date(points[0].label + "-01T12:00:00Z");
  const last = points.at(-1).label;
  const complete = [];
  for (let label = points[0].label; label <= last; date.setUTCMonth(date.getUTCMonth() + 1), label = date.toISOString().slice(0, 7)) {
    complete.push(values.get(label) || { label, value: 0 });
  }
  return complete;
}

export default function WorkspaceInsights({ role, expanded, onOpen, onClose, subjects = [], tickets = [], onTimetable, tasks, onTasks, onSubmitTask, onProgress, publishedResults, subjectsPreview, hideTimetable = false }) {
  const [months, setMonths] = useState(6);
  const [subjectId, setSubjectId] = useState("");
  const date = useCampusDate();
  const attendance = role === "teacher" || role === "student";
  const endpoint = attendance ? "/attendance-reports/" + role : role === "admin" ? "/admin/workspace-insights" : null;
  const report = useWorkspaceData(role === "student" && !expanded ? null : endpoint, attendance && subjectId ? { subjectId } : {});
  const { data, loading, error } = report;
  const trackers = useWorkspaceData(role === "student" ? "/student/course-tracker" : null);
  const local = role === "staff" ? staffInsights(tickets) : null;
  const points = attendance ? attendancePoints(data?.monthly || []) : (local || data)?.monthly || [];
  const rows = attendance ? (data?.subjects || []).filter((row) => row.totalLectures > 0)
    .map((row) => ({ label: row.subjectCode || row.subjectName, value: Math.round(row.percentage ?? row.attendancePercent ?? 100 * row.attended / row.totalLectures) })) : (local || data)?.categories || [];
  const trendTitle = attendance ? "Attendance trend" : role === "admin" ? "Enrollment trend" : "Assigned ticket intake";
  const breakdownTitle = attendance ? "Attendance by subject" : role === "admin" ? "Students by degree course" : "Requests by category";
  const start = new Date(date.key.slice(0, 7) + "-01T12:00:00Z");
  start.setUTCMonth(start.getUTCMonth() - months + 1);
  const knownPoints = role === "admin" && points.length > 1 ? completeKnownMonths(points) : points;
  const filtered = knownPoints.filter((point) => point.label >= start.toISOString().slice(0, 7) && point.label <= date.key.slice(0, 7));
  const periodPicker = <label className="workspace81-chart-options"><span className="sr-only">Enrollment or attendance range</span>
    <select value={months} onChange={(event) => setMonths(Number(event.target.value))}><option value="3">Last 3 months</option><option value="6">Last 6 months</option><option value="12">Last 12 months</option></select></label>;
  const plot = loading || error ? <ReportState title={trendTitle} state={report}/> :
    <SparkChart title={trendTitle} points={filtered} percent={attendance} controls={periodPicker}/>;
  const upcoming = [...(tasks || [])].sort((a, b) => (Date.parse(a.dueDate) || Infinity) - (Date.parse(b.dueDate) || Infinity)).slice(0, 3);
  return <>
    <section className="workspace81-dashboard-grid" data-role={role} aria-label={titles[role]}>
      {role === "admin" && <>{plot}{loading || error ? <ReportState title="Course distribution" state={report}/> : <CourseDonut rows={rows}/>}<AdminActivity/></>}
      {role === "teacher" && <>{!hideTimetable && <TimetablePreview onOpen={onTimetable}/>} {plot}</>}
      {role === "student" && <><TimetablePreview onOpen={onTimetable}/><div className="workspace82-subject-preview">{subjectsPreview}</div>
        <div className="signature8-panel workspace81-student-tasks">
          <div className="workspace81-panel-heading"><h3><WorkspaceGlyph label="Assignments" /> Assignments & deadlines</h3><button type="button" className="signature8-inline-action" onClick={onTasks}>View all</button></div>
          {upcoming.length ? <ul className="signature8-list">{upcoming.map((task) => <li key={task._id}>
            <span><strong>{task.title}</strong><br/><small>{[task.subject?.subjectName,task.subject?.subjectCode].filter(Boolean).join(" · ")}</small><br/>{task.dueDate ? <time dateTime={task.dueDate}>{activityDate.format(new Date(task.dueDate))}</time> : <small>No deadline</small>} <strong className={task.dueDate && Date.parse(task.dueDate) < Date.now() ? "text-red-700" : "text-amber-800"}>{task.dueDate && Date.parse(task.dueDate) < Date.now() ? "Overdue" : "Pending"}</strong></span>
            <button type="button" className="signature8-inline-action" onClick={() => onSubmitTask(task)}>Turn in</button>
          </li>)}</ul> : <p className="signature8-empty-note">No assignments are pending.</p>}
        </div><StudentSyllabus onOpen={onProgress} state={trackers}/><div id="workspace81-student-notices"/></>}
    </section>
    {expanded && <WorkspacePanel title={titles[role]} onClose={onClose}>
      <p className="signature8-empty-note">{attendance ? "Percentages divide present marks by all recorded marks in your authorized subjects." : role === "admin" ? "Monthly registrations count current student records by their recorded creation date. Course totals include inactive and unassigned student records." : "Includes tickets currently assigned to your staff account."}</p>
      <div className="signature8-options">
        {subjects.length > 0 && <label>Subject <select value={subjectId} onChange={(event) => setSubjectId(event.target.value)}><option value="">All subjects</option>
          {subjects.map((subject) => <option value={subject._id} key={subject._id}>{subject.subjectName}</option>)}
        </select></label>}
      </div>
      {plot}
      {!loading && !error && (role === "admin" ? <CourseDonut rows={rows}/> : <Breakdown title={breakdownTitle} rows={rows} percent={attendance}/>)}
      {role === "admin" && data?.departments && <Breakdown title="Students by department" rows={data.departments}/>}
      {local && <><Breakdown title="Requests by status" rows={local.statuses}/><p className="signature8-empty-note">
        {local.averageHours == null ? "Verified resolution durations are unavailable." : "Average time from acceptance to verified completion: " + local.averageHours + " hours (" + local.timedCount + " requests)."}
      </p></>}
      {role === "student" && <StudentOutcomes tasks={tasks} marks={publishedResults} trackers={trackers} />}
      {attendance && onTasks && <button type="button" className="signature8-inline-action mt-2" onClick={() => { onClose(); requestAnimationFrame(onTasks); }}>Open assignments</button>}
    </WorkspacePanel>}
  </>;
}
