const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
});

module.exports = function attendanceActivity(sessions, eligibleStudents) {
  const days = new Map();
  const months = new Map();
  function add(map, key, present, total) {
    const counts = map.get(key) || { date: key, present: 0, absent: 0, total: 0 };
    counts.present += present;
    counts.absent += total - present;
    counts.total += total;
    map.set(key, counts);
  }

  for (const session of sessions) {
    const eligible = eligibleStudents.get(String(session.subject));
    const date = new Date(session.date);
    if (!eligible || !Number.isFinite(date.getTime())) continue;
    // Match the existing student-row calculation by counting the first record per student.
    const records = new Map();
    for (const record of session.records || []) {
      const student = String(record.student);
      if (eligible.has(student) && !records.has(student)) records.set(student, record.status);
    }
    if (!records.size) continue;
    const parts = Object.fromEntries(dateFormatter.formatToParts(date).map(({ type, value }) => [type, value]));
    const day = `${parts.year}-${parts.month}-${parts.day}`;
    const present = [...records.values()].filter((status) => status === "present").length;
    add(days, day, present, records.size);
    add(months, day.slice(0, 7), present, records.size);
  }

  return {
    monthly: [...months.values()].sort((a, b) => a.date.localeCompare(b.date)),
    recent: [...days.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5),
  };
};
