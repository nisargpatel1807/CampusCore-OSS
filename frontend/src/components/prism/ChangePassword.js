import { saveAccount } from "../../utils/session";
import { useRef, useState } from "react";
import axios from "axios";
import { API_ORIGIN } from "../../utils/apiOrigin";
import { isVerifiablePassword, validateNewPassword } from "../../utils/passwordPolicy";
import { NewPasswordFields, PasswordField } from "./PasswordFields";

export default function ChangePassword({ onCancel, onSuccess }) {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [currentTouched, setCurrentTouched] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const valid = isVerifiablePassword(current) && !validateNewPassword(password) && password === confirm && password !== current;
  const currentError = error === "Current password is incorrect." ? error :
    currentTouched && !isVerifiablePassword(current) ? "Enter your current password." : "";

  async function submit(event) {
    event.preventDefault();
    if (!valid || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    const token = localStorage.getItem("token");
    try {
      const { data } = await axios.post(API_ORIGIN + "/api/auth/change-password", {
        currentPassword: current, newPassword: password, confirmPassword: confirm,
      }, { headers: { Authorization: "Bearer " + token } });
      if (data.token) saveAccount(data.token, null, token);
      setCurrent("");
      setPassword("");
      setConfirm("");
      setCurrentTouched(false);
      onSuccess(data.notificationSent !== true);
    } catch (error) {
      setError(error.response?.data?.message || "The password could not be updated. Please try again.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <form className="phase7-change-password" noValidate onSubmit={submit} aria-busy={pending}>
      <header>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M12 2.8 20 6v5.5c0 4.6-3 7.6-8 9.7-5-2.1-8-5.1-8-9.7V6Z" /><path d="m8.5 11.5 2.4 2.4 4.6-4.7" />
        </svg>
        <p>Changing your password signs out sessions on other browsers and devices.</p>
      </header>
      <PasswordField label="Current password" value={current} onChange={(value) => { setCurrent(value); setError(""); }}
        onBlur={() => setCurrentTouched(true)} error={currentError} disabled={pending} autoComplete="current-password" autoFocus />
      <NewPasswordFields password={password} confirm={confirm} current={current}
        onPassword={setPassword} onConfirm={setConfirm} disabled={pending} />
      {error && error !== currentError && <p role="alert" className="phase7-password-error">{error}</p>}
      <footer>
        <button className="prism-control prism-secondary" type="button" onClick={onCancel} disabled={pending}>Cancel</button>
        <button className="prism-control prism-primary" type="submit" disabled={!valid || pending}>
          {pending && <span className="phase7-spinner" aria-hidden="true" />}{pending ? "Updating…" : "Update password"}
        </button>
      </footer>
    </form>
  );
}

export function PasswordUpdated({ result }) {
  if (!result) return null;
  return (
    <div className="phase7-password-success" role="status">
      <strong>Password updated successfully.</strong>
      {result.emailFailed && <p>The security email could not be delivered.</p>}
    </div>
  );
}
