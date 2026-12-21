import { useRef } from "react";
import { NewPasswordFields } from "../components/prism/PasswordFields";
import { validateNewPassword } from "../utils/passwordPolicy";
import { API_ORIGIN } from "../utils/apiOrigin";
import { useEffect, useState } from "react";
import { saveAccount } from "../utils/session";
import { Navigate, useParams, useNavigate } from "react-router-dom";
import axios from "axios";
import { PrismAuthLayout, PrismDialog, PrismPassword } from "../components/prism/Prism";

const API = `${API_ORIGIN}/api`;

const ROLE_CONFIG = {
  student: {
    idLabel: "ID / Enrollment Number",
    idPlaceholder: "Enter your enrollment number",
  },
  teacher: {
    idLabel: "ID / Employee ID",
    idPlaceholder: "Enter your employee ID",
  },
  admin: {
    idLabel: "ID / Admin ID",
    idPlaceholder: "Enter your admin ID",
  },
};

export default function Login() {
  const { role } = useParams();
  const navigate = useNavigate();
  const config = Object.hasOwn(ROLE_CONFIG, role) ? ROLE_CONFIG[role] : null;

  const [id_no, setId] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const [showForgot, setShowForgot] = useState(false);
  const [forgotForm, setForgotForm] = useState({
    id_no: "",
    email: "",
    newPassword: "",
    confirmPassword: "",
    otp: "",
  });
  const [forgotStep, setForgotStep] = useState(1);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [recoveryError, setRecoveryError] = useState("");
  const [resetToken, setResetToken] = useState("");
  const recoveryInFlight = useRef(false);

  useEffect(() => {
    const rememberedId =
      localStorage.getItem(`rememberedLoginId_${role}`) || "";
    setId(rememberedId);
  }, [role]);

  const handleLogin = async () => {
    const cleanId = id_no.trim();

    if (!cleanId || !password) {
      alert("Please enter your ID and password.");
      return;
    }

    if (!/^[A-Za-z0-9_-]{3,30}$/.test(cleanId)) {
      alert("ID must be 3 to 30 characters and contain only letters, numbers, hyphens or underscores.");
      return;
    }

    try {
      setLoading(true);

      const res = await axios.post(`${API}/auth/login`, {
        id_no: cleanId,
        password,
        role,
      });

      saveAccount(res.data.token, res.data.user);

      if (rememberMe) {
        localStorage.setItem(`rememberedLoginId_${role}`, cleanId);
      } else {
        localStorage.removeItem(`rememberedLoginId_${role}`);
      }

      if (role === "admin") navigate("/admin/dashboard");
      else if (role === "teacher") navigate("/teacher/dashboard");
      else navigate("/student/dashboard");
    } catch (err) {
      alert(
        err.response?.data?.message ||
          "Login failed. Please check your credentials."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    if (recoveryInFlight.current) return;
    recoveryInFlight.current = true;
    setRecoveryError("");
    const email = forgotForm.email.trim().toLowerCase();
    const id = forgotForm.id_no.trim();
    try {
      setForgotLoading(true);
      if (forgotStep === 1) {
        if (id.length < 3 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return alert("Enter a valid ID and registered email address.");
        const res = await axios.post(`${API}/auth/forgot-password/request-otp`, { id_no: id, email, role });
        alert(res.data.message || "OTP sent to your registered email.");
        setForgotStep(2);
      } else if (forgotStep === 2) {
        if (!/^\d{6}$/.test(forgotForm.otp)) return alert("Enter the 6-digit OTP.");
        const res = await axios.post(`${API}/auth/forgot-password/verify-otp`, { id_no: id, email, role, otp: forgotForm.otp });
        alert(res.data.message || "OTP verified.");
        setResetToken(res.data.resetToken);
        setForgotStep(3);
      } else {
        const newPassword = forgotForm.newPassword;
        if (validateNewPassword(newPassword)) return setRecoveryError(validateNewPassword(newPassword));
        if (newPassword !== forgotForm.confirmPassword) return alert("Passwords do not match.");
        const res = await axios.post(`${API}/auth/forgot-password/reset`, { id_no: id, email, role, resetToken, newPassword, confirmPassword: forgotForm.confirmPassword });
        alert(res.data.message || "Password reset successfully.");
        setForgotForm({ id_no: "", email: "", newPassword: "", confirmPassword: "", otp: "" });
        dismissRecovery();
      }
    } catch (err) { setRecoveryError(err.response?.data?.message || "Unable to complete password recovery."); }
    finally { recoveryInFlight.current = false; setForgotLoading(false); }
  };

  if (!config) return <Navigate to="/" replace />;

  const dismissRecovery = () => {
    setResetToken("");
    setRecoveryError("");
    setShowForgot(false);
    setForgotStep(1);
    setForgotForm({ id_no: "", email: "", newPassword: "", confirmPassword: "", otp: "" });
  };

  return (
    <PrismAuthLayout role={role}>
      <form className="prism-form" onSubmit={(event) => { event.preventDefault(); handleLogin(); }}>
        <label htmlFor="login-id">{config.idLabel}</label>
        <input id="login-id" value={id_no} onChange={(e) => setId(e.target.value)}
          placeholder={config.idPlaceholder} autoComplete="username" />

        <label htmlFor="login-password">Password</label>
        <PrismPassword id="login-password" visible={showPassword}
          onToggle={() => setShowPassword((prev) => !prev)} value={password}
          onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />

        <div className="prism-options">
          <label><input type="checkbox" checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)} /> Remember me</label>
          <button className="prism-text-button" type="button" onClick={() => {
            setForgotForm((prev) => ({ ...prev, id_no }));
            setShowForgot(true);
          }}>Forgot password?</button>
        </div>

        <button className="prism-button" type="submit" disabled={loading}>
          {loading ? "Signing in…" : "Login"}
        </button>
      </form>

      {showForgot && (
        <PrismDialog title={["Recover your password", "Verify your code", "Reset your password"][forgotStep - 1]}
          onDismiss={() => { if (!recoveryInFlight.current) dismissRecovery(); }}>
          <form className="prism-form" onSubmit={handleForgotPassword}>
            {forgotStep === 1 && <>
              <label htmlFor="recovery-id">{config.idLabel}</label>
              <input id="recovery-id" value={forgotForm.id_no}
                onChange={(e) => setForgotForm({ ...forgotForm, id_no: e.target.value })} required />
              <label htmlFor="recovery-email">Registered email</label>
              <input id="recovery-email" type="email" value={forgotForm.email} autoComplete="email"
                onChange={(e) => setForgotForm({ ...forgotForm, email: e.target.value })} required />
            </>}
            {forgotStep === 2 && <>
              <p>Enter the 6-digit code sent to {forgotForm.email}.</p>
              <label htmlFor="recovery-code">Verification code</label>
              <input id="recovery-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
                pattern="[0-9]{6}" value={forgotForm.otp}
                onChange={(e) => setForgotForm({ ...forgotForm, otp: e.target.value.replace(/\D/g, "").slice(0, 6) })} required />
            </>}
            {forgotStep === 3 && <>
              <NewPasswordFields password={forgotForm.newPassword} confirm={forgotForm.confirmPassword}
                onPassword={(newPassword) => setForgotForm({ ...forgotForm, newPassword })}
                onConfirm={(confirmPassword) => setForgotForm({ ...forgotForm, confirmPassword })}
                disabled={forgotLoading} />
            </>}
            {recoveryError && <p role="alert" className="phase7-password-error">{recoveryError}</p>}
            <button className="prism-button" type="submit" disabled={forgotLoading || (forgotStep === 3 &&
              (!!validateNewPassword(forgotForm.newPassword) || forgotForm.newPassword !== forgotForm.confirmPassword))}>
              {forgotLoading ? "Please wait…" : ["Send OTP", "Verify OTP", "Reset password"][forgotStep - 1]}
            </button>
            {forgotStep === 2 && <button className="prism-text-button" type="button"
              onClick={() => { setRecoveryError(""); setForgotStep(1); }} disabled={forgotLoading}>Request a new code</button>}
          </form>
        </PrismDialog>
      )}
    </PrismAuthLayout>
  );
}
