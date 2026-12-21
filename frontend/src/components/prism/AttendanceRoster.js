import { useState } from "react";

export default function AttendanceRoster({ students, records, onChange, onBulk, disabled }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const term = search.trim().toLowerCase();
  const statusOf = (id) => records[id] || "present";
  const present = students.filter((student) => statusOf(student._id) === "present").length;
  const visible = students.filter((student) => (!filter || statusOf(student._id) === filter) &&
    [student.name, student.id_no, student.division].some((value) => String(value || "").toLowerCase().includes(term)));
  return (
    <section className="phase6-roster">
      <div className="phase6-roster-summary" aria-label="Attendance totals">
        <div><span>Roster</span><strong>{students.length}</strong></div>
        <div><span>Present</span><strong>{present}</strong></div>
        <div><span>Absent</span><strong>{students.length - present}</strong></div>
      </div>
      <div className="phase6-roster-tools">
        <label>Find a student<input className="prism-field" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, enrollment or division" /></label>
        <label>Status<select className="prism-field" value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="">All statuses</option><option value="present">Present</option><option value="absent">Absent</option>
        </select></label>
        <div className="phase6-bulk">
          <button type="button" disabled={disabled || !visible.length} onClick={() => onBulk(visible, "present")}>Mark shown present</button>
          <button type="button" disabled={disabled || !visible.length} onClick={() => onBulk(visible, "absent")}>Mark shown absent</button>
        </div>
      </div>
      <ul className="phase6-roster-list">
        {visible.map((student) => {
          const current = statusOf(student._id);
          const initials = String(student.name || "?").trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase();
          return <li key={student._id}>
            <span className="phase6-roster-initials" aria-hidden="true">{initials}</span>
            <div className="phase6-roster-name"><strong>{student.name}</strong><small>{[student.id_no, student.division && "Div " + student.division].filter(Boolean).join(" · ")}</small></div>
            <div className="phase6-roster-status" aria-label={student.name + " attendance"} role="group">
              {["present", "absent"].map((item) => <button type="button" key={item} aria-pressed={current === item} data-mark={item}
                onClick={() => onChange(student._id, item)} disabled={disabled}>{item === "present" ? "Present" : "Absent"}</button>)}
            </div>
          </li>;
        })}
        {!visible.length && <li className="phase6-insight-empty">{students.length ? "No students match the filters." : "No students are enrolled in this subject track."}</li>}
      </ul>
    </section>
  );
}
