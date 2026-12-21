import { useEffect, useState } from "react";

const timeZone = "Asia/Kolkata";
const clockOffset = (5 * 60 + 30) * 60000;
const dayLength = 86400000;
const keyFormatter = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
const labelFormatter = new Intl.DateTimeFormat("en-IN", { timeZone, weekday: "short", day: "numeric", month: "short", year: "numeric" });

export function campusDate(now = new Date()) {
  const parts = Object.fromEntries(keyFormatter.formatToParts(now).map(({ type, value }) => [type, value]));
  return { key: parts.year + "-" + parts.month + "-" + parts.day, label: labelFormatter.format(now) };
}

export function nextCampusMidnight(now) {
  return dayLength - (now + clockOffset) % dayLength;
}

export function useCampusDate() {
  const [date, setDate] = useState(campusDate);
  useEffect(() => {
    let timer;
    const refresh = () => {
      clearTimeout(timer);
      setDate(campusDate());
      timer = setTimeout(refresh, nextCampusMidnight(Date.now()) + 40);
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return date;
}
