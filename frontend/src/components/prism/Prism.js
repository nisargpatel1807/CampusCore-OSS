import useOverlayExit from "./useOverlayExit";
import CloseButton from "./CloseButton";
import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import "./Prism.css";

export const workspaces = {
  admin: { name: "Admin", headline: "Campus operations", description: "Manage campus operations and system settings." },
  teacher: { name: "Teacher", headline: "Teaching and academics", description: "Manage classes, timetables and academic activities." },
  student: { name: "Student", headline: "Learning and campus life", description: "Access classes, results and campus services." },
  staff: { name: "Helpdesk Staff", headline: "Campus support", description: "Handle student requests and campus service support." },
};

const symbols = {
  admin: "M3 21h18M5 21V9h14v12M3 9l9-6 9 6M9 12v6m6-6v6",
  teacher: "M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zm0 0v14",
  student: "m2 10 10-5 10 5-10 5-10-5zm4 2v5c3 3 9 3 12 0v-5m4-2v6",
  staff: "M4 14v-3a8 8 0 0 1 16 0v3m-16-2H3v5h4v-5H4zm16 0h1v5h-4v-5h3zm0 5c0 3-4 4-8 4",
  general: "m12 2 9 6-3 11-6 3-6-3L3 8l9-6zm0 0v20M3 8l9 4 9-4",
};

export function PrismIcon({ role = "general" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={symbols[role]} />
    </svg>
  );
}

export function PrismArt({ role = "general" }) {
  return <img className="prism-art" src={`/prism/fusion-${role}.svg`} width="500" height="220" alt="" />;
}

export function PrismShell({ role = "general", back = false, children }) {
  return (
    <div className="prism" data-prism-role={role}>
      <div className="prism-frame">
        <header className="prism-nav">
          <Link to="/" className="prism-brand">
            <img src="/brand/campuscore.svg" alt="CampusCore" />
          </Link>
          {back && <Link className="prism-back" to="/">Back to workspaces</Link>}
        </header>
        {children}
      </div>
    </div>
  );
}

export function PrismAuthLayout({ role, children }) {
  const workspace = workspaces[role];

  return (
    <PrismShell role={role} back>
      <main className="prism-auth">
        <section className="prism-auth-hero" aria-labelledby="prism-workspace-title">
          <div>
            <h1 id="prism-workspace-title">{workspace.headline}</h1>
            <p>{workspace.description}</p>
          </div>
          <PrismArt role={role} />
        </section>
        <section className="prism-panel prism-auth-panel" data-prism-surface="elevated" aria-labelledby="prism-sign-in-title">
          <div className="prism-icon"><PrismIcon role={role} /></div>
          <h2 id="prism-sign-in-title">{workspace.name} Login</h2>
          {children}
        </section>
      </main>
    </PrismShell>
  );
}

export function PrismPassword({ visible, onToggle, id, compact, toggleLabel, ...inputProps }) {
  return (
    <div className="prism-password">
      <input {...inputProps} id={id} type={visible ? "text" : "password"} />
      <button type="button" onClick={onToggle} aria-controls={id} aria-label={toggleLabel} disabled={inputProps.disabled}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
          <circle cx="12" cy="12" r="2.6" />
          {visible && <path d="m4 3 16 18" />}
        </svg>
        {!compact && (visible ? "Hide password" : "Show password")}
      </button>
    </div>
  );
}

export function PrismDialog({ title, onDismiss, children }) {
  const dialog = useRef(null);
  useOverlayExit(dialog, "native");

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog ref={dialog} className="prism-dialog" aria-labelledby="prism-dialog-title"
      onCancel={(event) => { event.preventDefault(); onDismiss(); }}>
      <div className="prism-dialog-heading">
        <h2 id="prism-dialog-title">{title}</h2>
        <CloseButton className="prism-close" type="button" onClick={onDismiss} aria-label="Close password recovery"></CloseButton>
      </div>
      {children}
    </dialog>
  );
}

export function PrismStatus({ role, title, description, loading = false, action }) {
  return (
    <PrismShell role={role}>
      <main className="prism-panel prism-status">
        <div className="prism-icon"><PrismIcon role={role} /></div>
        <h1 role={loading ? "status" : undefined}>{title}</h1>
        {description && <p>{description}</p>}
        {action}
      </main>
    </PrismShell>
  );
}

export function PrismNotFound() {
  return (
    <PrismStatus title="Page not found" description="Return to CampusCore to find your workspace."
      action={<Link to="/" className="prism-button">Choose a workspace</Link>} />
  );
}
