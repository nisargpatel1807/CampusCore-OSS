const tones = {
  "Pending Review": "warning", Pending: "warning", Assigned: "info", "In Progress": "warning",
  "Awaiting Verification": "review", Fixed: "good", Rejected: "error",
};

export default function ServiceStatus({ status }) {
  return <span className="phase6-status phase6-service-status" data-status={tones[status] || "neutral"}>{status}</span>;
}
