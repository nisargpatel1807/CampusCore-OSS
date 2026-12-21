import CloseButton from "./prism/CloseButton";
import AnchoredOverlay from "./prism/AnchoredOverlay";
import { WorkspaceGlyph, WorkspacePanel } from "./prism/Workspace";
import { API_ORIGIN } from "../utils/apiOrigin";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import axios from "axios";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useWorkspaceRefresh } from "../utils/workspaceSync";

function notificationDestination(item) {
  if (item.link === "/admin/fees") return "/admin/dashboard?open=fees";
  if (item.link === "/student/fees") return "/student/dashboard?open=fees";
  if (!item.link && item.type === "TIMETABLE_CHANGE" && ["student", "teacher"].includes(item.recipientRole)) {
    return "/" + item.recipientRole + "/dashboard?open=timetable";
  }
  return item.link || "";
}

const empty = { notifications: [], unreadCount: 0, categories: [], hasMore: false };

export default function NotificationBell({ prism = false, staffToken, onNavigate, previewId }) {
  const navigate = useNavigate();
  const [preview, setPreview] = useState(null);
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState(false);
  const [recent, setRecent] = useState(empty);
  const [historyState, setHistoryState] = useState(empty);
  const [category, setCategory] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const trigger = useRef(null);
  const panel = useRef(null);
  const dismissNotification = useCallback((restore) => {
    setOpen(false);
    if (restore) trigger.current?.focus({ preventScroll: true });
  }, []);
  const panelId = useId();
  const token = staffToken ?? localStorage.getItem("token");
  const api = API_ORIGIN + (staffToken ? "/api/helpdesk-staff/notifications" : "/api/notifications");
  const config = useCallback((options) => ({ headers: { Authorization: "Bearer " + token }, ...options }), [token]);

  useEffect(() => {
    setPreview(previewId ? document.getElementById(previewId) : null);
  }, [previewId]);

  const refresh = useCallback(async (signal) => {
    if (!token || document.hidden) return;
    try {
      const { data } = await axios.get(api, config({ signal, params: { limit: 6 } }));
      if (!signal?.aborted) { setRecent({ ...empty, ...data }); setError(""); }
    } catch {
      if (!signal?.aborted) setError("Notifications could not be loaded.");
    }
  }, [api, config, token]);

  useWorkspaceRefresh({
    notifications: () => {
      refresh();
      setRevision((previous) => previous + 1);
    },
  });

  useEffect(() => {
    const controller = new AbortController();
    const poll = () => refresh(controller.signal);
    poll();
    const interval = setInterval(poll, 25000);
    document.addEventListener("visibilitychange", poll);
    return () => { controller.abort(); clearInterval(interval); document.removeEventListener("visibilitychange", poll); };
  }, [refresh]);

  useEffect(() => {
    if (!history || !token) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    axios.get(api, config({ signal: controller.signal, params: {
      history: 1, limit: 15, page, category, unread: unreadOnly ? 1 : undefined,
    } })).then(({ data }) => {
      if (controller.signal.aborted) return;
      if (!data.notifications?.length && page > 1) setPage(page - 1);
      setHistoryState({ ...empty, ...data });
    }).catch(() => {
      if (!controller.signal.aborted) { setHistoryState(empty); setError("Notification history could not be loaded."); }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [api, category, config, history, page, revision, token, unreadOnly]);

  async function update(action, item) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (action === "delete") await axios.delete(api + "/" + item._id, config());
      else if (action === "all") await axios.put(api + "/read-all", {}, config());
      else if (!item.isRead) await axios.put(api + "/" + item._id + "/read", {}, config());
      await refresh();
      setRevision((previous) => previous + 1);
      const destination = item ? notificationDestination(item) : "";
      if (action === "open" && /^\/(?!\/)/.test(destination) && !destination.includes("\\")) {
        setHistory(false);
        setOpen(false);
        if (onNavigate) onNavigate(destination);
        else navigate(destination);
      }
    } catch {
      setError("The notification could not be updated. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function row(item) {
    return <li key={item._id} className="signature8-notification-row" data-unread={!item.isRead}>
      <button type="button" disabled={busy} onClick={() => update("open", item)} className="signature8-notification-item">
        <WorkspaceGlyph label={item.type || "Notifications"}/>
        <span><strong>{item.title}</strong><span>{item.message}</span>
          <small><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("en-IN")}</time>{!item.isRead && " · Unread"}</small>
          {item.attachmentName && <small>{item.attachmentName}</small>}
        </span>
      </button>
      <button type="button" disabled={busy} aria-label={"Delete notification: " + item.title} onClick={() => update("delete", item)}><WorkspaceGlyph label="Delete"/></button>
    </li>;
  }

  const showHistory = () => { setOpen(false); setHistory(true); };
  const previewContent = preview && createPortal(<section className="signature8-panel workspace81-notification-preview">
    <div className="workspace81-panel-heading"><h3><WorkspaceGlyph label="Notifications" /> Notifications</h3>
      <button type="button" className="signature8-inline-action" onClick={showHistory}>View all</button></div>
    {error ? <p className="signature8-empty-note">{error} <button type="button" className="signature8-inline-action" onClick={() => refresh()}>Retry</button></p> :
      recent.notifications.length ? <ul className="workspace81-activity-list">{recent.notifications.slice(0, 3).map((item) => <li key={item._id}>
        <WorkspaceGlyph label={item.type || "Notifications"}/><div><button type="button" className="workspace81-activity-link" disabled={busy} onClick={() => update("open", item)}>{item.title}</button>
          <small>{item.message}</small></div><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" })}</time>
      </li>)}</ul> : <p className="signature8-empty-note">No notifications yet.</p>}
  </section>, preview);

  return <div className="relative cc-notification-anchor" data-prism-notification={prism || undefined}>
    <button ref={trigger} type="button" className="relative flex items-center justify-center" aria-label="Notifications" aria-expanded={open} aria-controls={open ? panelId : undefined}
      aria-describedby={recent.unreadCount > 0 ? panelId + "-unread" : undefined}
      onClick={() => { setOpen(!open); if (!open) refresh(); }}>
      <WorkspaceGlyph label="Notifications"/>
      {recent.unreadCount > 0 && <span id={panelId + "-unread"} className="signature8-unread" aria-label={recent.unreadCount + " unread"}>{recent.unreadCount > 99 ? "99+" : recent.unreadCount}</span>}
    </button>
    {open && <AnchoredOverlay anchorRef={trigger} overlayRef={panel} onDismiss={dismissNotification}>
      <section ref={panel} id={panelId} tabIndex={-1} aria-label="Notifications" className="cc-notification-panel fusion-notification signature8-notifications workspace-anchored-panel">
        <div className="signature8-notification-head"><strong>Notifications</strong><CloseButton aria-label="Close notifications" onClick={() => dismissNotification(true)}/></div>
        {error ? <p role="alert" className="signature8-empty-note">{error}</p> :
          recent.notifications.length ? <ul className="fusion-notification-list">{recent.notifications.map(row)}</ul> : <p className="signature8-empty-note">No notifications yet.</p>}
        <div className="signature8-notification-head">
          <button type="button" className="signature8-inline-action" onClick={showHistory}>View all</button>
          <button type="button" className="signature8-inline-action" disabled={!recent.unreadCount || busy} onClick={() => update("all")}>Mark all read</button>
        </div>
      </section>
    </AnchoredOverlay>}
    {previewContent}
    {history && <WorkspacePanel portal headerOverlay title="Notification history" returnFocusRef={trigger} onClose={() => setHistory(false)}>
      <div className="signature8-options">
        <label>Category <select aria-label="Notification category" value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }}>
          <option value="">All categories</option>{[...historyState.categories].sort().map((type) => <option key={type} value={type}>{type.toLowerCase().replaceAll("_", " ")}</option>)}
        </select></label>
        <label><input type="checkbox" checked={unreadOnly} onChange={(event) => { setUnreadOnly(event.target.checked); setPage(1); }}/> Unread only</label>
        <button type="button" disabled={!recent.unreadCount || busy} onClick={() => update("all")}>Mark all read</button>
      </div>
      {error && <p role="alert" className="signature8-empty-note">{error}</p>}
      {loading ? <p role="status" className="signature8-empty-note">Loading notifications…</p> : historyState.notifications.length ?
        <ul>{historyState.notifications.map(row)}</ul> : <p className="signature8-empty-note">No notifications match these filters.</p>}
      <div className="signature8-options">
        <button type="button" disabled={page === 1 || loading} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page}</span><button type="button" disabled={!historyState.hasMore || loading} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </WorkspacePanel>}
  </div>;
}
