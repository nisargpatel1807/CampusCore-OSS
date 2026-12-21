import { useNavigate } from "react-router-dom";
import { PrismArt, PrismIcon, PrismShell, workspaces } from "../components/prism/Prism";

export default function Welcome() {
  const navigate = useNavigate();

  const handleRole = (role) => {
    if (role === "staff") {
      navigate("/staff/login");
      return;
    }
    navigate(`/login/${role}`);
  };

  return (
    <PrismShell>
      <main className="prism-welcome">
        <section className="prism-welcome-hero" aria-labelledby="prism-welcome-title">
          <div>
            <h1 id="prism-welcome-title">Choose your workspace</h1>
            <p>Select your role to sign in to CampusCore.</p>
          </div>
          <PrismArt />
        </section>
        <div className="prism-workspaces">
          {Object.entries(workspaces).map(([role, workspace]) => (
            <button key={role} type="button" data-prism-surface="featured" className="prism-workspace prism-panel"
              data-prism-role={role} aria-labelledby={`role-${role}`} aria-describedby={`description-${role}`} onClick={() => handleRole(role)}>
              <span className="prism-icon"><PrismIcon role={role} /></span>
              <strong id={`role-${role}`}>{workspace.name}</strong>
              <span className="prism-workspace-description" id={`description-${role}`}>{workspace.description}</span>
              <span className="prism-workspace-action" aria-hidden="true">Sign in</span>
            </button>
          ))}
        </div>
      </main>
    </PrismShell>
  );
}
