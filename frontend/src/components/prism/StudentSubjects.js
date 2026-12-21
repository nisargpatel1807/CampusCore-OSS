import { useState } from "react";
import { WorkspaceGlyph, WorkspacePanel, WorkspaceProgress } from "./Workspace";
import { useWorkspaceData } from "./WorkspaceInsights";
import SyllabusProgress, { summarizeSyllabus } from "./SyllabusProgress";
import CourseworkDownload from "../CourseworkDownload";

const tabs = ["Overview", "Study Materials", "Assignments", "Quizzes", "Course Progress", "Attendance"];
const idOf = (item) => String(item?.subject?._id || item?.subject || "");
const formatTime = (value) => value ? new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "No deadline";
const quizState = (quiz) => quiz.hasAttempted ? "Completed" : quiz.isExpired ? "Closed" : quiz.isNotOpen ? "Upcoming" : "Available";

const formatAttendanceDay = (value) => new Date(value).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

function RecordList({ items, label, render }) {
  return items.length ? <ul className="signature8-list">{items.map((item) => <li key={item._id || item.id}>{render(item)}</li>)}</ul>
    : <p className="signature8-empty-note">{label}</p>;
}

export function SubjectPreview({ subjects = [], onOpen }) {
  return <section className="signature8-panel">
    <div className="workspace81-panel-heading"><h3><WorkspaceGlyph label="Course"/> My Subjects</h3>
      <button type="button" className="signature8-inline-action" onClick={() => onOpen()}>View subjects</button></div>
    <div className="workspace82-card-grid">{subjects.slice(0, 4).map((subject) => <button type="button" className="workspace82-subject-card" key={subject._id} onClick={() => onOpen(subject._id)}>
      <small>{subject.subjectCode}</small><strong>{subject.subjectName}</strong><small>{subject.teacher?.name || "Faculty unassigned"}</small>
    </button>)}</div>
    {!subjects.length && <p className="signature8-empty-note">No subjects match your current enrollment.</p>}
  </section>;
}

export default function StudentSubjects({ data, quizzes = [], subjectId, setSubjectId, initialTab, onClose, onSubmit, onQuiz }) {
  const [filter, setFilter] = useState("");
  const [tab, setTab] = useState(() => Math.max(0, tabs.indexOf(initialTab)));
  const trackers = useWorkspaceData("/student/course-tracker");
  const subjects = data.mySubjects || [];
  const subject = subjects.find((item) => String(item._id) === String(subjectId));
  const details = useWorkspaceData(subject ? "/student/subjects/" + encodeURIComponent(subject._id) + "/workspace" : null);
  const trackerList = Array.isArray(trackers.data) ? trackers.data : [];
  const progressFor = (id) => {
    const tracker = trackerList.find((item) => idOf(item) === String(id));
    return tracker ? { tracker, ...summarizeSyllabus(tracker) } : null;
  };
  const choose = (id) => { setTab(0); setSubjectId(id); };
  const rows = subjects.filter((item) => [item.subjectName, item.subjectCode, item.teacher?.name].filter(Boolean).join(" ").toLowerCase().includes(filter.trim().toLowerCase()));
  const course = subject?.course?.courseName || data.studentInfo?.course;
  const progress = subject && progressFor(subject._id);
  const scoped = (items = []) => items.filter((item) => idOf(item) === String(subject?._id));
  const materials = scoped(data.materials);
  const classQuizzes = scoped(quizzes);
  const attendance = details.data?.attendance || [];
  const present = attendance.filter((item) => item.status === "present").length;
  const assignmentRows = details.data?.assignments || [];
  const assignmentState = (item) => item.submission?.evaluation?.evaluatedAt ? "Evaluated" : item.submission ? "Submitted" : item.dueDate && Date.parse(item.dueDate) < Date.now() ? "Overdue" : "Pending";

  return <WorkspacePanel portal wide title={subject ? subject.subjectName : "My Subjects"} onClose={onClose}>
    {!subject ? <>
      <p className="workspace82-meta">{[data.studentInfo?.course, data.studentInfo?.semester && "Semester " + data.studentInfo.semester, data.studentInfo?.division && "Division " + data.studentInfo.division].filter(Boolean).join(" · ")}</p>
      <label>Search subjects<input type="search" className="prism-field" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Subject name, code or faculty"/></label>
      <div className="workspace82-card-grid">{rows.map((item) => {
        const info = progressFor(item._id);
        const count = (records = []) => records.filter((record) => idOf(record) === String(item._id)).length;
        return <button type="button" key={item._id} id={"search-subject-" + item._id} className="workspace82-subject-card" onClick={() => choose(item._id)}>
          <small>{item.subjectCode} · Semester {item.semester}</small><strong>{item.subjectName}</strong><span>{item.teacher?.name || "Faculty unassigned"}</span>
          <small>{count(data.pendingAssignments)} pending · {count(quizzes.filter((quiz) => quizState(quiz) === "Available"))} available quizzes · {count(data.materials)} materials</small>
          {info?.total ? <WorkspaceProgress value={Math.round(100 * info.done / info.total)} label={item.subjectName + " progress"}/> : <small>Syllabus progress unavailable</small>}
        </button>;
      })}</div>
      {!rows.length && <p className="signature8-empty-note">No subjects match this view.</p>}
    </> : <>
      <nav aria-label="Subject breadcrumbs"><button type="button" className="signature8-inline-action" onClick={() => choose("")}>Back to My Subjects</button> <span>{subject.subjectCode}</span></nav>
      <div className="workspace82-tablist" role="tablist" aria-label="Subject sections" onKeyDown={(event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (tab + tabs.length + (event.key === "ArrowRight" ? 1 : -1)) % tabs.length;
        setTab(next);
        event.currentTarget.querySelectorAll("button")[next]?.focus();
      }}>{tabs.map((name, index) => <button type="button" key={name} id={"subject-tab-" + index} role="tab" aria-selected={tab === index} aria-controls="subject-content" tabIndex={tab === index ? 0 : -1} className="signature8-inline-action" onClick={() => setTab(index)}>{name}</button>)}</div>
      <section className="workspace82-tab-content" id="subject-content" role="tabpanel" tabIndex={0} aria-labelledby={"subject-tab-" + tab}>
        {tab === 0 && <><p>{course} · Semester {subject.semester}{data.studentInfo?.division && " · Division " + data.studentInfo.division}</p><p>{subject.teacher?.name || "Faculty unassigned"}</p>
          <p>{progress?.total ? progress.done + " of " + progress.total + " topics complete" : "No syllabus progress published."}</p>
          <p>{scoped(data.pendingAssignments).length} pending assignments · {classQuizzes.filter((quiz) => !quiz.hasAttempted && !quiz.isExpired).length} active or upcoming quizzes</p></>}
        {tab === 1 && <RecordList items={materials} label="No materials have been published." render={(item) => <><div><strong>{item.title}</strong><br/><small>{item.uploadedBy?.name} · {formatTime(item.createdAt)}</small></div>{item.fileUrl && <CourseworkDownload fileUrl={item.fileUrl} className="signature8-inline-action">Download</CourseworkDownload>}</>}/>}
        {(tab === 2 || tab === 5) && (details.loading || details.error) && <p role="status">{details.error || "Loading subject records…"} {details.error && <button type="button" className="signature8-inline-action" onClick={details.retry}>Retry</button>}</p>}
        {tab === 2 && !details.error && !details.loading && <RecordList items={assignmentRows} label="No assignments have been published." render={(item) => <><div><strong>{item.title}</strong><br/><small>{formatTime(item.dueDate)} · {assignmentState(item)}</small>{item.submission?.evaluation?.evaluatedAt && <p>Marks {item.submission.evaluation.marks} / {item.submission.evaluation.maxMarks}{item.submission.evaluation.feedback && <><br />{item.submission.evaluation.feedback}</>}</p>}{item.fileUrl && <p><CourseworkDownload fileUrl={item.fileUrl}>Download assignment</CourseworkDownload></p>}</div>{!item.submission && <button type="button" className="signature8-inline-action" onClick={() => onSubmit({ ...item, subject })}>Turn in</button>}</>}/>}
        {tab === 3 && <RecordList items={classQuizzes} label="No quizzes have been published." render={(item) => <><div><strong>{item.title}</strong><br/><small>{quizState(item)} · {formatTime(item.openDate)}{item.hasAttempted && item.attemptData && " · Score " + item.attemptData.score + "/" + item.attemptData.totalQuestions}</small></div>{quizState(item) === "Available" && <button type="button" className="signature8-inline-action" onClick={() => onQuiz(item)}>{item.hasInProgress ? "Resume quiz" : "Start quiz"}</button>}</>}/>}
        {tab === 4 && (progress ? <SyllabusProgress trackers={[progress.tracker]}/> : <p>{trackers.error || "No syllabus has been published."}</p>)}
        {tab === 5 && !details.error && !details.loading && <>{attendance.length > 0 && <p>{present} present of {attendance.length} recorded · {Math.round(100 * present / attendance.length)}%</p>}
          <RecordList items={attendance} label="No attendance records for this subject." render={(item) => <><time dateTime={item.date}>{formatAttendanceDay(item.date)}</time><strong>{item.status === "present" ? "Present" : "Absent"}</strong></>}/></>}
      </section>
    </>}
  </WorkspacePanel>;
}
