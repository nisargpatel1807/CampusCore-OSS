import { useState } from "react";

const guidance = {
  admin: [
    ["Getting started", "Enroll a student", "Open Enroll Student. Choose the degree course and admission year, enter the required identity and contact details, then review the server-generated enrollment preview before saving."],
    ["Academic management", "Allocate a subject", "Open Assign Subject. Choose the course and semester, then the subject, eligible teacher and divisions. Review the selection before saving the allocation."],
    ["Academic management", "Build or change the timetable", "Open Manage Timetable and select the course, semester and division. Set up classrooms and weekly slots. Resolve any room, teacher or division conflict the form flags before saving."],
    ["Campus services", "Assign fees", "Open Fees Management. Configure the applicable fee schedule and installments, select the eligible students and review amounts before assignment."],
    ["Campus services", "Verify Helpdesk resolution proof", "Open Facility Helpdesk and select a request awaiting verification. Review the resolution note, timeline and evidence. Approve completed work or return the request with an explanation."],
  ],
  teacher: [
    ["Getting started", "Take attendance", "Open Mark Attendance, choose an allocated subject and lecture date, then mark each student on the roster. Review the counts and save. Use Attendance History for corrections permitted by campus policy."],
    ["Coursework", "Create an assignment", "Open Assignments. Choose an allocated subject, enter the assignment details and deadline, add the attachment if needed and publish."],
    ["Coursework", "Review student submissions", "From Recent Assignments, select Submissions next to the assignment. Open or download submitted PDFs to review the work. Use Result & CEC Entry for supported academic marks."],
    ["Coursework", "Publish study material", "From Upload Study Material, enter a title, select an allocated subject, attach a supported file and submit. Use View Materials to review the published item."],
  ],
  student: [
    ["Getting started", "Submit an assignment", "Open Assignments and select the pending task. Review its deadline, select Turn In and attach your solution PDF. Confirm the upload and check that the assignment leaves the pending list."],
    ["Learning", "Attempt a quiz", "Open Quizzes, verify the opening time and time limit, then start the quiz. Stay in the quiz tab and submit before the timer expires. Return to Quizzes to review your attempt."],
    ["Learning", "Review your attendance", "Open Attendance Details. Review the overall percentage and filter by subject or date where available. Contact the relevant teacher about a record you believe needs correction."],
    ["Campus services", "Pay fees and find a receipt", "Open My Fees and review your invoice and installments. Start payment from the invoice. Return to My Fees to check verification and view the receipt when it is available."],
    ["Campus services", "Raise a Helpdesk request", "Open Campus Helpdesk and choose the new request action. Enter the location and a clear description. Attach supporting photos if available, then follow the status in your request list."],
  ],
  staff: [
    ["Getting started", "Accept an assigned request", "Open Assigned Requests and select a ticket marked Assigned. Review its location and description, then choose Accept Request & Start Work. The request moves to In Progress."],
    ["Ticket workflow", "Update a request", "Select a ticket in the assigned queue. Its status follows the acceptance, work and verification steps. Use the status filter to find items at each stage."],
    ["Ticket workflow", "Submit resolution proof", "Open an In Progress ticket. Describe the completed work and attach one or two JPG, PNG or WebP photos, up to 5 MB each. Submit the resolution for Admin verification."],
    ["Ticket workflow", "Follow Admin verification", "A submitted resolution appears under Awaiting Verification. Approved work moves to Fixed. If the Admin returns it, open the ticket timeline and review the reason before submitting new evidence."],
  ],
};

export default function WorkspaceHelp({ role }) {
  const [query, setQuery] = useState("");
  const identity = role === "staff"
    ? "Open the account menu to view your staff record or end the session. Campus Administration manages changes to your staff record."
    : "Open Profile & Security to manage your password. Enter the current password and confirm your new one. Use Forgot Password on the sign-in page if you cannot sign in. Campus Administration controls registered identity changes.";
  const troubleshooting = role === "staff"
    ? "Clear queue filters and check Assigned Requests. Only tickets assigned to your active staff account are available. Sign in again if the staff session has expired."
    : "Check your current subject, semester or date filters. Try the relevant dashboard module again. If your session expired, sign in again before reopening it.";
  const entries = [...(guidance[role] || []),
    ["Account & security", "Account access and password help", identity],
    ["Keyboard shortcuts", "Search and navigate with the keyboard", "Press Ctrl or Command + K to open workspace search. Use the arrow keys to select a result, Enter to open it and Escape to close a dialog."],
    ["Notifications", "Read and manage your notifications", "Open the notification bell. Choose an item to mark it read and follow its CampusCore link. Open notification history to review older items or mark visible unread items as read."],
    ["Frequently asked questions", "Why can someone else see different records?", "CampusCore uses your signed-in role and assigned records. Students see their enrolled classes, faculty see allocated subjects, and Helpdesk staff see their assigned requests. Contact Campus Administration if your allocation has changed."],
    ["Troubleshooting", "A record or module seems to be missing", troubleshooting],
  ];
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = entries.filter((entry) => terms.every((term) => entry.join(" ").toLowerCase().includes(term)));
  const categories = [...new Set(matches.map(([category]) => category))];
  return <div className="workspace81-help">
    <label className="workspace81-help-search"><strong>Find a guide</strong>
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search workflows, accounts or shortcuts" />
    </label>
    {matches.length ? <div className="workspace81-help-grid" aria-label="Frequently asked questions">{categories.map((category) =>
      <section key={category}><h3>{category}</h3>
        {matches.filter(([group]) => group === category).map(([, title, answer]) =>
          <details key={title}><summary>{title}</summary><p>{answer}</p></details>)}
      </section>)}</div> : <p role="status" className="signature8-empty-note">No guides match this search.</p>}
  </div>;
}
