const htmlEscape = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

const sendHelpdeskAssignmentEmail = async ({ staff, request }) => {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.HELPDESK_FROM_EMAIL;

  if (!apiKey || !from) {
    console.warn(
      "Helpdesk email skipped: set BREVO_API_KEY and HELPDESK_FROM_EMAIL in backend .env"
    );
    return { sent: false, skipped: true };
  }

  if (!staff?.email) {
    console.warn("Helpdesk email skipped: selected staff has no email.");
    return { sent: false, skipped: true };
  }

  const ticketId = String(request._id);
  const studentName = request.student?.name || "Student";
  const studentId = request.student?.id_no || "—";
  const subject = `CampusCore Helpdesk – New Request ${ticketId}`;

  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#1f2937;max-width:680px;margin:0 auto;">
      <h2 style="color:#1d4ed8;">CampusCore Helpdesk</h2>

      <p>Hello <strong>${htmlEscape(staff.name)}</strong>,</p>

      <p>A new helpdesk request has been assigned to you.</p>

      <div style="background:#f3f4f6;padding:16px;border-radius:12px;">
        <p><strong>Ticket ID:</strong> ${htmlEscape(ticketId)}</p>
        <p><strong>Student:</strong> ${htmlEscape(studentName)} (${htmlEscape(studentId)})</p>
        <p><strong>Issue:</strong> ${htmlEscape(request.category)}</p>
        <p><strong>Location:</strong> ${htmlEscape(request.location)}</p>
        <p><strong>Description:</strong> ${htmlEscape(request.description)}</p>
      </div>

      <p>Please check the CampusCore Helpdesk and update the request after taking action.</p>
    </div>
  `;

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      accept: "application/json",
      "api-key": apiKey,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      sender: {
        name: "CampusCore Helpdesk",
        email: from,
      },
      to: [
        {
          email: staff.email,
          name: staff.name || "",
        },
      ],
      subject,
      htmlContent: html,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(
      `Brevo rejected the message: ${text.slice(0, 500)}`
    );
  }

  const result = await response.json();

  return {
    sent: true,
    skipped: false,
    messageId: result.messageId || null,
  };
};

module.exports = { sendHelpdeskAssignmentEmail };

const sendAccountOtpEmail = async ({ to, otp, purpose }) => {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.HELPDESK_FROM_EMAIL;
  if (!apiKey || !from) throw new Error("Email service is not configured. Set BREVO_API_KEY and HELPDESK_FROM_EMAIL in backend .env.");
  const email = String(to || "").trim().toLowerCase();
  if (!email) throw new Error("Recipient email is missing.");
  const isReset = purpose === "password-reset";
  const subject = isReset ? "CampusCore password reset OTP" : "Verify your new CampusCore email";
  const title = isReset ? "Password reset verification" : "Email change verification";
  const html = `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#1f2937;max-width:600px;margin:0 auto"><h2 style="color:#1d4ed8">CampusCore</h2><p>${title}</p><p>Your one-time verification code is:</p><p style="font-size:30px;font-weight:700;letter-spacing:7px;background:#f3f4f6;padding:14px;border-radius:8px;display:inline-block">${otp}</p><p>This code expires in 10 minutes and can be used only once. Do not share it with anyone.</p></div>`;
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    signal: AbortSignal.timeout(8000),
    headers: { accept: "application/json", "api-key": apiKey, "content-type": "application/json" },
    body: JSON.stringify({ sender: { name: "CampusCore", email: from }, to: [{ email }], subject, htmlContent: html }),
  });
  if (!response.ok) {
    throw new Error("Unable to deliver the verification code.");
  }
  return response.json();
};
module.exports.sendAccountOtpEmail = sendAccountOtpEmail;

module.exports.sendPasswordChangedEmail = async ({ to }) => {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.HELPDESK_FROM_EMAIL;
  if (!apiKey || !from || !to) throw new Error("Password notification is unavailable.");
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    signal: AbortSignal.timeout(5000),
    headers: { accept: "application/json", "api-key": apiKey, "content-type": "application/json" },
    body: JSON.stringify({
      sender: { name: "CampusCore", email: from },
      to: [{ email: to }],
      subject: "Your CampusCore password was updated",
      textContent: "Your CampusCore account password was updated. Other CampusCore sessions were ended. If you did not make this change, use Forgot password and contact your campus administrator.",
    }),
  });
  if (!response.ok) throw new Error("Password notification delivery failed.");
};
