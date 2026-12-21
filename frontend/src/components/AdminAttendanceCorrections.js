import { API_ORIGIN } from "../utils/apiOrigin";
import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import CloseButton from "./prism/CloseButton";

const api = `${API_ORIGIN}/api/admin/attendance`;

export default function AdminAttendanceCorrections({ subjects, token, onUpdated }) {
  const [subjectId, setSubjectId] = useState("");
  const [date, setDate] = useState("");
  const [to, setTo] = useState("");
  const [rows, setRows] = useState([]);
  const [days, setDays] = useState("");
  const [periodHistory, setPeriodHistory] = useState([]);
  const [draft, setDraft] = useState(null);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const dialog = useRef(null);
  const auth = { headers: { Authorization: `Bearer ${token}` } };

  useEffect(() => {
    const controller = new AbortController();
    axios.get(`${api}/settings`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(({ data }) => {
        setDays(data.days);
        setPeriodHistory(data.periodHistory || []);
      })
      .catch((err) => { if (!controller.signal.aborted) setError(err.response?.data?.message || "Could not load correction settings."); });
    return () => controller.abort();
  }, [token]);

  const load = async () => {
    const { data } = await axios.get(`${api}/records`, { ...auth, params: { subjectId, date } });
    setRows(data);
  };
  const open = (action) => {
    setDraft(action);
    setReason("");
    setError("");
    setMessage("");
    dialog.current.showModal();
  };
  const run = async (operation) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try { await operation(); }
    catch (err) { setError(err.response?.data?.message || "Attendance request failed. Try again."); }
    finally { pending.current = false; setBusy(false); }
  };
  const confirm = (event) => {
    event.preventDefault();
    if (!draft || !reason.trim()) return;
    run(async () => {
      const { data } = await axios.patch(api + draft.path, { ...draft.payload, reason }, auth);
      dialog.current.close();
      setDraft(null);
      setMessage(data.message || (data.modifiedCount === undefined ? "Correction setting saved." : `${data.modifiedCount} records updated.`));
      if (draft.path === "/period-lock") {
        const settings = await axios.get(`${api}/settings`, auth);
        setPeriodHistory(settings.data.periodHistory || []);
      }
      if (subjectId && date) await load();
      if (draft.path !== "/settings") await onUpdated?.();
    });
  };
  const period = (locked) => open({
    title: `${locked ? "Lock" : "Reopen"} attendance from ${date} to ${to || date} for the selected subject?`,
    path: "/period-lock", payload: { subjectId, from: date, to: to || date, locked },
  });

  return <details className="mb-3 rounded-lg border p-3 text-sm">
    <summary className="cursor-pointer font-semibold text-purple-800">Attendance corrections and history</summary>
    <div className="mt-3 space-y-3">
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
        event.preventDefault();
        open({ title: `Set the teacher correction window to ${days} calendar days?`, path: "/settings", payload: { days: Number(days) } });
      }}>
        <label>Teacher correction window (days)
          <input type="number" required min="0" max="365" value={days} onChange={(event) => setDays(event.target.value)}
            className="prism-field ml-2 rounded border p-1 w-20" />
        </label>
        <button type="submit" className="prism-control rounded border px-2 py-1" disabled={busy}>Review setting</button>
      </form>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); run(load); }}>
        <label>Correction subject
          <select required value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setRows([]); }} className="prism-field block max-w-full rounded border p-1">
            <option value="">Choose subject</option>
            {subjects.map((subject) => <option key={subject._id} value={subject._id}>{subject.subjectName} ({subject.subjectCode})</option>)}
          </select>
        </label>
        <label>Session / start date<input type="date" required value={date} onChange={(event) => { setDate(event.target.value); setRows([]); }} className="prism-field block rounded border p-1" /></label>
        <label>Period end date<input type="date" min={date || undefined} value={to} onChange={(event) => setTo(event.target.value)} className="prism-field block rounded border p-1" /></label>
        <button type="submit" className="prism-control rounded border px-2 py-1" disabled={busy}>Load sessions</button>
        <button type="button" className="prism-control rounded border px-2 py-1" disabled={busy || !subjectId || !date || (to && to < date)} onClick={() => period(true)}>Lock period</button>
        <button type="button" className="prism-control rounded border px-2 py-1" disabled={busy || !subjectId || !date || (to && to < date)} onClick={() => period(false)}>Reopen exact period</button>
      </form>
      <details>
        <summary className="cursor-pointer">Period history ({periodHistory.length})</summary>
        <ul>{periodHistory.slice().reverse().map((item) => <li key={`${item.subjectId}-${item.at}-${item.action}`} className="break-words py-1">
          {subjects.find((subject) => subject._id === item.subjectId)?.subjectName || "Archived subject"} · {item.from} through {item.to} · {item.action.replaceAll("_", " ")} · {item.reason}
        </li>)}</ul>
      </details>
      <p role="status">{busy ? "Working…" : message}</p>
      {!draft && error && <p role="alert" className="text-red-700">{error}</p>}
      {rows.map((row) => <section key={row._id} className="prism-surface rounded border p-2">
        {(row.correctionLocked || row.reportingLocked) && <p className="font-semibold">Corrections locked</p>}
        {row.correctionLocked && <button type="button" disabled={busy} className="text-purple-700 underline" onClick={() => open({
          title: "Reopen this individually locked session?", path: `/${row._id}/correction-lock`, payload: { locked: false },
        })}>Reopen individual session</button>}
        <ul>{row.records.map((entry) => <li key={entry._id || entry.student?._id} className="flex flex-wrap gap-2 py-1">
          <span>{entry.student?.name || "Unavailable student"} ({entry.student?.id_no || "—"})</span><span>{entry.status}</span>
          {entry.student && !row.correctionLocked && !row.reportingLocked && <button type="button" disabled={busy}
            className="text-purple-700 underline" onClick={() => {
              const status = entry.status === "present" ? "absent" : "present";
              open({ title: `Change ${entry.student.name} from ${entry.status} to ${status}?`,
                path: `/${row._id}/students/${entry.student._id}`, payload: { previous: entry.status, status } });
            }}>Correct attendance</button>}
        </li>)}</ul>
        <details><summary className="cursor-pointer">Correction history ({row.correctionHistory?.length || 0})</summary>
          <ul>{(row.correctionHistory || []).slice().reverse().map((item) => <li key={item._id} className="py-1 break-words">
            {new Date(item.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} · {item.editor?.name || "Archived account"} ({item.role}) · {item.action.replaceAll("_", " ")}
            {item.previous && ` · ${item.previous} → ${item.updated}`} · {item.reason}
          </li>)}</ul>
        </details>
      </section>)}
    </div>
    <dialog ref={dialog} aria-labelledby="admin-attendance-confirm" className="phase5-confirmation w-[90vw] max-w-md rounded-xl p-5 backdrop:bg-black/50"
      onCancel={(event) => { if (pending.current) event.preventDefault(); else setDraft(null); }}>
      <form className="space-y-3" onSubmit={confirm}>
        <h4 id="admin-attendance-confirm" className="font-bold">{draft?.title}</h4>
        <label className="block">Reason<textarea required maxLength={500} disabled={busy} value={reason}
          onChange={(event) => setReason(event.target.value)} className="prism-field block w-full rounded border p-2" /></label>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <CloseButton autoFocus disabled={busy}
            onClick={() => { dialog.current.close(); setDraft(null); }}>Cancel</CloseButton>
          <button type="submit" className="prism-control prism-primary rounded bg-purple-700 px-3 py-2 text-white" disabled={busy || !reason.trim()}>Confirm</button>
        </div>
      </form>
    </dialog>
  </details>;
}
