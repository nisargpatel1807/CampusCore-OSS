import { cloneElement, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PasswordField } from "./PasswordFields";
import CloseButton from "./CloseButton";
import { WorkspaceDialog } from "./Workspace";
import "./RegistrationDialog.css";

export function RegistrationDialog({ title, description, action, busy, disabled, dirty, error, onClose, onSubmit, children, noValidate = false, onValidationError, nativeValidationToast = false, onInvalidFields, onFieldChange }) {
  const body = useRef(null);
  const summary = useRef(null);
  const [toast, setToast] = useState(null);
  useEffect(() => {
    if (nativeValidationToast && error) setToast({ message: error });
  }, [error, nativeValidationToast]);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  function revealError() {
    if (!summary.current) return;
    body.current.scrollTop = 0;
    summary.current.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (onValidationError && error) revealError();
  }, [error, onValidationError]);
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, []);
  const close = () => {
    if (!busy && (!dirty || window.confirm("Discard your unsaved changes?"))) onClose();
  };
  return createPortal(
    <WorkspaceDialog className="workspace82-centered-dialog registration-overlay">
      <form className="registration-form" autoComplete="off" noValidate={noValidate} onSubmit={onSubmit} onChange={onFieldChange ? (event) => {
        if (event.target.dataset.field) onFieldChange(event.target.dataset.field);
      } : undefined} onInvalid={onValidationError || nativeValidationToast ? (event) => {
        if (!nativeValidationToast) event.preventDefault();
        const invalid = Array.from(event.currentTarget.elements).filter((field) => field.willValidate && !field.validity.valid);
        if (event.target !== invalid[0]) return;
        if (nativeValidationToast) {
          const messageFor = (field) => field.validity.patternMismatch && field.title ? field.title : field.validationMessage;
          if (onInvalidFields) onInvalidFields(Object.fromEntries(invalid.filter((field) => field.dataset.field)
            .map((field) => [field.dataset.field, messageFor(field)])));
          setToast({ message: messageFor(event.target) });
          return;
        }
        onValidationError(event.target.validationMessage);
        revealError();
      } : undefined}>
        <header className="registration-header">
          <div><h3>{title}</h3><p>{description}</p></div>
          <CloseButton disabled={busy} onClick={close} aria-label="Close" />
        </header>
        <div className="registration-body" ref={body}>
          {error && !nativeValidationToast && <p className="registration-error" role="alert" ref={summary} tabIndex={-1}>{error}</p>}
          {children}
        </div>
        <footer className="registration-footer">
          <button type="button" className="registration-cancel" onClick={close} disabled={busy}>Cancel</button>
          <button type="submit" className="registration-primary" disabled={busy || disabled}>{busy ? "Saving…" : action}</button>
        </footer>
      </form>
      {toast && <div className="registration-toast" role="alert">{toast.message}</div>}
    </WorkspaceDialog>, document.body
  );
}

export function RegistrationSection({ title, children }) {
  return <fieldset className="registration-section"><legend>{title}</legend><div className="registration-grid">{children}</div></fieldset>;
}

export function RegistrationField({ label, children, wide, error }) {
  const errorId = useId();
  return <div className={wide ? "registration-field registration-wide" : "registration-field"}>
    <label className="registration-field">{label}{error ? cloneElement(children, { "aria-invalid": true, "aria-describedby": errorId }) : children}</label>
    {error && <small className="registration-error" id={errorId}>{error}</small>}
  </div>;
}

const registrationPasswordHint = "Use 8 to 12 characters with uppercase, lowercase, a number and a special character.";

export function RegistrationPassword({ name, value, onChange, error }) {
  const hint = useId();
  return <div className="registration-password-with-hint">
    <PasswordField label="Password" announceError={false} error={error} hint={hint} value={value} onChange={onChange}
      inputProps={{ name, "data-field": "password", minLength: 8, maxLength: 12,
        pattern: String.raw`(?=\S)(?=.*\S$)(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*[^\p{L}\p{N}\s]).{8,12}`,
        title: registrationPasswordHint }} />
    <small id={hint}>{registrationPasswordHint}</small>
  </div>;
}

export function RegistrationPhone({ name, value, onChange, error }) {
  return <RegistrationField label="Phone number (optional)" error={error}>
    <input name={name} data-field="phone" type="tel" autoComplete="off" inputMode="numeric" maxLength={10}
      pattern="[0-9]{10}" title="Enter a 10-digit phone number." value={value}
      onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 10))} />
  </RegistrationField>;
}

const profilePhotoTypes = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

export function RegistrationPhoto({ name, file, onChange, onError, error }) {
  const input = useRef(null);
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!file) { setPreview(""); return undefined; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <div className="registration-photo registration-wide">
    {preview && <img src={preview} alt="Profile photo preview" />}
    <RegistrationField label="Optional profile photo" error={error}>
      <input ref={input} name={name} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
        const chosen = event.target.files[0];
        const extension = chosen?.name.match(/\.([^.]+)$/)?.[1].toLowerCase();
        if (chosen && (chosen.size > 5 * 1024 * 1024 || profilePhotoTypes[extension] !== chosen.type)) {
          onError("Choose a JPG, PNG or WEBP image up to 5 MB.");
          event.target.value = "";
          onChange(null);
          return;
        }
        onError("");
        onChange(chosen || null);
      }} />
    </RegistrationField>
    {file && <button type="button" className="registration-cancel" onClick={() => { input.current.value = ""; onError(""); onChange(null); }}>Remove photo</button>}
    <small>JPG, PNG or WEBP. Up to 5 MB.</small>
  </div>;
}

export function FacultyPrograms({ department, courses, value, onChange, loading, error, validationError, required = true }) {
  const [multiple, setMultiple] = useState(false);
  const validationId = useId();
  const chooseMultiple = multiple || value.length > 1;
  const options = courses.filter((course) => String(course.department?._id || course.department) === department);
  return <div className="registration-programs">
    {chooseMultiple ? <fieldset aria-describedby={validationError ? validationId : undefined}><legend>Eligible degree programs</legend>
      {options.map((course) => <label key={course._id}><input type="checkbox" checked={value.includes(course._id)}
        onChange={(event) => onChange(event.target.checked ? [...value, course._id] : value.filter((id) => id !== course._id))} />{course.courseName} ({course.courseCode})</label>)}
    </fieldset> : <RegistrationField label="Eligible degree program" error={validationError}>
      <select required={required} disabled={!department || loading || !!error || !options.length} value={value[0] || ""}
        onChange={(event) => onChange(event.target.value ? [event.target.value] : [])}>
        <option value="">{!department ? "Select department first" : loading ? "Loading programs…" : error ? "Programs unavailable" : options.length ? "Select program" : "No programs in this department"}</option>
        {options.map((course) => <option key={course._id} value={course._id}>{course.courseName} ({course.courseCode})</option>)}
      </select>
    </RegistrationField>}
    {department && options.length > 1 && <button type="button" className="registration-link" onClick={() => { setMultiple(!chooseMultiple); if (chooseMultiple) onChange(value.slice(0, 1)); }}>
      {chooseMultiple ? "Choose one program" : "Select multiple programs"}
    </button>}
    {chooseMultiple && validationError && <small className="registration-error" id={validationId}>{validationError}</small>}
    {error && <small role="alert">{error}</small>}
  </div>;
}
