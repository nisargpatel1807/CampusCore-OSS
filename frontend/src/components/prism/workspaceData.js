export function matchRecords(records, query, limit = 12) {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const rank = (record) => terms.length ? Number(terms.every((term) => record.label.toLowerCase().includes(term))) + Number(Boolean(record.id)) : 0;
  return records.filter(({ label, detail, keywords }) => {
    const text = [label, detail, keywords].filter(Boolean).join(" ").toLowerCase();
    return label && terms.every((term) => text.includes(term));
  }).sort((left, right) => rank(right) - rank(left)).slice(0, limit);
}

export function attendancePoints(monthly) {
  return monthly.filter(({ total }) => total > 0).map(({ date, present, total }) => ({
    label: date, value: Math.round(1000 * present / total) / 10, detail: present + " of " + total + " marks present",
  })).sort((a, b) => a.label.localeCompare(b.label));
}

const campusMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" });

export function staffInsights(tickets) {
  const categories = new Map();
  const statuses = new Map();
  const months = new Map();
  const durations = [];
  const add = (map, label) => map.set(label, (map.get(label) || 0) + 1);
  const rows = (map) => Array.from(map, ([label, value]) => ({ label, value }));
  const largest = (a, b) => b.value - a.value || a.label.localeCompare(b.label);
  for (const ticket of tickets) {
    add(categories, ticket.category || "Uncategorized");
    add(statuses, ticket.status || "Unknown");
    if (ticket.createdAt && Number.isFinite(Date.parse(ticket.createdAt))) {
      const parts = Object.fromEntries(campusMonth.formatToParts(new Date(ticket.createdAt)).map(({ type, value }) => [type, value]));
      add(months, parts.year + "-" + parts.month);
    }
    if (ticket.status === "Fixed" && ticket.acceptedAt && ticket.fixedAt) {
      const time = Date.parse(ticket.fixedAt) - Date.parse(ticket.acceptedAt);
      if (Number.isFinite(time) && time >= 0) durations.push(time / 3600000);
    }
  }
  return {
    categories: rows(categories).sort(largest), statuses: rows(statuses).sort(largest),
    monthly: rows(months).sort((a, b) => a.label.localeCompare(b.label)),
    averageHours: durations.length ? Math.round(10 * durations.reduce((sum, amount) => sum + amount, 0) / durations.length) / 10 : null,
    timedCount: durations.length,
  };
}


export function timetableRoomLabel({ room, classroom }) {
  if (typeof room === "string") return room;
  return room?.roomCode || room?.roomName || classroom?.name || classroom?.roomNumber || "";
}
