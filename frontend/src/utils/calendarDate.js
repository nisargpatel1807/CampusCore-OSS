const pad = (part) => String(part).padStart(2, "0");

export function localCalendarDate(date = new Date()) {
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
}

export function shiftCalendarDate(dateString, days) {
  const date = new Date(dateString + "T00:00:00Z");
  if (!dateString || !Number.isFinite(date.getTime())) return "";
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
