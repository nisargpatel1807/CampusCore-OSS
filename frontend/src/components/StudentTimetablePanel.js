import { useWorkspaceRefresh } from "../utils/workspaceSync";
import CloseButton from "./prism/CloseButton";
import { WorkspaceDialog, WorkspaceGlyph } from "./prism/Workspace";
import { API_ORIGIN } from "../utils/apiOrigin";
import { shiftCalendarDate } from "../utils/calendarDate";
import { campusDate, useCampusDate } from "./prism/campusDate";
import React, { useEffect, useMemo, useState } from "react";
import axios from "axios";
import TimetableWeekGrid from "./TimetableWeekGrid";

const API = `${API_ORIGIN}/api`;

const formatHumanDate = (dateString) => {
  try {
    return new Date(`${dateString}T00:00:00`).toLocaleDateString(undefined, {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch (_) {
    return dateString;
  }
};

export default function StudentTimetablePanel({ onClose }) {
  const token = localStorage.getItem("token");
  const authConfig = { headers: { Authorization: `Bearer ${token}` } };
  const today = useCampusDate().key;
  const [referenceDate, setReferenceDate] = useState(() => campusDate().key);
  const [academicYear, setAcademicYear] = useState("");
  const [week, setWeek] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadWeek = async () => {
    try {
      setLoading(true);
      setError("");
      const res = await axios.get(`${API}/timetable/me/week`, {
        ...authConfig,
        params: { date: referenceDate },
      });
      setAcademicYear(res.data?.academicYear || "");
      setWeek(res.data?.week || []);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load your timetable.");
    } finally {
      setLoading(false);
    }
  };


  useWorkspaceRefresh({ timetable: loadWeek });
  useEffect(() => {
    loadWeek(); // eslint-disable-line react-hooks/exhaustive-deps
  }, [referenceDate]);

  const todayEntries = useMemo(() => {
    return week.find((day) => day.date === today)?.entries || [];
  }, [week, today]);

  const nextClass = useMemo(() => {
    const now = new Date();
    const minutes = Math.floor(((now.getTime() + 330 * 60000) % 86400000) / 60000);
    return todayEntries
      .filter((entry) => !entry.cancelled)
      .map((entry) => ({ entry, start: Number(entry.startTime?.slice(0, 2)) * 60 + Number(entry.startTime?.slice(3, 5)) }))
      .filter((item) => item.start >= minutes)
      .sort((a, b) => a.start - b.start)[0]?.entry || null;
  }, [todayEntries, today]);

  return (
    <WorkspaceDialog className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="prism-surface flex max-h-[94vh] w-full max-w-[1400px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <div>
            <h3 className="text-lg font-extrabold text-gray-800"><span className="prism-module-icon"><WorkspaceGlyph label="Courses" /></span> My Weekly Timetable</h3>
            <p className="text-xs text-gray-500">Your classes, rooms, faculty and timetable changes.</p>
          </div>
          <CloseButton aria-label="Close" type="button" onClick={onClose} className="text-xl text-gray-400 hover:text-gray-700"></CloseButton>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <div className="rounded-xl border bg-gray-50 p-3">
              <div className="text-[10px] font-bold uppercase text-gray-500">Academic Year</div>
              <div className="mt-1 font-bold text-gray-800">{academicYear || "—"}</div>
            </div>
            <div className="rounded-xl border bg-blue-50 p-3 md:col-span-2">
              <div className="text-[10px] font-bold uppercase text-blue-600">Next Class Today</div>
              {nextClass ? (
                <div className="mt-1 text-sm font-bold text-blue-900">
                  {nextClass.startTime} – {nextClass.endTime} • {nextClass.subject?.subjectName || nextClass.type}
                  {nextClass.room?.roomCode ? ` • ${nextClass.room.roomCode}` : ""}
                </div>
              ) : (
                <div className="mt-1 text-sm font-semibold text-blue-800">No upcoming class today.</div>
              )}
            </div>
            <div className="rounded-xl border bg-amber-50 p-3">
              <div className="text-[10px] font-bold uppercase text-amber-700">Today</div>
              <div className="mt-1 font-bold text-amber-900">{formatHumanDate(today)}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-gray-50 p-3">
            <button type="button" onClick={() => setReferenceDate(today)} className="prism-control rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-gray-100">Current Week</button>
            <button type="button" onClick={() => setReferenceDate(shiftCalendarDate(referenceDate, -7))} className="prism-control rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-gray-100">← Previous</button>
            <button type="button" onClick={() => setReferenceDate(shiftCalendarDate(referenceDate, 7))} className="prism-control rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-gray-100">Next →</button>
            <input type="date" value={referenceDate} onChange={(e) => setReferenceDate(e.target.value)} className="prism-field rounded-lg border bg-white px-3 py-2 text-xs" />
            <span className="ml-auto text-xs text-gray-500">Reference: {formatHumanDate(referenceDate)}</span>
          </div>

          {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

          <TimetableWeekGrid week={week} loading={loading} />
        </div>
      </div>
    </WorkspaceDialog>
  );
}
