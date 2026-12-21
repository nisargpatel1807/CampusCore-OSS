import { API_ORIGIN } from "../utils/apiOrigin";
import { useEffect, useState } from "react";
import { saveStaffToken, useStaffToken } from "../utils/session";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import { PrismAuthLayout, PrismPassword } from "../components/prism/Prism";

const API = `${API_ORIGIN}/api/helpdesk-staff`;

export default function StaffLogin() {
  const navigate = useNavigate();

  const [staffId, setStaffId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const existingToken = useStaffToken();
  useEffect(() => {
    if (existingToken) {
      navigate("/staff/helpdesk", { replace: true });
    }
  }, [existingToken, navigate]);

  const submit = async (event) => {
    event.preventDefault();
    setError("");

    const cleanStaffId = staffId.trim().toUpperCase();

    if (!cleanStaffId) {
      setError("Please enter your Staff ID.");
      return;
    }

    if (!password) {
      setError("Please enter your password.");
      return;
    }

    try {
      setLoading(true);
      const response = await axios.post(`${API}/login`, {
        staffId: cleanStaffId,
        password,
      });

      const token = response.data?.token;

      if (!token) {
        throw new Error("Login token was not received.");
      }

      saveStaffToken(token);
      navigate("/staff/helpdesk", { replace: true });
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          "Staff login failed. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <PrismAuthLayout role="staff">
      <p className="prism-auth-note">Use the Staff ID and password provided by your administrator.</p>
      <form className="prism-form" onSubmit={submit}>
        <label htmlFor="staff-id">Staff ID</label>
        <input id="staff-id" value={staffId} onChange={(e) => setStaffId(e.target.value.toUpperCase())}
          autoComplete="username" maxLength={30} required />

        <label htmlFor="staff-password">Password</label>
        <PrismPassword id="staff-password" visible={showPassword}
          onToggle={() => setShowPassword((prev) => !prev)} value={password}
          onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={100} required />

        {error && <div className="prism-error" role="alert">{error}</div>}
        <button type="submit" className="prism-button" disabled={loading}>
          {loading ? "Signing in…" : "Login to Helpdesk"}
        </button>
      </form>
    </PrismAuthLayout>
  );
}
