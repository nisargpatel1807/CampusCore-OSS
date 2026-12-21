import { useEffect, useId, useRef, useState } from "react";
import axios from "axios";
import { API_ORIGIN } from "../../utils/apiOrigin";
import "./CampusAI.css";

const quickActions = [
  ["Today's Plan", "What should I prioritize today?"],
  ["Calendar", "What is on the calendar this week?"],
  ["Notifications", "Any unread notifications?"],
  ["Pending Tasks", "Show my pending tasks and overdue work."],
  ["Upcoming Events", "What are the upcoming events and holidays?"],
];
const workspaces = {
  admin: { subtitle: "Campus intelligence", action: ["Faculty Allocation", "Which subjects need faculty allocations?"] },
  teacher: { subtitle: "Faculty assistant", action: ["Evaluations", "Which submissions need evaluation?"] },
  student: { subtitle: "Academic companion", action: ["Tomorrow's Classes", "What classes do I have tomorrow?"] },
  staff: { subtitle: "Service assistant", action: ["Assigned Requests", "Which service requests need immediate attention?"] },
};
const replyStatus = {
  forbidden: "Permission required", unsupported: "Unsupported request", no_records: "No matching records",
  partial_failure: "Partial results", backend_failure: "Campus data unavailable",
};

const availability = {
  "not-configured": "Gemini is unavailable in this environment.",
  "quota-or-rate-limit": "Gemini has reached its current quota or rate limit.",
  "provider-configuration": "Gemini could not accept the current configuration.",
  timeout: "Gemini did not respond in time.",
  unavailable: "Gemini is temporarily unavailable.",
};

export function Sparkle() {
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3zM19 2v4m-2-2h4" />
  </svg>;
}

async function assistantRequest(role, token, resource, options = {}) {
  const endpoint = API_ORIGIN + "/api/campus-ai" + (role === "staff" ? "/staff/" : "/");
  const config = { signal: options.signal, headers: { Authorization: "Bearer " + token } };
  try {
    const response = options.body
      ? await axios.post(endpoint + resource, options.body, config)
      : await axios.get(endpoint + resource, config);
    return response.data;
  } catch (error) {
    throw new Error(error.response?.data?.message || "CampusCore AI could not load. Try again shortly.");
  }
}

export function CampusBriefing({ role, token, onOpen }) {
  const [briefing, setBriefing] = useState(null);
  const [failed, setFailed] = useState(false);
  const heading = useId();

  useEffect(() => {
    const controller = new AbortController();
    assistantRequest(role, token, "briefing", { signal: controller.signal }).then(setBriefing)
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [role, token]);

  return <section className="campus-ai-briefing" aria-labelledby={heading}>
    <span className="campus-ai-mark"><Sparkle /></span>
    <div>
      <h3 id={heading}>Today’s AI briefing</h3>
      <p>{briefing ? briefing.items.join(" · ") : failed ? "Campus briefing is temporarily unavailable." : "Preparing your campus summary…"}</p>
    </div>
    <button type="button" className="campus-ai-trigger" aria-haspopup="dialog" onClick={(event) => onOpen(event.currentTarget, briefing)}>
      Open briefing <span aria-hidden="true">→</span>
    </button>
  </section>;
}

const fieldName = {
  percentage: "Attendance", required: "Required", additionalClasses: "Classes to reach target", start: "Starts",
  end: "Ends", date: "Date", dueDates: "Due dates", maximum: "Maximum score",
  missingFaculty: "Missing faculty", missingDivision: "Missing division",
};
function detail(key, value) {
  if (key === "additionalClasses" && value === null) return "100% cannot be reached with future classes alone";
  if (key === "recordId") return null;
  if (value == null || value === "" || (Array.isArray(value) && !value.length)) return null;
  if (Array.isArray(value)) return value.join(", ");
  if (key === "percentage" || key === "required") return value + "%";
  if (["balance", "collected", "outstanding", "amount"].includes(key)) return "₹" + Number(value).toLocaleString("en-IN");
  return value;
}

function CampusFacts({ facts = [], onModule, canOpen }) {
  return facts.map(({ key: factKey, module, summary, items, count }) => <section key={factKey || module + summary + count} className="campus-ai-fact">
    <strong>{summary}</strong>
    <small>{module}{count > items.length ? " · showing " + items.length + " of " + count : ""}</small>
    {items.length > 0 && <ul>{items.map(({ title, recordId, status, ...values }, i) => <li key={(title || module) + i}>
      <div className="campus-ai-record-title">
        {title && <b>{title}</b>}
        {status && <small data-status={status} className="campus-ai-badge">{status}</small>}
      </div>
      <span>{Object.entries(values).map(([key, value]) => {
        const formatted = detail(key, value);
        return formatted == null ? null : <span key={key}>{fieldName[key] || key[0].toUpperCase() + key.slice(1)}: {formatted}</span>;
      })}</span>
      {recordId && canOpen(module, recordId) && <button type="button" className="campus-ai-link"
        onClick={() => onModule(module, recordId)}>{["Assigned Requests", "Helpdesk"].includes(module) ? "Open request" : "View assignment"} <span aria-hidden="true">&rarr;</span></button>}
    </li>)}</ul>}
    {canOpen(module) && <button type="button" className="campus-ai-link" onClick={() => onModule(module)}>Open {module} <span aria-hidden="true">→</span></button>}
  </section>);
}

export default function CampusAI({ role, token, open, briefing, returnFocusRef, onClose, onModule, canOpen, Panel }) {
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState(null);
  const [completed, setCompleted] = useState({});
  const [tasks, setTasks] = useState(null);
  const [showTasks, setShowTasks] = useState(false);
  const [planTitle, setPlanTitle] = useState("Daily checklist");
  const [status, setStatus] = useState("");
  const scroll = useRef(null);
  const request = useRef(null);
  const inputId = useId();
  const workspace = workspaces[role];

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    const box = scroll.current;
    if (!open || !box) return;
    const latest = [...box.querySelectorAll(".campus-ai-turn")].at(-1);
    if (!latest || failure) {
      if (failure) box.scrollTop = box.scrollHeight;
      return;
    }
    box.scrollTo({
      top: box.scrollTop + latest.getBoundingClientRect().top - box.getBoundingClientRect().top - 8,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [open, messages, pending, failure]);

  function reset() {
    request.current?.abort();
    request.current = null;
    setPending(false);
    setMessages([]);
    setFailure(null);
    setQuestion("");
    setShowTasks(false);
    setTasks(null);
    setCompleted({});
    setStatus("Conversation cleared.");
  }

  async function send(value) {
    const prompt = value.trim();
    if (!prompt || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    scroll.current?.focus({ preventScroll: true });
    setFailure(null);
    setQuestion("");
    setPending(true);
    const entry = { question: prompt };
    const history = messages.slice(-4).map((message) => ({ question: message.question }));
    setMessages((previous) => [...previous, entry]);
    try {
      const result = await assistantRequest(role, token, "chat", {
        signal: controller.signal, body: { question: prompt, history },
      });
      setMessages((previous) => previous.map((message) => message === entry ? { ...entry, result } : message));
      setStatus("Response received.");
      if (result.tasks) {
        setPlanTitle(result.window?.includes("week") ? "Weekly checklist" : "Priority checklist");
        setTasks(result.tasks);
        setShowTasks(true);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setMessages((previous) => previous.filter((message) => message !== entry));
        setFailure({ prompt, message: error.message });
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending(false);
      }
    }
  }

  async function refreshPlan() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setFailure(null);
    try {
      const result = await assistantRequest(role, token, "briefing", { signal: controller.signal });
      setPlanTitle("Daily checklist");
      setTasks(result.tasks);
      setShowTasks(true);
      setStatus("Daily checklist refreshed.");
    } catch (error) {
      if (!controller.signal.aborted) setFailure({ message: error.message });
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending(false);
      }
    }
  }

  if (!open) return null;
  const daily = tasks || briefing?.tasks || [];
  return <Panel portal headerOverlay variant="assistant" title="CampusCore AI" onClose={onClose} returnFocusRef={returnFocusRef}>
    <div className="campus-ai-pane">
      <div className="campus-ai-toolbar">
        <p><span className="campus-ai-mark"><Sparkle /></span><strong>{workspace.subtitle}</strong></p>
        <button type="button" onClick={reset}>New chat</button>
      </div>
      <div className="campus-ai-scroll" ref={scroll} tabIndex={0} aria-label="Conversation">
        {!messages.length && <div className="campus-ai-intro">
          <p>{briefing?.items?.join(" · ") || "Ask about your CampusCore workspace, or build a checklist for today."}</p>
          {briefing?.providerConfigured === false && <small>{availability["not-configured"]} Verified summaries are available.</small>}
          <div className="campus-ai-suggestions" aria-label="Suggested campus questions">
            {[...quickActions.filter(([label]) => role !== "staff" || !["Calendar", "Upcoming Events"].includes(label)), workspace.action]
              .map(([label, prompt]) => <button key={label} type="button" disabled={pending} onClick={() => send(prompt)}>{label}</button>)}
          </div>
        </div>}
        {messages.map(({ question: asked, result }, index) => <div className="campus-ai-turn" key={index}>
          <p className="campus-ai-question">{asked}</p>
          {result && <div className="campus-ai-answer">
            <div className="campus-ai-result-meta">
              <small>{result.facts.length ? "Campus records" : "CampusCore assistant"} &middot; <time dateTime={result.asOf}>{new Date(result.asOf).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</time></small>
              {replyStatus[result.status] && <small className="campus-ai-badge">{replyStatus[result.status]}</small>}
            </div>
            <p>{result.text}</p>
            <CampusFacts facts={result.facts} onModule={onModule} canOpen={canOpen} />
            {result.recommendation && <section className="campus-ai-advice"><strong>Gemini recommendation</strong><p>{result.recommendation}</p></section>}
            {result.unavailableSources?.length > 0 && <small>Unavailable: {result.unavailableSources.join(", ")}</small>}
            {result.availability && <small>{availability[result.availability] || availability.unavailable}</small>}
            <button type="button" className="campus-ai-link" onClick={async () => {
              const answer = [result.text, ...result.facts.map((fact) => fact.summary + (fact.items.length ? "\n" + fact.items.map((item) => Object.entries(item).map(([key, val]) => key === "recordId" || val == null ? "" : key + ": " + val).filter(Boolean).join(" · ")).join("\n") : "")), result.recommendation].filter(Boolean).join("\n\n");
              try { await navigator.clipboard.writeText(answer); setStatus("Response copied."); }
              catch { setStatus("Clipboard is unavailable."); }
            }}>Copy response</button>
          </div>}
        </div>)}
        {showTasks && <section className="campus-ai-fact">
          <strong>{planTitle}</strong>
          <small>Personal checklist for this session.</small>
          {daily.length ? daily.map((task) => <div className="campus-ai-task" key={task.id + task.title}>
            <label><input type="checkbox" checked={Boolean(completed[task.id + task.title])}
              onChange={(event) => setCompleted({ ...completed, [task.id + task.title]: event.target.checked })} />
              <span>{task.title}<small>{[task.reason, task.priority, task.deadline, task.minutes && task.minutes + " min"].filter(Boolean).join(" · ")}</small></span>
            </label>
            {canOpen(task.module, task.recordId) || canOpen(task.module) ? <button type="button" className="campus-ai-link" onClick={() => onModule(task.module, canOpen(task.module, task.recordId) ? task.recordId : undefined)}>{task.module} →</button> : null}
          </div>) : <p>No priority tasks found in your current records.</p>}
        </section>}
        {pending && <p className="campus-ai-pending" role="status">Checking CampusCore…</p>}
        {failure && <div className="campus-ai-failure" role="alert">{failure.message}
          <button type="button" onClick={() => failure.prompt ? send(failure.prompt) : refreshPlan()}>Retry</button>
        </div>}
      </div>
      <form className="campus-ai-compose" onSubmit={(event) => { event.preventDefault(); send(question); }}>
        <div className="campus-ai-form-actions">
          <button type="button" onClick={refreshPlan} disabled={pending}>{showTasks ? "Refresh daily checklist" : "Build daily checklist"}</button>
          {messages.length > 0 && <button type="button" onClick={reset}>Clear conversation</button>}
        </div>
        <label htmlFor={inputId} className="sr-only">Ask CampusCore AI</label>
        <textarea id={inputId} rows="2" placeholder="Ask about your workspace…" value={question}
          maxLength={1200} onChange={(event) => setQuestion(event.target.value)} />
        <button type="submit" className="campus-ai-send" disabled={pending || !question.trim()}>Send</button>
        <span aria-live="polite" className="sr-only">{status}</span>
      </form>
    </div>
  </Panel>;
}
