import { PrivateUploadLink } from "../components/PrivateUpload";
import { clearSession, staffTokenKey, useStaffToken } from "../utils/session";
import { useWorkspaceRefresh } from "../utils/workspaceSync";
import WorkspaceInsights from "../components/prism/WorkspaceInsights";
import NotificationBell from "../components/NotificationBell";
import ServiceStatus from "../components/prism/ServiceStatus";
import { scrollWorkspace, WorkspaceBar, WorkspaceBrand, WorkspaceEmpty, WorkspaceGlyph, WorkspaceHero, WorkspaceMetric, WorkspaceNav, WorkspacePanel, WorkspaceShell, WorkspaceSidebar } from "../components/prism/Workspace";
import { API_ORIGIN } from "../utils/apiOrigin";
import React, { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { flushSync } from "react-dom";
import { PrismStatus } from "../components/prism/Prism";

const API = `${API_ORIGIN}/api/helpdesk-staff`;
const formatDate = (value) => value ? new Date(value).toLocaleString() : "—";

export default function StaffDashboard() {
  const [profileOpen, setProfileOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [allQueueRows, setAllQueueRows] = useState(false);
  const [insightsOpen, setInsightsOpen] = useState(false);
  const staffToken = useStaffToken();
  const [staff, setStaff] = useState(null);
  const [requests, setRequests] = useState([]);
  const [queueSearch, setQueueSearch] = useState("");
  const [queueStatus, setQueueStatus] = useState("");
  const [queueFocused, setQueueFocused] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [resolutionNote, setResolutionNote] = useState("");
  const [proofPhotos, setProofPhotos] = useState([]);
  const [ticketFromUrl] = useState(() => new URLSearchParams(window.location.search).get("ticketId") || "");

  const auth = useMemo(() => ({ headers: { Authorization: `Bearer ${staffToken}` } }), [staffToken]);

  const load = async (preferredId = "") => {
    if (!staffToken) { setError("This page must be opened from a valid CampusCore Helpdesk staff link."); setLoading(false); return; }
    try {
      setLoading(true); setError("");
      const [meRes, reqRes] = await Promise.all([axios.get(`${API}/me`, auth), axios.get(`${API}/requests`, auth)]);
      if (localStorage.getItem(staffTokenKey) !== staffToken) return;
      setStaff(meRes.data?.staff || null);
      const data = reqRes.data || [];
      setRequests(data);
      const nextId = preferredId && data.some((item) => String(item._id) === String(preferredId)) ? preferredId : data[0]?._id || null;
      setSelectedId(nextId);
    } catch (err) {
      setError(err.response?.data?.message || "Your staff access link is invalid or expired.");
    } finally { setLoading(false); }
  };

 useEffect(() => {
  if (staffToken) {
    load(ticketFromUrl);
  } else {
    setLoading(false);
    setError(
      "This page must be opened from a valid CampusCore Helpdesk staff link."
    );
  }
}, [staffToken]); // eslint-disable-line react-hooks/exhaustive-deps
  const clearTicketState = () => {
    setStaff(null);
    setRequests([]);
    setSelectedId(null);
    setResolutionNote("");
    setProofPhotos([]);
  };

  useEffect(() => {
    const hide = () => flushSync(() => {
      clearTicketState();
      setLoading(true);
    });
    const restore = (event) => {
      if (!event.persisted) return;
      const currentToken = sessionStorage.getItem("helpdeskStaffToken") || "";
      if (!currentToken) {
        clearTicketState();
        setError("Your staff session has ended. Sign in again to continue.");
        setLoading(false);
      } else if (currentToken === staffToken) {
        load(ticketFromUrl);
      }
    };
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
    };
  }, [staffToken, ticketFromUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  useWorkspaceRefresh({ helpdesk: () => load(selectedId || ticketFromUrl) });

  const query = queueSearch.trim().toLowerCase();
  const visibleRequests = requests.filter((ticket) =>
    (!queueStatus || ticket.status === queueStatus) &&
    (!query || [`HD-${String(ticket._id).slice(-6)}`, ticket.category, ticket.location]
      .some((value) => String(value || "").toLowerCase().includes(query)))
  );
  const selected = requests.find((item) => String(item._id) === String(selectedId)) || null;

  const requestPhotos = selected?.photoUrls || (selected?.photoUrl ? [selected.photoUrl] : []);

  const accept = async () => {
    if (!selected) return;
    try { setActionBusy(true); await axios.put(`${API}/requests/${selected._id}/accept`, {}, auth); await load(selected._id); }
    catch (err) { alert(err.response?.data?.message || "Failed to accept request."); }
    finally { setActionBusy(false); }
  };

  const resolve = async (event) => {
    event.preventDefault();
    if (!selected) return;
    if (resolutionNote.trim().length < 10) return alert("Resolution details must be at least 10 characters.");
    if (proofPhotos.length < 1 || proofPhotos.length > 2) return alert("Upload 1 or 2 completion proof photos.");
    const fd = new FormData(); fd.append("resolutionNote", resolutionNote.trim()); proofPhotos.forEach((file) => fd.append("proofPhotos", file));
    try { setActionBusy(true); await axios.put(`${API}/requests/${selected._id}/resolve`, fd, { headers: { ...auth.headers, "Content-Type": "multipart/form-data" } }); setResolutionNote(""); setProofPhotos([]); await load(selected._id); alert("Resolution submitted. Waiting for Admin verification. ✅"); }
    catch (err) { alert(err.response?.data?.message || "Failed to submit resolution."); }
    finally { setActionBusy(false); }
  };

  const logout = () => {
    clearSession(staffTokenKey);
    flushSync(() => {
      clearTicketState();
      setLoading(false);
      setError("Your staff session has ended.");
    });
  };

  const pickTicket = (id) => {
    if (id === selectedId) return;
    setResolutionNote("");
    setProofPhotos([]);
    setSelectedId(id);
  };
  const focusQueue = (status) => {
    setQueueFocused(true);
    setQueueSearch("");
    setQueueStatus(status);
    scrollWorkspace("assigned-requests");
  };

  if (loading) return <PrismStatus role="staff" title="Loading Helpdesk workspace…" loading />;
  if (error) {
    return (
      <PrismStatus role="staff" title="Staff access unavailable" description={error}
        action={<button type="button" className="prism-button" onClick={() => window.location.href = "/"}>Back to CampusCore</button>} />
    );
  }

  return (
    <WorkspaceShell role="staff" assistantRecordAction={(module, id) =>
      module === "Assigned Requests" && requests.some((ticket) => String(ticket._id) === id)
        ? () => { setQueueStatus(""); setQueueSearch(""); pickTicket(id); requestAnimationFrame(() => scrollWorkspace("selected-request")); }
        : null} assistantToken={staffToken} className="prism-service-shell">
      <WorkspaceSidebar className={"workspace82-staff-sidebar flex flex-col shrink-0" + (isSidebarCollapsed ? " cc-sidebar-collapsed" : "")}>
        <button type="button" className="workspace82-staff-toggle" aria-label={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} title={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setIsSidebarCollapsed((closed) => !closed)}><WorkspaceGlyph label={isSidebarCollapsed ? "Chevron right" : "Chevron left"} /></button>
        <div className="flex min-h-0 flex-1 flex-col px-4 pt-5">
          <WorkspaceBrand title="Helpdesk Workspace" />
          <WorkspaceNav className="overflow-y-auto" aria-label="Helpdesk">
            <a href="#workspace-overview" aria-label="Dashboard" title="Dashboard" aria-current={queueStatus || queueFocused || insightsOpen ? undefined : "page"} onClick={() => { setQueueFocused(false); setQueueStatus(""); }} className="prism-service-nav"><WorkspaceGlyph label="Dashboard" /><span className="workspace82-staff-nav-label">Dashboard</span></a>
            <button type="button" aria-label="Assigned requests" title="Assigned requests" aria-current={queueFocused && !queueStatus && !insightsOpen ? "page" : undefined} className="prism-service-nav" onClick={() => focusQueue("")}><WorkspaceGlyph label="Helpdesk" /><span className="workspace82-staff-nav-label">Assigned requests</span></button>
            {[["In Progress","In progress"],["Awaiting Verification","Awaiting verification"],["Fixed","Completed requests"]].map(([status,label]) => <button key={status} type="button" aria-current={!insightsOpen && queueStatus === status ? "page" : undefined} aria-label={label} title={label} className="prism-service-nav" onClick={() => focusQueue(status)}><WorkspaceGlyph label={status} /><span className="workspace82-staff-nav-label">{label}</span></button>)}
          <button type="button" aria-label="Service Insights" onClick={() => setInsightsOpen(true)} className="signature8-report-nav" aria-current={insightsOpen ? "page" : undefined}><WorkspaceGlyph label="Reports" /><span>Service Insights</span></button>
          </WorkspaceNav>
          <div className="workspace-sidebar-footer">
            <button type="button" aria-label="Profile Settings" title="Profile Settings" onClick={() => setProfileOpen(true)}><WorkspaceGlyph label="Profile Settings" /><span>Profile Settings</span></button>
            <button type="button" aria-label="Sign out" title="Sign out" onClick={logout}><WorkspaceGlyph label="Sign out" /><span>Sign out</span></button>
          </div>
        </div>
      </WorkspaceSidebar>
      <div className="prism-service-main flex flex-1 flex-col">
        <WorkspaceBar title="Helpdesk Dashboard" context={staff?.department} profile={{ name: staff?.name || "Helpdesk staff", detail: staff?.staffId || "Helpdesk Staff", open: () => setProfileOpen(true), logout }}
          records={requests.map((ticket) => ({
            id: ticket._id, label: "HD-" + String(ticket._id).slice(-6) + " · " + ticket.category, detail: ticket.location,
            open: () => { setQueueSearch(""); setQueueStatus(""); pickTicket(ticket._id); requestAnimationFrame(() => scrollWorkspace("selected-request")); },
          }))}>
          <NotificationBell prism previewId="workspace81-staff-notices" staffToken={staffToken} onNavigate={(link) => {
            const ticketId = new URL(link, window.location.origin).searchParams.get("ticketId");
            if (requests.some((ticket) => String(ticket._id) === ticketId)) {
              setQueueStatus(""); setQueueSearch(""); pickTicket(ticketId);
              requestAnimationFrame(() => scrollWorkspace("selected-request"));
            }
          }} />
        </WorkspaceBar>
        {profileOpen && <WorkspacePanel title="Staff account" onClose={() => setProfileOpen(false)}>
          <dl className="signature8-list"><div><dt>Name</dt><dd>{staff?.name}</dd></div><div><dt>Department</dt><dd>{staff?.department || "Campus Services"}</dd></div>{staff?.staffId && <div><dt>Staff ID</dt><dd>{staff.staffId}</dd></div>}</dl>
          <p className="signature8-empty-note">Contact Campus Administration to update your staff record.</p>
        </WorkspacePanel>}
        <main id="workspace-overview" tabIndex={-1} className="prism-overview">
          <WorkspaceHero role="staff" title={staff?.name ? "Welcome, " + staff.name : "Campus service desk"} description="Track assigned requests, submit proof and follow verification."
            context={staff?.department} actions={[
              { label: "Assigned Requests", icon: "Assigned Requests", run: () => focusQueue("") },
              { label: "In Progress", run: () => focusQueue("In Progress") },
              { label: "Awaiting verification", run: () => focusQueue("Awaiting Verification") },
              { label: "Completed Requests", icon: "Fixed requests", run: () => focusQueue("Fixed") },
            ]} />
          <section className="prism-kpi-grid" aria-label="Request metrics">
            <WorkspaceMetric accent="green" label="Assigned requests" value={requests.length} featured onClick={() => focusQueue("")} />
            <WorkspaceMetric accent="blue" label="In progress" value={requests.filter(ticket => ticket.status === "In Progress").length} onClick={() => focusQueue("In Progress")} />
            <WorkspaceMetric accent="violet" label="Awaiting verification" value={requests.filter(ticket => ticket.status === "Awaiting Verification").length} onClick={() => focusQueue("Awaiting Verification")} />
            <WorkspaceMetric accent="cyan" label="Completed requests" icon="Fixed requests" value={requests.filter(ticket => ticket.status === "Fixed").length} onClick={() => focusQueue("Fixed")} />
          </section>
          <WorkspaceInsights role="staff" expanded={insightsOpen} onOpen={() => setInsightsOpen(true)} onClose={() => setInsightsOpen(false)} tickets={requests} />
          <div className="prism-service-grid"><section id="assigned-requests" tabIndex={-1} data-prism-surface="elevated" className="p-4"><div className="flex justify-between items-center mb-3"><h2 className="font-bold text-gray-800">My Assigned Requests</h2><button type="button" className="signature8-inline-action" onClick={() => load(selectedId)}>Refresh queue</button><span className="text-xs bg-blue-100 text-blue-700 rounded-full px-2 py-1 font-bold">{visibleRequests.length} of {requests.length}</span></div>
      <div className="space-y-2 mb-3">
        <label className="block text-xs font-semibold">Search requests
          <input type="search" value={queueSearch} onChange={(e) => setQueueSearch(e.target.value)}
            placeholder="Ticket ID, category or location" className="prism-field block w-full border rounded p-2 mt-1" />
        </label>
        <label className="block text-xs font-semibold">Request status
          <select value={queueStatus} onChange={(e) => setQueueStatus(e.target.value)} className="block w-full border rounded p-2 mt-1">
            <option value="">All statuses</option>
            {[...new Set([...requests.map((ticket) => ticket.status), ...(queueStatus ? [queueStatus] : [])])].sort().map((status) => <option key={status}>{status}</option>)}
          </select>
        </label>
        {(queueSearch || queueStatus) && <button type="button" className="text-sm underline" onClick={() => { setQueueSearch(""); setQueueStatus(""); }}>Clear filters</button>}
      </div>
      {visibleRequests.length === 0 ? <WorkspaceEmpty role="staff" title={requests.length ? "No requests match your filters." : "No requests assigned yet."} /> : <div className="workspace81-ticket-table"><table>
        <thead><tr><th scope="col">Ticket</th><th scope="col">Request</th><th scope="col">Status</th></tr></thead>
        <tbody>{(allQueueRows ? visibleRequests : visibleRequests.slice(0, 5)).map((request) => <tr key={request._id} data-current={String(selectedId) === String(request._id)}>
          <td><button type="button" aria-pressed={String(selectedId) === String(request._id)} onClick={() => pickTicket(request._id)}>HD-{String(request._id).slice(-6)}</button></td>
          <td><strong>{request.category}</strong><small>{request.location}</small></td>
          <td><ServiceStatus status={request.status}/></td>
        </tr>)}</tbody>
      </table>{visibleRequests.length > 5 && <button type="button" className="signature8-inline-action" onClick={() => setAllQueueRows((current) => !current)}>{allQueueRows ? "Show recent five" : "View all matching requests"}</button>}</div>}</section>
      {selected ? <section id="selected-request" tabIndex={-1} data-prism-surface="pearl" className="p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-gray-400">Ticket HD-{String(selected._id).slice(-6)}</p><h2 className="text-xl font-bold text-gray-800 mt-1">{selected.category}</h2><p className="text-sm text-gray-500">{selected.location}</p></div><ServiceStatus status={selected.status} /></div><div className="grid md:grid-cols-2 gap-4 mt-5"><div className="bg-gray-50 rounded-xl p-4 text-sm"><p><b>Student:</b> {selected.student?.name} ({selected.student?.id_no})</p><p className="mt-2"><b>Location:</b> {selected.location}</p><p className="mt-2"><b>Problem:</b> {selected.description}</p><p className="text-xs text-gray-400 mt-3">Submitted: {formatDate(selected.createdAt)}</p></div><div><p className="text-xs font-semibold text-gray-600 mb-2">Request Photos</p>{requestPhotos.length === 0 && <p className="mt-1 text-xs text-slate-600">No request photos attached.</p>}{requestPhotos.map((url, i) => <PrivateUploadLink key={url} path={url} staffToken={staffToken} className="block text-blue-600 underline text-xs mt-1">View Request Photo {i + 1}</PrivateUploadLink>)}</div></div>
        {selected.status === "Assigned" && <div className="mt-5 rounded-xl border border-blue-200 bg-blue-50 p-4"><p className="font-semibold text-sm text-blue-900">Ready to start?</p><p className="text-xs text-blue-700 mt-1">Click Accept to officially start work. Admin and student will be notified.</p><button type="button" onClick={accept} disabled={actionBusy} className="prism-control prism-primary mt-3 text-white rounded-lg px-5 py-2.5 text-xs font-semibold disabled:opacity-50">{actionBusy ? "Starting…" : "Accept Request & Start Work"}</button></div>}
        {selected.status === "In Progress" && <form key={selected._id} onSubmit={resolve} className="mt-5 border rounded-xl p-4"><h3 className="font-bold text-gray-800">Complete Work & Submit Proof</h3><p className="text-xs text-gray-500 mt-1">Describe what you fixed, then upload 1–2 proof photos.</p><textarea aria-label="Resolution details" required minLength="10" maxLength="1000" rows="5" value={resolutionNote} onChange={(e) => setResolutionNote(e.target.value)} placeholder="Example: Replaced the damaged power cable and tested the computer successfully." className="prism-field w-full mt-3 border rounded-lg p-3 text-sm"/><input aria-label="Completion proof photos" type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={(e) => { const files = Array.from(e.target.files || []); if (files.length > 2) { e.target.value = ""; return alert("Maximum 2 proof photos."); } setProofPhotos(files); }} className="prism-field w-full mt-3 border rounded-lg p-2.5 text-xs"/><p className="text-[10px] text-gray-400 mt-1">JPG / PNG / WEBP • 5 MB each • 1–2 photos required</p><button disabled={actionBusy} className="prism-control prism-primary mt-3 text-white rounded-lg px-5 py-2.5 text-xs font-semibold disabled:opacity-50">{actionBusy ? "Submitting…" : "Submit for Admin Verification"}</button></form>}
        {selected.status === "Awaiting Verification" && <div className="mt-5 rounded-xl border border-purple-200 bg-purple-50 p-4"><p className="font-semibold text-sm text-purple-900"><WorkspaceGlyph label="Calendar" /> Awaiting Admin Verification</p><p className="text-xs text-purple-700 mt-1">Your resolution and proof photos have been sent to Admin.</p></div>}
        {selected.status === "Fixed" && <div className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4"><p className="font-semibold text-sm text-green-900"><WorkspaceGlyph label="Success" /> Request Closed</p><p className="text-xs text-green-700 mt-1">Admin verified your work.</p></div>}
        <div className="mt-4"><h3 className="font-bold text-sm text-gray-700 mb-2"><WorkspaceGlyph label="Calendar" /> Ticket Timeline</h3>{!selected.history?.length && <p className="signature8-empty-note">No timeline events have been recorded.</p>}<div className="prism-ticket-history space-y-2">{(selected.history || []).slice().reverse().map((event, i) => <div key={i} className="border rounded-lg p-3"><div className="flex justify-between"><p className="text-xs font-semibold">{event.action}</p><p className="text-[10px] text-gray-400">{formatDate(event.createdAt)}</p></div><p className="text-[10px] text-gray-500 mt-1">{event.actorName} • {event.fromStatus || "—"} → {event.toStatus || "—"}</p>{event.note && <p className="text-xs text-gray-600 mt-1 whitespace-pre-wrap">{event.note}</p>}</div>)}</div></div></section> : <section data-prism-surface="tinted" className="p-5"><WorkspaceEmpty role="staff" title="Select an assigned request." /></section>}
          </div>
          <div id="workspace81-staff-notices" />
        </main>
      </div>
    </WorkspaceShell>
  );
}
