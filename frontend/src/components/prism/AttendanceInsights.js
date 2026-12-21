const percent = (present, total) => total ? Math.round(present * 1000 / total) / 10 : 0;
const labelMonth = (date) => new Date(date + "-01T12:00:00").toLocaleDateString(undefined, { month: "short", year: "numeric" });
const labelDay = (date) => new Date(date + "T12:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export default function AttendanceInsights({ report }) {
  const rows = report.rows || report.subjects || [];
  const subjects = report.subjects || [];
  const monthly = report.monthly || [];
  const recent = report.recent || [];
  const total = rows.reduce((sum, row) => sum + Number(row.totalLectures || 0), 0);
  const present = rows.reduce((sum, row) => sum + Number(row.attended || 0), 0);
  const absent = total - present;
  const rate = percent(present, total);
  return (
    <section className="phase6-insights" aria-label="Attendance analytics">
      <div className="phase6-stat-grid">
        <article><span>Overall attendance</span><strong>{total ? rate + "%" : "—"}</strong><small>{total} recorded marks</small></article>
        <article><span>Present</span><strong>{present}</strong></article>
        <article><span>Absent</span><strong>{absent}</strong></article>
        <article><span>Required attendance</span><strong>{report.minimumRequiredPercent}%</strong></article>
      </div>
      {total === 0 ? <p className="phase6-insight-empty">No attendance marks were recorded for this selection.</p> : (
        <div className="phase6-insight-grid">
          <article className="phase6-viz">
            <h4>Monthly attendance</h4>
            {monthly.length ? <ol className="phase6-bars">{monthly.map((item) => {
              const value = percent(item.present, item.total);
              return <li key={item.date}><span>{labelMonth(item.date)}</span><meter min="0" max="100" value={value} aria-label={labelMonth(item.date) + " attendance"} /><b>{value}%</b></li>;
            })}</ol> : <p>No monthly breakdown available.</p>}
          </article>
          <article className="phase6-viz">
            <h4>Attendance distribution</h4>
            <div className="phase6-distribution" aria-hidden="true" style={{ "--phase6-rate": rate + "%" }} />
            <p><span className="phase6-present-dot" />{present} present <span className="phase6-absent-dot" />{absent} absent</p>
            <h4>Recent activity</h4>
            {recent.length ? <ul className="phase6-recent">{recent.map((day) => <li key={day.date}><time dateTime={day.date}>{labelDay(day.date)}</time><span>{day.present}/{day.total} present</span></li>)}</ul> : <p>No recent breakdown available.</p>}
          </article>
          <article className="phase6-viz phase6-subject-compare">
            <h4>Subject comparison</h4>
            <ol className="phase6-bars">{subjects.map((subject) => {
              const subjectRows = report.rows?.filter((row) => String(row.subjectId) === String(subject.subjectId));
              const subjectTotal = subject.totalLectures ?? subjectRows?.reduce((sum, row) => sum + row.totalLectures, 0) ?? 0;
              const subjectPresent = subject.attended ?? subjectRows?.reduce((sum, row) => sum + row.attended, 0) ?? 0;
              const value = percent(subjectPresent, subjectTotal);
              return <li key={subject.subjectId}><span title={subject.subjectName}>{subject.subjectCode || subject.subjectName}</span><meter min="0" max="100" value={value} aria-label={subject.subjectName + " attendance"} /><b>{subjectTotal ? value + "%" : "—"}</b></li>;
            })}</ol>
          </article>
        </div>
      )}
    </section>
  );
}
