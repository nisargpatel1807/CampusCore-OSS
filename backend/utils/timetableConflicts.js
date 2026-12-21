function timetableConflicts(entries) {
  const counts = { division: 0, faculty: 0, classroom: 0 };
  const calendars = new Map();
  for (const entry of entries) {
    if (!entry.startTime || !entry.endTime || entry.startTime >= entry.endTime) continue;
    const resources = {
      division: entry.course ? [entry.course, entry.semester, entry.division].join(":") : null,
      faculty: entry.teacher,
      classroom: entry.room,
    };
    for (const [type, resource] of Object.entries(resources)) {
      if (!resource) continue;
      const key = [type, entry.dayOfWeek, resource].join("|");
      if (!calendars.has(key)) calendars.set(key, { type, times: [] });
      calendars.get(key).times.push([entry.startTime, 1], [entry.endTime, -1]);
    }
  }

  for (const { type, times } of calendars.values()) {
    times.sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]);
    let active = 0;
    for (const [, change] of times) {
      if (change === 1) counts[type] += active;
      active += change;
    }
  }
  return counts;
}

module.exports = { timetableConflicts };
