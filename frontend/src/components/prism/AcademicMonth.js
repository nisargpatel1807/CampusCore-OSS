import { useMemo, useState } from "react";
import { localCalendarDate } from "../../utils/calendarDate";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const eventTone = (category = "") => {
  if (/holiday/i.test(category)) return "holiday";
  if (/assignment/i.test(category)) return "assignment";
  if (/quiz/i.test(category)) return "quiz";
  if (/exam/i.test(category)) return "exam";
  return "event";
};

export default function AcademicMonth({ events, cursor, onMonth, controls, onDay, onEvent }) {
  const [localCursor, setLocalCursor] = useState(() => new Date());
  const [selected, setSelected] = useState("");
  const current = cursor || localCursor;
  const year = current.getFullYear();
  const month = current.getMonth();
  const first = new Date(year, month, 1).getDay();
  const count = new Date(year, month + 1, 0).getDate();
  const cells = Math.ceil((first + count) / 7) * 7;
  const today = localCalendarDate();
  const monthLabel = current.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const byDay = useMemo(() => {
    const days = new Map();
    events.forEach((event) => {
      const date = new Date(event.date);
      if (date.getFullYear() !== year || date.getMonth() !== month) return;
      const key = localCalendarDate(date);
      const list = days.get(key) || [];
      list.push(event);
      days.set(key, list);
    });
    return days;
  }, [events, month, year]);
  const listedEvents = selected ? (byDay.get(selected) || []) : [...byDay.values()].flat();
  const move = (amount) => {
    setSelected("");
    if (onMonth) onMonth(amount);
    else setLocalCursor(new Date(year, month + amount, 1));
  };
  const chooseDay = (date, day) => {
    if (onDay) onDay(day);
    else setSelected((previous) => previous === date ? "" : date);
  };
  return (
    <section className="phase6-calendar">
      <div className="phase6-calendar-tools">
        <div className="phase6-calendar-nav">
          <button type="button" aria-label="Previous month" onClick={() => move(-1)}>‹</button>
          <h4 aria-live="polite">{monthLabel}</h4>
          <button type="button" aria-label="Next month" onClick={() => move(1)}>›</button>
        </div>
        {controls || <button type="button" className="phase6-today" onClick={() => { setLocalCursor(new Date()); setSelected(""); }}>Today</button>}
      </div>
      <div className="phase6-month-grid" aria-label={monthLabel}>
        {weekdays.map((day) => <span className="phase6-weekday" key={day}>{day}</span>)}
        {Array.from({ length: cells }, (_, index) => {
          const day = index - first + 1;
          if (day < 1 || day > count) return <span aria-hidden="true" className="phase6-calendar-blank" key={index} />;
          const key = localCalendarDate(new Date(year, month, day));
          const entries = byDay.get(key) || [];
          return <div key={index} className="phase6-calendar-day" data-today={key === today} data-selected={key === selected}>
            <button type="button" aria-label={current.toLocaleDateString(undefined, { month: "long" }) + " " + day +
              (entries.length ? ", " + entries.length + " events" : "")} aria-current={key === today ? "date" : undefined}
              onClick={() => chooseDay(key, day)}>{day}{entries.length > 0 && <small>{entries.length}</small>}</button>
            <div className="phase6-calendar-events">
              {entries.slice(0, 2).map((event) => onEvent ? (
                <button type="button" key={event._id} data-tone={eventTone(event.category)} title={event.title}
                  onClick={() => onEvent(event)}>{event.title}</button>
              ) : <span key={event._id} data-tone={eventTone(event.category)} title={event.title}>{event.title}</span>)}
            </div>
          </div>;
        })}
      </div>
      <div className="phase6-calendar-agenda">
        <h4>{selected ? new Date(selected + "T12:00").toLocaleDateString(undefined, { dateStyle: "long" }) : "Month agenda"}</h4>
        {listedEvents.length ? <ul>{listedEvents.sort((a,b) => new Date(a.date) - new Date(b.date)).map((event) => <li key={event._id}>
          <time dateTime={event.date}>{new Date(event.date).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
            {typeof event.date === "string" && event.date.includes("T") && <small>{new Date(event.date).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</small>}</time>
          <div>{onEvent ? <button type="button" onClick={() => onEvent(event)}>{event.title}</button> : <strong>{event.title}</strong>}
            {event.subject?.subjectName && <small>{event.subject.subjectName}</small>}</div>
          <span className="phase6-event-badge" data-tone={eventTone(event.category)}>{event.category}</span>
        </li>)}</ul> : <p>No scheduled events.</p>}
      </div>
    </section>
  );
}
