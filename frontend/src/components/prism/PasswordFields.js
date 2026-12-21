import { useId, useState } from "react";
import { PrismPassword } from "./Prism";
import { passwordRequirements, validateNewPassword } from "../../utils/passwordPolicy";
import "./AccountSecurity.css";

export function PasswordField({ label, value, onChange, onBlur, error, hint, autoComplete = "new-password", disabled, autoFocus, inputProps, announceError = true }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const feedbackId = id + "-feedback";
  return (
    <div className="phase7-password-field">
      <label htmlFor={id}>{label}</label>
      <PrismPassword {...inputProps} id={id} visible={visible} onToggle={() => setVisible(!visible)} compact
        toggleLabel={(visible ? "Hide " : "Show ") + label.toLowerCase()}
        value={value} onChange={(event) => onChange(event.target.value)} onBlur={onBlur}
        autoComplete={autoComplete} autoFocus={autoFocus} required disabled={disabled}
        aria-invalid={error ? true : undefined} aria-describedby={error ? feedbackId : hint} />
      {error && <p role={announceError ? "alert" : undefined} className="phase7-password-error" id={feedbackId}>{error}</p>}
    </div>
  );
}

export function NewPasswordFields({ password, confirm, onPassword, onConfirm, disabled, current = "" }) {
  const id = useId();
  const [touched, setTouched] = useState({});
  const rules = passwordRequirements(password);
  const count = rules.filter((rule) => rule.met).length;
  const error = validateNewPassword(password);
  const strength = !error ? "Strong" : count >= 3 ? "Medium" : "Weak";
  const duplicate = password && password === current;
  return (
    <>
      <PasswordField label="New password" value={password} onChange={onPassword} disabled={disabled}
        onBlur={() => setTouched((previous) => ({ ...previous, password: true }))}
        hint={id} error={touched.password && (duplicate ? "New password must be different from your current password." : error)} />
      <div className="phase7-strength" id={id} data-strength={password ? strength.toLowerCase() : "empty"}>
        <div className="phase7-strength-label"><span>Password strength</span><strong>{password ? strength : "Enter a password"}</strong></div>
        <div className="phase7-strength-bars" aria-hidden="true"><i /><i /><i /></div>
        <ul>{rules.map(({ label, met }) => <li key={label} data-met={met}><span aria-hidden="true">{met ? "✓" : "○"}</span> {label}</li>)}</ul>
      </div>
      <PasswordField label="Confirm new password" value={confirm} onChange={onConfirm} disabled={disabled}
        onBlur={() => setTouched((previous) => ({ ...previous, confirm: true }))}
        error={touched.confirm && (confirm ? (confirm !== password ? "Passwords do not match." : "") : "Confirm your new password.")} />
    </>
  );
}
