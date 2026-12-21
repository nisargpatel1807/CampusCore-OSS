import { WorkspaceGlyph, WorkspaceProgress } from "./Workspace";

const percentage = (done, total) => total ? Math.round(done / total * 100) : 0;

export function summarizeSyllabus(tracker, draft) {
  const completed = new Set(draft ?? tracker.completedSubUnits ?? []);
  const units = (tracker.units || []).map((unit, index) => {
    const topics = (unit.subUnits || []).map((topic, topicIndex) => ({
      ...topic, key: index + "-" + topicIndex, done: completed.has(index + "-" + topicIndex),
    }));
    return { ...unit, topics, done: topics.filter((topic) => topic.done).length };
  });
  return {
    tracker, units,
    done: units.reduce((sum, unit) => sum + unit.done, 0),
    total: units.reduce((sum, unit) => sum + unit.topics.length, 0),
  };
}

export default function SyllabusProgress({ trackers, drafts = {}, onToggle, onSave, saving }) {
  const subjects = trackers.map((tracker) => summarizeSyllabus(tracker, drafts[String(tracker.subject?._id)]));
  const published = subjects.filter(({ tracker }) => tracker.published !== false);
  const done = published.reduce((sum, subject) => sum + subject.done, 0);
  const total = published.reduce((sum, subject) => sum + subject.total, 0);
  const overall = percentage(done, total);

  return (
    <div className="phase6-syllabus">
      <section className="phase6-syllabus-banner">
        <div className="phase6-course-ring">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="42" />
            <circle cx="50" cy="50" r="42" pathLength="100" strokeDasharray={overall + " 100"} />
          </svg>
          <strong>{total ? overall + "%" : "—"}</strong>
        </div>
        <div>
          <h4>Syllabus overview</h4>
          <p>{total ? done + " of " + total + " published topics completed" : "No published topics to measure yet."}</p>
          <div className="phase6-syllabus-counts"><span>{published.length} published subjects</span><span>{total - done} topics remaining</span></div>
        </div>
        <img className="phase6-syllabus-art" src="/prism/phase6-syllabus.svg" alt="" width="310" height="122" />
      </section>
      {subjects.map(({ tracker, units, done, total }, subjectIndex) => {
        const subject = tracker.subject;
        const canEdit = onToggle && tracker.published;
        const state = tracker.published === false ? "Draft" : total && done === total ? "Completed" : done ? "In progress" : "Pending";
        return (
          <article className="phase6-syllabus-subject" key={subject?._id || subjectIndex}>
            <header>
              <span className="phase6-subject-icon"><WorkspaceGlyph label="Courses" /></span>
              <div><h4>{subject?.subjectName}</h4><p>{subject?.subjectCode}{subject?.semester ? " · Semester " + subject.semester : ""} · {done}/{total} topics</p></div>
              <span className="phase6-status" data-status={state === "Completed" ? "good" : state === "In progress" ? "warning" : "neutral"}>{state}</span>
            </header>
            <WorkspaceProgress label={subject?.subjectName + " completion"} value={percentage(done, total)} />
            {tracker.published === false ? <p>The syllabus is awaiting publication.</p> : !units.length ? <p>No units have been added.</p> : units.map((unit, unitIndex) => (
              <details key={unit._id || unitIndex} className="phase6-unit">
                <summary><strong>{unitIndex + 1}. {unit.title}</strong><span>{unit.done}/{unit.topics.length} complete</span></summary>
                <div className="phase6-topic-list">
                  {unit.topics.map((topic, topicIndex) => (
                    <label key={topic.key} data-complete={topic.done}>
                      {canEdit ? <input type="checkbox" checked={topic.done} disabled={saving}
                        onChange={() => onToggle(tracker, unitIndex, topicIndex)} /> :
                        <WorkspaceGlyph label={topic.done ? "Success" : "Calendar"} />}
                      <span>{topic.title}</span><small>{topic.done ? "Completed" : "Pending"}</small>
                    </label>
                  ))}
                  {unit.topics.length === 0 && <p>No topics in this unit.</p>}
                </div>
              </details>
            ))}
            {canEdit && <footer><button type="button" className="prism-control prism-primary" onClick={() => onSave(tracker)}
              disabled={saving}>{saving ? "Saving…" : "Save Progress"}</button></footer>}
          </article>
        );
      })}
    </div>
  );
}
