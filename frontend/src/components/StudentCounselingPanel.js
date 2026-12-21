import { useWorkspaceRefresh } from "../utils/workspaceSync";
import CloseButton from "./prism/CloseButton";
import { WorkspaceDialog, WorkspaceGlyph } from "./prism/Workspace";
import { API_ORIGIN } from "../utils/apiOrigin";
import React, { useEffect, useId, useState } from "react";
import axios from "axios";

const API_BASE = API_ORIGIN;

// Use the browser's local date so the date input never offers past days.
const getTodayLocalDate = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const authConfig = () => ({
  headers: {
    Authorization: `Bearer ${localStorage.getItem("token") || ""}`,
  },
});

const formatDateTime = (value) => {
  if (!value) return "—";
  return new Date(value).toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
};

const statusStyle = {
  REQUESTED: "bg-yellow-100 text-yellow-700 border-yellow-200",
  PROPOSED: "bg-purple-100 text-purple-700 border-purple-200",
  CONFIRMED: "bg-green-100 text-green-700 border-green-200",
  REJECTED: "bg-red-100 text-red-700 border-red-200",
  CANCELLED: "bg-gray-100 text-gray-600 border-gray-200",
  COMPLETED: "bg-blue-100 text-blue-700 border-blue-200",
  NO_SHOW: "bg-red-100 text-red-700 border-red-200",
};

export default function StudentCounselingPanel({ onClose }) {
  const formId = useId();
  const [errors, setErrors] = useState({});
  const [teachers, setTeachers] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [form, setForm] = useState({
    teacherId: "",
    reason: "",
    details: "",
    date: "",
    startTime: "",
    endTime: "",
  });

  const load = async () => {
    try {
      setLoading(true);
      setLoadError("");
      const [teacherRes, appointmentRes] = await Promise.all([
        axios.get(`${API_BASE}/api/counseling/teachers`, authConfig()),
        axios.get(`${API_BASE}/api/counseling/appointments/student`, authConfig()),
      ]);
      setTeachers(Array.isArray(teacherRes.data) ? teacherRes.data : []);
      setAppointments(Array.isArray(appointmentRes.data) ? appointmentRes.data : []);
    } catch (error) {
      setLoadError(error.response?.data?.message || "Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };


  useWorkspaceRefresh({ counseling: load });
  useEffect(() => {
    load();
  }, []);

  const control = (field, required = true) => ({
    id: `${formId}-${field}`,
    required,
    value: form[field],
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": errors[field] ? `${formId}-${field}-error` : undefined,
    onChange: (event) => {
      const { value } = event.target;
      setForm((previous) => ({ ...previous, [field]: value }));
      setErrors({});
    },
  });

  const fieldError = (field) => errors[field] && (
    <p id={`${formId}-${field}-error`} role="alert" className="mt-1 text-xs text-red-700">
      {errors[field]}
    </p>
  );

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!form.teacherId) nextErrors.teacherId = "Please select a teacher.";
    if (form.reason.trim().length < 3) nextErrors.reason = "Enter at least 3 characters.";
    if (!form.date || form.date < getTodayLocalDate()) nextErrors.date = "Choose today or a future date.";
    if (!form.startTime) nextErrors.startTime = "Enter a start time.";
    if (!form.endTime) nextErrors.endTime = "Enter an end time.";

    const requestedStart = new Date(`${form.date}T${form.startTime}`);
    const requestedEnd = new Date(`${form.date}T${form.endTime}`);
    if (requestedStart.getTime() <= Date.now()) {
      nextErrors.startTime = "Choose a future start time.";
    }
    const minutes = Math.round((requestedEnd - requestedStart) / 60000);
    if (minutes <= 0) nextErrors.endTime = "End time must be after start time.";
    else if (minutes < 15 || minutes > 180) {
      nextErrors.endTime = "Choose a duration between 15 minutes and 3 hours.";
    }

    setErrors(nextErrors);
    const firstError = Object.keys(nextErrors)[0];
    if (firstError) {
      document.getElementById(`${formId}-${firstError}`)?.focus();
      return;
    }

    try {
      setSaving(true);
      await axios.post(
        `${API_BASE}/api/counseling/appointments`,
        {
          teacherId: form.teacherId,
          reason: form.reason.trim(),
          details: form.details.trim(),
          requestedStart: requestedStart.toISOString(),
          requestedEnd: requestedEnd.toISOString(),
        },
        authConfig()
      );

      alert("Counseling request sent successfully. 📅");
      setForm({ teacherId: "", reason: "", details: "", date: "", startTime: "", endTime: "" });
      await load();
    } catch (error) {
      const { message, field } = error.response?.data || {};
      if (field && Object.hasOwn(form, field)) {
        setErrors({ [field]: message || "Check this field." });
        document.getElementById(`${formId}-${field}`)?.focus();
      } else {
        setErrors({ form: message || "Failed to send counseling request." });
      }
    } finally {
      setSaving(false);
    }
  };

  const confirmProposal = async (appointment) => {
    try {
      await axios.put(
        `${API_BASE}/api/counseling/appointments/${appointment._id}/confirm`,
        {},
        authConfig()
      );
      await load();
      alert("Proposed appointment time confirmed. ✅");
    } catch (error) {
      alert(error.response?.data?.message || "Failed to confirm appointment.");
    }
  };

  const cancelAppointment = async (appointment) => {
    if (!window.confirm("Cancel this counseling appointment?")) return;
    try {
      await axios.put(
        `${API_BASE}/api/counseling/appointments/${appointment._id}/cancel`,
        {},
        authConfig()
      );
      await load();
    } catch (error) {
      alert(error.response?.data?.message || "Failed to cancel appointment.");
    }
  };

  if (loading) {
    return (
      <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
        <div className="prism-surface bg-white rounded-2xl p-8 shadow-2xl">Loading counseling…</div>
      </WorkspaceDialog>
    );
  }

  return (
    <WorkspaceDialog className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="prism-surface bg-white rounded-2xl max-w-6xl w-full p-6 shadow-2xl max-h-[92vh] flex flex-col">
        <div className="flex justify-between items-center mb-5">
          <div>
            <h3 className="text-xl font-bold text-gray-800"><span className="prism-module-icon"><WorkspaceGlyph label="Teacher" /></span> Teacher Counseling</h3>
            <p className="text-xs text-gray-500 mt-1">Request a private appointment with a faculty member.</p>
          </div>
          <CloseButton aria-label="Close" onClick={onClose} className="text-gray-400 hover:text-gray-700 text-xl"></CloseButton>
        </div>

        {loadError ? (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <p>Unable to load counseling. {loadError}</p>
            <button type="button" onClick={load} className="mt-2 font-semibold underline">Retry</button>
          </div>
        ) : (
        <>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 overflow-y-auto">
          <form noValidate onSubmit={handleSubmit} className="bg-gray-50 border rounded-xl p-4 space-y-3">
            <h4 className="font-bold text-gray-800">Book a Counseling Appointment</h4>

            <div>
              <label htmlFor={`${formId}-teacherId`} className="text-xs font-semibold text-gray-600 block mb-1">Teacher</label>
              <select
                {...control("teacherId")}
                className="prism-field w-full border rounded-lg p-2 text-sm bg-white focus-visible:ring-2 focus-visible:ring-orange-600"
              >
                <option value="">Select teacher</option>
                {teachers.map((teacher) => (
                  <option key={teacher._id} value={teacher._id}>
                    {teacher.name} {teacher.department ? `• ${teacher.department}` : ""}
                  </option>
                ))}
                {teachers.length === 0 && <option value="" disabled>No faculty found in your department</option>}
              </select>
              {fieldError("teacherId")}
            </div>

            <div>
              <label htmlFor={`${formId}-reason`} className="text-xs font-semibold text-gray-600 block mb-1">Reason</label>
              <input
                {...control("reason")}
                maxLength={300}
                placeholder="Project discussion / Academic guidance / Other"
                className="prism-field w-full border rounded-lg p-2 text-sm bg-white focus-visible:ring-2 focus-visible:ring-orange-600"
              />
              {fieldError("reason")}
            </div>

            <div>
              <label htmlFor={`${formId}-details`} className="text-xs font-semibold text-gray-600 block mb-1">Details (optional)</label>
              <textarea
                {...control("details", false)}
                maxLength={1500}
                rows={4}
                placeholder="Briefly explain what you want to discuss."
                className="prism-field w-full border rounded-lg p-2 text-sm bg-white focus-visible:ring-2 focus-visible:ring-orange-600 resize-none"
              />
              {fieldError("details")}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label htmlFor={`${formId}-date`} className="text-xs font-semibold text-gray-600 block mb-1">Date</label>
                <input
                  type="date"
                  min={getTodayLocalDate()}
                  {...control("date")}
                  className="prism-field w-full border rounded-lg p-2 text-sm bg-white focus-visible:ring-2 focus-visible:ring-orange-600"
                />
                {fieldError("date")}
              </div>
              <div>
                <label htmlFor={`${formId}-startTime`} className="text-xs font-semibold text-gray-600 block mb-1">Start</label>
                <input
                  type="time"
                  {...control("startTime")}
                  className="prism-field w-full border rounded-lg p-2 text-sm bg-white focus-visible:ring-2 focus-visible:ring-orange-600"
                />
                {fieldError("startTime")}
              </div>
              <div>
                <label htmlFor={`${formId}-endTime`} className="text-xs font-semibold text-gray-600 block mb-1">End</label>
                <input
                  type="time"
                  {...control("endTime")}
                  className="prism-field w-full border rounded-lg p-2 text-sm bg-white focus-visible:ring-2 focus-visible:ring-orange-600"
                />
                {fieldError("endTime")}
              </div>
            </div>

            <p className="text-[11px] text-gray-500">The teacher can accept your requested time or propose another time.</p>

            {fieldError("form")}
            <button
              type="submit"
              disabled={saving}
              className="prism-control prism-primary w-full bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white font-semibold py-2.5 rounded-lg text-sm"
            >
              {saving ? "Sending…" : "Request Appointment"}
            </button>
          </form>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-gray-800">My Appointments ({appointments.length})</h4>
            </div>

            {appointments.length === 0 ? (
              <div className="border rounded-xl p-6 text-center text-sm text-gray-400">No counseling appointments yet.</div>
            ) : (
              appointments.map((appointment) => {
                const start = appointment.scheduledStart || appointment.requestedStart;
                const end = appointment.scheduledEnd || appointment.requestedEnd;
                return (
                  <div key={appointment._id} className="border rounded-xl p-4 hover:bg-gray-50">
                    <div className="flex justify-between gap-3">
                      <div>
                        <div className="font-bold text-gray-800">{appointment.teacher?.name || "Faculty"}</div>
                        <div className="text-xs text-gray-500 mt-0.5">{appointment.reason}</div>
                      </div>
                      <span className={`text-[10px] font-bold px-2 py-1 rounded-full border ${statusStyle[appointment.status] || statusStyle.CANCELLED}`}>
                        {appointment.status.replace("_", " ")}
                      </span>
                    </div>
                    <div className="mt-3 text-xs text-gray-600 space-y-1">
                      <div>📅 {formatDateTime(start)} – {end ? new Date(end).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</div>
                      {appointment.location && <div>📍 {appointment.location}</div>}
                      {appointment.teacherMessage && <div>💬 {appointment.teacherMessage}</div>}
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      {appointment.status === "PROPOSED" && (
                        <button onClick={() => confirmProposal(appointment)} className="prism-control text-xs bg-green-600 text-white px-3 py-1.5 rounded-lg font-semibold">
                          Confirm Proposed Time
                        </button>
                      )}
                      {["REQUESTED", "PROPOSED", "CONFIRMED"].includes(appointment.status) && (
                        <button onClick={() => cancelAppointment(appointment)} className="prism-secondary prism-control text-xs bg-red-50 text-red-600 border border-red-200 px-3 py-1.5 rounded-lg font-semibold">
                          Cancel
                        </button>
                      )}
                      <button onClick={() => setSelectedAppointment(appointment)} className="prism-tertiary prism-control text-xs bg-gray-100 text-gray-700 px-3 py-1.5 rounded-lg font-semibold">
                        Details
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {selectedAppointment && (
          <WorkspaceDialog className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-[60]">
            <div className="prism-surface bg-white rounded-xl max-w-lg w-full p-5 shadow-2xl">
              <div className="flex justify-between items-center mb-3">
                <h4 className="font-bold">Appointment Details</h4>
                <CloseButton aria-label="Close" onClick={() => setSelectedAppointment(null)}></CloseButton>
              </div>
              <div className="text-sm space-y-2 text-gray-700">
                <div><b>Teacher:</b> {selectedAppointment.teacher?.name}</div>
                <div><b>Reason:</b> {selectedAppointment.reason}</div>
                <div><b>Requested:</b> {formatDateTime(selectedAppointment.requestedStart)} – {selectedAppointment.requestedEnd ? new Date(selectedAppointment.requestedEnd).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</div>
                <div><b>Scheduled:</b> {formatDateTime(selectedAppointment.scheduledStart)} – {selectedAppointment.scheduledEnd ? new Date(selectedAppointment.scheduledEnd).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</div>
                <div><b>Location:</b> {selectedAppointment.location || "Not specified"}</div>
                <div><b>Status:</b> {selectedAppointment.status.replace("_", " ")}</div>
                {selectedAppointment.details && <div><b>Details:</b> {selectedAppointment.details}</div>}
                {selectedAppointment.teacherMessage && <div><b>Teacher message:</b> {selectedAppointment.teacherMessage}</div>}
              </div>
            </div>
          </WorkspaceDialog>
        )}
        </>
        )}
      </div>
    </WorkspaceDialog>
  );
}
