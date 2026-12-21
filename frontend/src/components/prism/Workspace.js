import { PrivateUploadImage } from "../PrivateUpload";
import { createPortal } from "react-dom";
import CloseButton from "./CloseButton";
import AnchoredOverlay from "./AnchoredOverlay";
import { Children, cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import "./Workspace.css";
import "./WorkspaceFinishing.css";
import "./Effects.css";
import "./Fusion.css";
import "./Signature.css";
import "./FusionNext.css";
import "./SignatureWorkspace.css";
import "./ReferenceWorkspace.css";
import "./WorkspaceRefinement.css";
import "./WorkspaceOverlays.css";
import WorkspaceHelp from "./WorkspaceHelp";
import { useCampusDate } from "./campusDate";
import { matchRecords } from "./workspaceData";
import useOverlayExit from "./useOverlayExit";
import CampusAI, { CampusBriefing, Sparkle } from "./CampusAI";

const Navigation = createContext(null);

const assistantDestinations = {
  Calendar: /^Academic Calendar$|^Manage Calendar$/i, Timetable: /timetable/i,
  Assignments: /^Assignments$/i, Quizzes: /quiz/i,
  Attendance: /Attendance Details|Attendance Reports?/i, "Study Materials": /^Study Materials$/i,
  "Course Tracker": /course tracker|syllabus/i, "Study Planner": /study planner/i,
  Fees: /fee/i, Results: /result/i, Counseling: /counsel/i, Helpdesk: /helpdesk|service request/i,
  Notices: /notice/i, "My Classes": /^My Subjects$/i,
  Students: /view (?:& edit )?students|manage students|student management|student records/i, Subjects: /^My Subjects$/i,
  "Academic Structure": /^Department Management$|^My Subjects$/i,
  Faculty: /view (?:& edit )?teachers|manage teachers/i,
  Reports: /reports & analytics|class analytics|my performance|service insights/i,
  "Assigned Requests": /^Assigned requests$/i,
};

export function WorkspaceShell({ role, className, children, assistantToken, assistantRecordAction }) {
  const [open, setOpen] = useState(false);
  const navigationId = useId();
  const opener = useRef(null);
  const panel = useRef(null);
  const shell = useRef(null);
  const assistantReturn = useRef(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [briefing, setBriefing] = useState(null);

  useEffect(() => {
    setAssistantOpen(false);
    setBriefing(null);
  }, [assistantToken]);

  function openAssistant(trigger, latestBriefing) {
    assistantReturn.current = trigger;
    if (latestBriefing) setBriefing(latestBriefing);
    setAssistantOpen(true);
  }

  function assistantDestination(module, recordId) {
    if (recordId && /^[a-f0-9]{24}$/i.test(recordId)) return assistantRecordAction?.(module, recordId);
    if (module === "Notifications") {
      const button = shell.current?.querySelector('button[aria-label="Notifications"]');
      return button && (() => { if (button.getAttribute("aria-expanded") !== "true") button.click(); });
    }
    if (role === "admin" && module === "Subjects") return () => scrollWorkspace("master-subject-heading");
    return readNav(panel).find((record) => assistantDestinations[module]?.test(record.label))?.open;
  }

  function followAssistantModule(module, recordId) {
    const destination = assistantDestination(module, recordId);
    if (!destination) return;
    setAssistantOpen(false);
    requestAnimationFrame(destination);
  }

  function close() {
    setOpen(false);
    opener.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia("(min-width: 768px)");
    const dismiss = (event) => { if (event.matches) setOpen(false); };
    desktop.addEventListener?.("change", dismiss);
    panel.current?.querySelector("nav button, nav a")?.focus();
    return () => desktop.removeEventListener?.("change", dismiss);
  }, [open]);

  return (
    <Navigation.Provider value={{ role, open, navigationId, opener, panel, shell, shellClass: className, close, setOpen, assistantToken, openAssistant }}>
      <div ref={shell} className={`prism-workspace-shell ${className || ""}`} data-prism-role={role}>
        {open && <button type="button" className="prism-drawer-backdrop" aria-label="Close workspace menu" onClick={close} />}
        {children}
        {assistantToken && <>
          <button type="button" className="campus-ai-float" aria-label="Open CampusCore AI" aria-haspopup="dialog"
            onClick={(event) => openAssistant(event.currentTarget)}><Sparkle /></button>
          <CampusAI key={assistantToken} role={role} token={assistantToken} open={assistantOpen} briefing={briefing}
            returnFocusRef={assistantReturn} onClose={() => setAssistantOpen(false)} Panel={WorkspacePanel}
            onModule={followAssistantModule} canOpen={(module, recordId) => Boolean(assistantDestination(module, recordId))} />
        </>}
      </div>
    </Navigation.Provider>
  );
}

export function WorkspaceBrand({ title }) {
  return (
    <div className="workspace-brand">
      <div className="workspace-brand-identity">
        <img src="/brand/campuscore-icon.svg" alt="" width="34" height="34" />
        <div className="workspace-brand-copy"><strong>CampusCore</strong><small>Smart Campus Management</small></div>
        <span className="sr-only workspace-brand-icon-label">CampusCore</span>
      </div>
      <div className="workspace-brand-role">{title}</div>
    </div>
  );
}

export function WorkspaceSidebar({ children, className }) {
  const { role, navigationId, panel, open, close } = useContext(Navigation);
  return (
    <aside id={navigationId} ref={panel} className={`prism-sidebar ${className}`}
      data-drawer-open={open} aria-label="Workspace navigation"
      onKeyDown={(event) => {
        if (!open) return;
        if (event.key === "Escape") close();
        if (event.key === "Tab") keepTabInside(panel.current, event);
      }}
      onClick={(event) => { if (open && event.target.closest("nav button, nav a, .cc-profile-settings-button, .cc-nav-button")) close(); }}>
      <CloseButton type="button" className="prism-drawer-close" aria-label="Close workspace menu" onClick={close}></CloseButton>
      {children}
      <div className="workspace81-sidebar-scene" aria-hidden="true" />
    </aside>
  );
}

const navGroups = {
  admin: [["Students", /\bstudent/i], ["Teachers", /teacher|assign subject/i], ["Courses & Subjects", /course|subject/i], ["Academic Management", /attendance|division|calendar|notices/i]],
  teacher: [["Exams & Evaluations", /quiz|result|cec/i], ["Attendance Records", /attendance history|attendance report/i], ["Communication", /calendar|counsel/i]],
  student: [["Learning Tools", /quiz|planner|tracker/i], ["Communication", /counsel|notices|calendar/i]],
};

export function WorkspaceNav({ children, ...props }) {
  const { role } = useContext(Navigation);
  const [flyout, setFlyout] = useState(null);
  const flyoutRef = useRef(null);
  const dismissFlyout = () => { flyout?.trigger.focus(); setFlyout(null); };
  useEffect(() => {
    if (!flyout) return;
    flyoutRef.current?.querySelector("button")?.focus();
    const dismiss = (event) => {
      if (!flyoutRef.current?.contains(event.target) && !flyout.trigger.contains(event.target)) setFlyout(null);
    };
    const resize = () => setFlyout(null);
    document.addEventListener("pointerdown", dismiss);
    window.addEventListener("resize", resize);
    return () => { document.removeEventListener("pointerdown", dismiss); window.removeEventListener("resize", resize); };
  }, [flyout]);
  const groups = navGroups[role] || [];
  const items = Children.toArray(children).flatMap((child) => child.type === "div" ? Children.toArray(child.props.children) : child)
    .filter((child) => isValidElement(child) && (child.type === "button" || child.type === "a"));
  const active = [...items].reverse().find((child) => child.props["aria-current"] === "page")
    || [...items].reverse().find((child) => (child.props.className || "").split(/\s+/).includes("bg-white"));
  const entries = items.map((child, index) => {
    const label = child.props["aria-label"] || child.props.title;
    return cloneElement(child, {
      key: label || child.props.href || "nav-" + index,
      title: child.props.title || label,
      className: (child.props.className || "") + " workspace-nav-item",
      "aria-current": child === active ? "page" : undefined,
    });
  });
  if (!groups.length) return <nav {...props}>{entries}</nav>;
  const grouped = groups.map(([name]) => ({ name, entries: [] }));
  const ungrouped = [];
  for (const entry of entries) {
    const index = groups.findIndex(([, pattern]) => pattern.test(entry.props["aria-label"] || ""));
    (index < 0 ? ungrouped : grouped[index].entries).push(entry);
  }
  const primary = ungrouped.filter((entry) => /dashboard/i.test(entry.props["aria-label"] || ""));
  const destinations = ungrouped.filter((entry) => !primary.includes(entry));
  const direct = role === "admin" ? [] : destinations.filter((entry) => !/analytics|performance|reports/i.test(entry.props["aria-label"] || ""));
  return <nav {...props}>{primary}{direct}{grouped.map(({ name, entries: items }) => items.length > 0 && (
    <details className="signature8-nav-group" key={name} open={items.some((item) => item.props["aria-current"] === "page") || undefined}>
      <summary className="workspace-nav-item" title={name} aria-label={name} onClick={(event) => {
        const trigger = event.currentTarget;
        const sidebar = trigger.closest(".cc-sidebar-collapsed");
        if (!sidebar || sidebar.dataset.drawerOpen === "true") return;
        event.preventDefault();
        const bounds = trigger.getBoundingClientRect();
        setFlyout((current) => current?.name === name ? null : ({ name, items, trigger, left: bounds.right + 9, top: Math.min(bounds.top, Math.max(8, window.innerHeight - 240)) }));
      }}><WorkspaceGlyph label={name} /><span>{name}</span><WorkspaceGlyph label="Chevron down" /></summary>{items}
    </details>
  ))}{destinations.filter((entry) => !direct.includes(entry))}
    {flyout && createPortal(<div className="prism-workspace-shell workspace82-portal" data-prism-role={role}>
      <section ref={flyoutRef} className="workspace82-sidebar-flyout" style={{ top: flyout.top, left: flyout.left }} aria-label={flyout.name} onKeyDown={(event) => {
        if (event.key === "Escape") { event.stopPropagation(); dismissFlyout(); }
        if (event.key === "Tab") keepTabInside(flyoutRef.current, event);
      }}><strong>{flyout.name}</strong>{flyout.items.map((item) => cloneElement(item, { onClick: (event) => { dismissFlyout(); item.props.onClick?.(event); } }))}</section>
    </div>, document.body)}
  </nav>;
}

const searchPrompts = {
  admin: "Search records and modules",
  teacher: "Search classes and coursework",
  student: "Search subjects and coursework",
  staff: "Search assigned requests",
};

function readNav(panel) {
  return Array.from(panel.current?.querySelectorAll("nav button, nav a, button[aria-label='Profile Settings'], button[aria-label='Profile & Security']") || [])
    .filter((element) => !element.disabled)
    .map((element) => ({
      label: element.getAttribute("aria-label") || element.textContent.trim(),
      detail: "Workspace navigation",
      open: () => element.click(),
    }));
}

export function scrollWorkspace(id) {
  const element = document.getElementById(id);
  element?.focus({ preventScroll: true });
  element?.scrollIntoView({ block: "start" });
}

export function WorkspacePanel({
  title, onClose, children, portal = false, wide = false, headerOverlay = false, initialFocusRef, returnFocusRef, variant,
}) {
  const workspace = useContext(Navigation);
  const portalRoot = useRef(null);
  useEffect(() => {
    if (!headerOverlay) return;
    const viewport = window.visualViewport;
    const root = portalRoot.current;
    function position() {
      if (!viewport || !root) return;
      root.style.setProperty("--workspace-visual-height", viewport.height + "px");
      root.style.setProperty("--workspace-visual-width", viewport.width + "px");
      root.style.setProperty("--workspace-visual-top", viewport.offsetTop + "px");
      root.style.setProperty("--workspace-visual-left", viewport.offsetLeft + "px");
    }
    position();
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    return () => {
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
    };
  }, [headerOverlay]);

  const dialog = <WorkspaceDialog
    className={`fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/40 p-2 md:p-5 ${portal ? "workspace82-centered-dialog" : ""} ${headerOverlay ? "workspace-header-dialog" : ""} ${variant === "assistant" ? "campus-ai-dialog" : ""}`}
    embeddedPortal={portal} initialFocusRef={initialFocusRef} returnFocusRef={returnFocusRef}
    onClick={headerOverlay ? (event) => { if (event.target === event.currentTarget) onClose(); } : undefined}>
    <div className={`signature8-dialog rounded-xl shadow-xl ${wide ? "workspace82-wide-dialog" : ""}`}>
      <div className="signature8-dialog-header"><h2>{title}</h2><CloseButton aria-label="Close" onClick={onClose} /></div>
      {headerOverlay ? <div className="workspace-header-dialog-body">{children}</div> : children}
    </div>
  </WorkspaceDialog>;
  return portal ? createPortal(
    <div ref={portalRoot} className={`prism-workspace-shell ${headerOverlay ? "workspace-overlay-root workspace-overlay-modal" : "workspace82-portal"}`} data-prism-role={workspace?.role}>{dialog}</div>,
    document.body,
  ) : dialog;
}

export function WorkspaceBar({ className = "", title, context, crumb = "Overview", standalone = false, children, profile, records = [], searchRecords }) {
  const { role, open, navigationId, opener, panel, setOpen, assistantToken, openAssistant } = useContext(Navigation);
  const [tool, setTool] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [remote, setRemote] = useState({ items: [], status: "" });
  const [nav, setNav] = useState([]);
  const searchButton = useRef(null);
  const helpButton = useRef(null);
  const profileButton = useRef(null);
  const profilePanel = useRef(null);
  const profilePanelId = useId();
  const modalReturnFocus = useRef(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const dismissProfile = useCallback((restore) => {
    setProfileOpen(false);
    if (restore) profileButton.current?.focus({ preventScroll: true });
  }, []);
  const input = useRef(null);
  const hasTools = Boolean(profile);

  function openTool(next, trigger) {
    modalReturnFocus.current = trigger || (next === "search" ? searchButton.current : helpButton.current);
    setProfileOpen(false);
    if (next === "search") setNav(readNav(panel));
    setQuery("");
    setSelected(0);
    setTool(next);
  }

  useEffect(() => {
    if (!hasTools) return;
    const shortcut = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !document.querySelector('[aria-modal="true"]')) {
        event.preventDefault();
        searchButton.current?.click();
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [hasTools]);

  useEffect(() => {
    if (tool !== "search" || !searchRecords || query.trim().length < 2) {
      setRemote({ items: [], status: "" });
      return;
    }
    const controller = new AbortController();
    setRemote({ items: [], status: "Searching campus records…" });
    const timer = setTimeout(() => {
      searchRecords(query.trim(), controller.signal).then((items) => {
        if (!controller.signal.aborted) setRemote({ items, status: "" });
      }).catch(() => {
        if (!controller.signal.aborted) setRemote({ items: [], status: "Campus records could not be loaded. Workspace navigation is still available." });
      });
    }, 240);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [tool, query, searchRecords]);

  const matches = matchRecords([...nav, ...records, ...remote.items], query);
  const active = Math.min(selected, matches.length - 1);
  const follow = ({ open: action }) => {
    setTool("");
    requestAnimationFrame(action);
  };
  return (
    <header className={`prism-workspace-bar ${className}`}>
      <div className="prism-workspace-context">
        {!standalone && <button type="button" className="prism-drawer-toggle" ref={opener} aria-label="Workspace menu"
          aria-controls={navigationId} aria-expanded={open} onClick={() => setOpen(!open)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>}
        <div>
          <nav className="prism-context-trail" aria-label="Breadcrumb">
            {hasTools ? <button type="button" className="signature8-overview-link" aria-label="Workspace home" onClick={() => scrollWorkspace("workspace-overview")}><WorkspaceGlyph label="Dashboard" /><span>CampusCore</span></button> : <span>CampusCore</span>}
            <WorkspaceGlyph label="Chevron right" /><span aria-current="page">{crumb}</span>
          </nav>
          <h1>{title}</h1>{context && <p className="prism-workspace-course">{context}</p>}
        </div>
      </div>
      {hasTools ? <div className="signature8-toolbar">
        <button type="button" className="signature8-search-trigger" ref={searchButton} aria-label="Search workspace" aria-haspopup="dialog" onClick={() => openTool("search")}>
          <WorkspaceGlyph label="Search" /><span>{searchPrompts[role]}</span><kbd>Ctrl + K</kbd>
        </button>
        {assistantToken && <button type="button" className="campus-ai-trigger campus-ai-topbar" aria-label="Ask AI" aria-haspopup="dialog"
          onClick={(event) => openAssistant(event.currentTarget)}><Sparkle /><span>Ask AI</span></button>}
        {children}
        <button ref={helpButton} type="button" className="signature8-help-trigger" aria-label="Workspace help" aria-haspopup="dialog" onClick={() => openTool("help")}>
          <WorkspaceGlyph label="Help" />
        </button>
        <button type="button" ref={profileButton} className="signature8-profile-trigger" aria-label="Account menu"
          aria-expanded={profileOpen} aria-controls={profileOpen ? profilePanelId : undefined}
          onClick={() => setProfileOpen((value) => !value)}>
          <span className="signature8-avatar">{profile.photo ? <PrivateUploadImage path={profile.photo} alt="" /> : null}<span>{(profile.name || "C")[0]}</span></span>
          <span className="signature8-profile-identity"><strong className="signature8-profile-name" title={profile.name}>{profile.name}</strong>{profile.detail && <small>{profile.detail}</small>}</span><WorkspaceGlyph label="Chevron down" />
        </button>
        {profileOpen && <AnchoredOverlay anchorRef={profileButton} overlayRef={profilePanel} onDismiss={dismissProfile} width={240}>
          <section ref={profilePanel} id={profilePanelId} tabIndex={-1} aria-label="Account menu" className="workspace-anchored-panel workspace-profile-panel">
            <ul>
              {profile.open && <li><button type="button" aria-label="Open profile settings" onClick={() => { dismissProfile(true); profile.open(); }}>Profile &amp; security</button></li>}
              <li className="signature8-help-mobile"><button type="button" onClick={() => openTool("help", profileButton.current)}>Workspace help</button></li>
              <li><button type="button" onClick={() => { dismissProfile(false); if (profile.logout) profile.logout(); else panel.current?.querySelector('[aria-label="Sign Out"]')?.click(); }}>{role === "staff" ? "End session" : "Sign out"}</button></li>
            </ul>
          </section>
        </AnchoredOverlay>}
      </div> : children}
      {tool === "search" && <WorkspacePanel portal headerOverlay title="Search workspace" initialFocusRef={input} returnFocusRef={modalReturnFocus} onClose={() => setTool("")}>
        <form onSubmit={(event) => { event.preventDefault(); if (active >= 0) follow(matches[active]); }}>
          <input type="search" ref={input} aria-label="Search workspace records and modules" placeholder={searchPrompts[role]} value={query}
            onChange={(event) => { setQuery(event.target.value); setSelected(0); }} onKeyDown={(event) => {
              if (!matches.length || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
              event.preventDefault();
              const index = (active + matches.length + (event.key === "ArrowDown" ? 1 : -1)) % matches.length;
              setSelected(index);
              event.currentTarget.form.querySelectorAll(".signature8-search-list button")[index]?.scrollIntoView({ block: "nearest" });
            }} />
          {remote.status && <p className="text-sm mt-2" role="status">{remote.status}</p>}
          {!matches.length && !remote.status && <p className="text-sm mt-2" role="status">No matching records or modules.</p>}
          <ul className="signature8-search-list">{matches.map((item, index) => <li key={item.id || item.label}>
            <button type="button" aria-current={index === active ? "true" : undefined} onClick={() => follow(item)}>
              <strong>{item.label}</strong><small>{item.detail}</small>
            </button>
          </li>)}</ul>
        </form>
      </WorkspacePanel>}
      {tool === "help" && <WorkspacePanel portal headerOverlay title="Workspace Help Center" returnFocusRef={modalReturnFocus} onClose={() => setTool("")}>
        <WorkspaceHelp role={role} />
      </WorkspacePanel>}
    </header>
  );
}

export function WorkspaceHero({ role, title, description, context, actions }) {
  const { panel, assistantToken, openAssistant } = useContext(Navigation);
  const date = useCampusDate();
  const banner = <section className="prism-workspace-hero" data-prism-surface="aurora">
    <div><h2>{title}</h2><p>{description}</p>{actions && <div className="signature8-hero-meta">
      <span><WorkspaceGlyph label="Calendar" /><time dateTime={date.key}>{date.label}</time></span>{context && <span><WorkspaceGlyph label="Course" />{context}</span>}
    </div>}</div>
    {actions && <svg className="workspace81-banner-wave" viewBox="0 0 800 200" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H680C523 46 561 180 408 170 332 165 311 200 276 200H0Z"/><path d="M0 0H598C473 57 498 158 379 160 295 163 247 173 205 200H0Z"/></svg>}
    <img src={actions ? "/prism/signature-campus.svg" : "/prism/fusion-" + role + ".svg"} alt="" width="500" height="220" fetchPriority="high" />
  </section>;
  if (!actions) return banner;
  return <><div className="signature8-lead">{banner}
    <section className="signature8-quick" aria-label="Quick actions">
      <h3><WorkspaceGlyph label="Quick actions" /> Quick actions</h3>
      <div className="signature8-quick-grid">{actions.map(({ label, accessibleLabel, icon, nav, run }) => (
        <button key={label} type="button" aria-label={accessibleLabel} onClick={run || (() => readNav(panel).find((entry) => entry.label === (nav || label))?.open())}>
          <span className="workspace81-tile-icon"><WorkspaceGlyph label={icon || label} /></span><span>{label}</span>
        </button>
      ))}</div>
    </section>
  </div>
    {assistantToken && <CampusBriefing key={assistantToken} role={role} token={assistantToken} onOpen={openAssistant} />}
  </>;
}


function MetricNumber({ value }) {
  const output = useRef(null);
  const previous = useRef(value);

  useEffect(() => {
    const start = previous.current;
    previous.current = value;
    if (!Number.isSafeInteger(value) || !Number.isSafeInteger(start) || start === value ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const node = output.current;
    let frame;
    let origin;
    function tick(now) {
      origin ??= now;
      const fraction = Math.min(1, (now - origin) / 260);
      node.textContent = Math.round(start + (value - start) * (1 - (1 - fraction) ** 3));
      if (fraction < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <><span className="sr-only">{value}</span><span ref={output} aria-hidden="true">{value}</span></>;
}

export function WorkspaceMetric({ label, value, detail, icon, accent, featured = false, onClick, progress, tone }) {
  const Element = onClick ? "button" : "section";
  function positionSpotlight(event) {
    if (event.pointerType !== "mouse") return;
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--spot-x", (event.clientX - rect.left) + "px");
    event.currentTarget.style.setProperty("--spot-y", (event.clientY - rect.top) + "px");
  }
  return (
    <Element className={"prism-kpi" + (featured ? " prism-spotlight" : "")}
      data-featured={featured || undefined} data-workspace-accent={accent} data-metric-tone={tone} onPointerMove={featured ? positionSpotlight : undefined}
      {...(onClick ? { type: "button", onClick } : {})}>
      <span className="workspace81-kpi-icon"><WorkspaceGlyph label={icon || label} /></span>
      <span className="prism-kpi-label"><strong>{label}</strong></span>
      <span className="prism-kpi-value"><MetricNumber value={value} /></span>
      {detail && <span className="prism-kpi-detail">{detail}</span>}
      {progress != null && <WorkspaceProgress value={progress} variant="ring" label={label} />}
    </Element>
  );
}

export function WorkspaceProgress({ value, label, variant = "linear" }) {
  const bounded = Math.max(0, Math.min(100, Number(value) || 0));
  const ring = variant === "ring";
  return <span className={ring ? "prism-progress-ring" : "prism-progress"} data-progress-style={variant}
    role="progressbar" aria-label={label} aria-valuenow={bounded}
    style={ring ? { "--prism-progress-angle": bounded + "%" } : undefined}>
    {!ring && <span style={{ width: bounded + "%" }} />}
  </span>;
}

export function WorkspaceEmpty({ role, title, description }) {
  return (
    <div className="prism-empty-state">
      <img src={"/prism/empty-" + role + ".svg"} alt="" loading="lazy" width="104" height="64" />
      <strong>{title}</strong>
      {description && <p>{description}</p>}
    </div>
  );
}

const moduleThemes = [
  [/attendance|calendar|timetable/i, "schedule"],
  [/assignment|quiz|result|assessment/i, "coursework"],
  [/fee|invoice|payment/i, "finance"],
  [/helpdesk|ticket|repair|request/i, "service"],
  [/profile|password|account/i, "account"],
  [/subject|course|division|department|material/i, "academic"],
];

const overlays = [];
const overlayLocks = new Map();
function lockOverlayBackground(element) {
  if (!element) return () => {};
  const current = overlayLocks.get(element) || { requests: 0, wasInert: element.inert };
  current.requests++;
  element.inert = true;
  overlayLocks.set(element, current);
  return () => {
    current.requests--;
    if (current.requests) return;
    element.inert = current.wasInert;
    overlayLocks.delete(element);
  };
}
const tabStops = 'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';

function keepTabInside(container, event) {
  const stops = Array.from(container.querySelectorAll(tabStops)).filter((node) =>
    node.getClientRects().length && !node.closest("[inert]") && node.tabIndex >= 0);
  const target = document.activeElement;
  const edge = event.shiftKey ? stops[0] : stops.at(-1);
  if (!stops.length || !stops.includes(target) || target === edge) {
    event.preventDefault();
    (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
  }
}

export function WorkspaceDialog({ children, className, initialFocusRef, returnFocusRef, embeddedPortal = false, ...props }) {
  const navigation = useContext(Navigation);
  const ref = useRef(null);
  useOverlayExit(ref, className?.includes("workspace-header-dialog") ? "header" : "dialog");
  const labelId = useId();

  useEffect(() => {
    const overlay = ref.current;
    const caller = returnFocusRef?.current || document.activeElement;
    const workspace = navigation?.shell?.current || overlay.closest(".prism-workspace-shell");
    const previousOverlay = overlays.at(-1);
    const heading = overlay.querySelector("h1,h2,h3,h4");
    const originalId = heading?.id;
    if (heading) {
      if (!heading.id) heading.id = labelId;
      overlay.setAttribute("aria-labelledby", heading.id);
      const theme = moduleThemes.find(([pattern]) => pattern.test(heading.textContent))?.[1];
      if (theme) overlay.dataset.fusionModule = theme;
    }
    overlays.push(overlay);
    const unlockWorkspace = workspace?.contains(overlay) ? () => {} : lockOverlayBackground(workspace);
    const unlockParent = previousOverlay && !previousOverlay.contains(overlay) ? lockOverlayBackground(previousOverlay) : () => {};
    if (!overlay.contains(document.activeElement)) (initialFocusRef?.current || overlay).focus({ preventScroll: true });
    return () => {
      unlockParent();
      unlockWorkspace();
      const i = overlays.indexOf(overlay);
      if (i !== -1) overlays.splice(i, 1);
      if (heading && !originalId && heading.id === labelId) heading.removeAttribute("id");
      const topmost = overlays.at(-1);
      if (caller?.isConnected && caller.getClientRects().length && (!topmost || topmost.contains(caller))) {
        if (caller.closest("[inert]")) queueMicrotask(() => {
          if (caller.isConnected && !caller.closest("[inert]")) caller.focus({ preventScroll: true });
        });
        else caller.focus({ preventScroll: true });
      } else if (topmost?.isConnected) {
        topmost.focus({ preventScroll: true });
      } else {
        workspace?.querySelector(".prism-drawer-toggle")?.focus({ preventScroll: true });
      }
    };
  }, [initialFocusRef, labelId, returnFocusRef, navigation?.shell]);

  function containFocus(event) {
    const overlay = ref.current;
    if (event.defaultPrevented || overlays.at(-1) !== overlay || event.target.closest("dialog[open]")) return;
    if (event.key === "Tab") keepTabInside(overlay, event);
    if (event.key === "Escape") {
      const close = Array.from(overlay.querySelectorAll("button.phase5-close:not(:disabled)"))
        .find((button) => button.closest(".prism-workspace-dialog") === overlay && button.getClientRects().length);
      if (close) {
        event.preventDefault();
        event.stopPropagation();
        close.click();
      }
    }
  }
  const dialog = <div {...props} ref={ref} className={`prism-workspace-dialog ${className}`} role="dialog"
    aria-modal="true" tabIndex={-1} onKeyDown={containFocus}>
    {children}
  </div>;
  return navigation && !embeddedPortal
    ? createPortal(<div className={`prism-workspace-shell workspace-overlay-root workspace-overlay-workflow ${navigation.shellClass || ""}`} data-prism-role={navigation.role}>{dialog}</div>, document.body)
    : dialog;
}


const glyphs = [
  [/verification/i, "M12 3c3 2 6 3 8 3v6c0 4-3 7-8 9-5-2-8-5-8-9V6c2 0 5-1 8-3zm-4 9 3 3 5-5"],
  [/fixed requests/i, "M5 12l5 5L20 7"],
  [/^assigned requests$/i, "M4 4h16v16H4zM4 14h5l1 2h4l1-2h5M8 8h8"],
  [/chevron down/i, "m6 9 6 6 6-6"],
  [/^help$/i, "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zm-13-3a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.01"],
  [/^add$|enroll/i, "M12 5v14M5 12h14"],
  [/cap|degree/i, "m2 9 10-5 10 5-10 5-10-5Zm4 2v6c3 3 9 3 12 0v-6m3-1v7"],
  [/course|subject/i, "m12 4 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 17l9 5 9-5"],
  [/quick actions/i, "m13 2-9 12h7l-1 8 10-12h-7l1-8z"],
  [/chevron right/i, "m9 6 6 6-6 6"],
  [/chevron left/i, "m15 6-6 6 6 6"],
  [/notification|bell/i, "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 10h18c0-3-3-3-3-10m-8 13a2 2 0 0 0 4 0"],
  [/attachment|paperclip/i, "m20 11-8 8a5 5 0 0 1-7-7l9-9a3 3 0 0 1 4 4l-9 9a1 1 0 0 1-2-2l8-8"],
  [/download/i, "M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"],
  [/upload/i, "M12 16V4m-4 4 4-4 4 4M4 16v5h16v-5"],
  [/close/i, "m6 6 12 12M6 18 18 6"],
  [/search/i, "M15.5 15.5 21 21M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0z"],
  [/edit/i, "m14 6 4 4M4 20l1-5L17 3l4 4-12 12z"],
  [/delete/i, "M4 7h16m-2 0-1 14H7L6 7m3 0V4h6v3m-5 4v6m4-6v6"],
  [/warning/i, "M12 3 2.5 20h19L12 3zm0 6v5m0 3h.01"],
  [/success/i, "m5 12 4 4L19 6"],
  [/target|quiz/i, "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zm-5 0a4 4 0 1 1-8 0 4 4 0 0 1 8 0z"],
  [/dashboard/i, "M3 11l9-8 9 8v10h-6v-7H9v7H3z"],
  [/sign out/i, "M11 4H4v16h7m0-8h10m-4-4 4 4-4 4"],
  [/profile|settings/i, "M4 21v-3a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v3M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z"],
  [/attendance/i, "M8 4h8m-9 2H4v15h16V6h-3M8 14l3 3 5-6"],
  [/timetable|calendar/i, "M4 5h16v16H4zM4 10h16M8 3v4m8-4v4m-8 7h2m4 0h2m-8 4h2"],
  [/fees/i, "M3 6h18v12H3zm0 4h18M6 15h6"],
  [/student|teacher|faculty|counsel/i, "M3 21v-3a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v3m6 0v-3a5 5 0 0 0-4-5M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm3-4a4 4 0 0 1 0 8"],
  [/department|division/i, "M3 21h18M6 21V9h12v12M3 9l9-6 9 6m-12 4v4m6-4v4"],
  [/service|helpdesk/i, "M4 15v-3a8 8 0 0 1 16 0v3m-16-2H3v5h5v-5H4zm16 0h1v5h-5v-5h4zm0 5c0 3-3 3-7 3"],
  [/announce/i, "M4 10v5h4l12 5V5L8 10zm4 5v4h4m8-7h2"],
  [/result|report|progress/i, "M4 3v17h17M8 16v-4m5 4V8m5 8V5"],
  [/course|subject|material/i, "M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zm0 0v14"],
];

export function WorkspaceGlyph({ label }) {
  const shape = glyphs.find(([test]) => test.test(label))?.[1] || "M5 3h10l4 4v14H5zM8 11h8m-8 4h8m-8-8h4";
  return (
    <span className="prism-nav-glyph" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
        <path d={shape} />
      </svg>
    </span>
  );
}
