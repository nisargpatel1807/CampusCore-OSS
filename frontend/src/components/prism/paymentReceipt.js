const escapeText = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));

export default function paymentReceipt(record, { money, dateTimeText, methodLabel, institution }) {
  const student = record.student || {};
  const invoice = record.invoice || {};
  const rows = (pairs) => pairs
    .filter(([, value]) => value !== "" && value != null)
    .map(([label, value]) => `<tr><th scope="row">${escapeText(label)}</th><td>${escapeText(value)}</td></tr>`).join("");
  const course = [invoice.course || student.course, (invoice.semester || student.semester) &&
    "Semester " + (invoice.semester || student.semester)].filter(Boolean).join(" · ");
  const studentRows = rows([
    ["Student", student.name || [student.firstName, student.surname].filter(Boolean).join(" ")],
    ["Enrollment number", student.id_no], ["Department", invoice.department || student.department], ["Course", course],
  ]);
  const invoiceRows = rows([
    ["Invoice", invoice.description], ["Academic year", invoice.academicYear],
    ["Assigned fee", invoice.totalAmount == null ? null : money(invoice.totalAmount)],
    ["Outstanding balance", invoice.balance == null ? null : money(invoice.balance)],
  ]);
  const transactionRows = rows([
    ["Payment date", record.paidAt && dateTimeText(record.paidAt)],
    ["Payment method", record.method && methodLabel(record.method)],
    ["Transaction ID", record.gatewayPaymentId || record.reference],
    ["Payment status", record.status === "paid" ? "Paid" : record.status],
  ]);

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CampusCore receipt ${escapeText(record.receiptNumber)}</title>
<style>
*{box-sizing:border-box}body{font:14px/1.5 system-ui,sans-serif;margin:auto;max-width:800px;padding:30px;color:#152640;background:#f1f6fb}
main{background:white;border:1px solid #dce7f2;border-radius:20px;overflow:hidden}.head{padding:24px 30px;background:linear-gradient(122deg,#eef2ff,#e9f9fc);border-bottom:1px solid #dce7f2}
.brand{font-weight:800;color:#243675;font-size:21px}h1{font-size:30px;letter-spacing:-.06em;margin:8px 0 0}p{margin:5px 0}.inside{padding:24px 30px}.total{border-radius:12px;border:1px solid #b6ecdb;background:#ecfbf5;padding:12px 16px;margin-bottom:16px;color:#065f46}
.total strong{display:block;font-size:24px}.grid{display:grid;gap:16px;grid-template-columns:1fr 1fr}h2{font-size:15px;margin:0 0 5px}table{width:100%;border-collapse:collapse;overflow-wrap:anywhere}
th,td{padding:7px 5px;border-bottom:1px solid #e2e8f0;text-align:left}th{font-weight:550;color:#3c526a}td{font-weight:650}
.transaction{margin:18px 0}footer{font-size:12px;color:#3c526a}.print{background:#304ca0;color:#fff;padding:11px 16px;border:0;border-radius:9px;font:inherit;margin-top:16px;cursor:pointer}
@media(max-width:560px){body{padding:10px}.head,.inside{padding:16px}.grid{grid-template-columns:1fr}}
@page{size:A4;margin:14mm}@media print{body{padding:0;background:white}.print{display:none}main{border-radius:0}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
</style></head><body><main>
<header class="head"><div class="brand">◇ CampusCore</div><h1>Fee payment receipt</h1><p>Receipt no. ${escapeText(record.receiptNumber)}</p>
${institution ? `<p>${escapeText(institution)}</p>` : ""}</header>
<div class="inside"><div class="total">Amount paid<strong>${escapeText(money(record.amount))}</strong></div>
<div class="grid"><section><h2>Student details</h2><table><tbody>${studentRows}</tbody></table></section>
<section><h2>Fee details</h2><table><tbody>${invoiceRows}</tbody></table></section></div>
<section class="transaction"><h2>Transaction details</h2><table><tbody>${transactionRows}</tbody></table></section>
<footer>Issued after the payment gateway confirmed capture.</footer></div></main>
<button type="button" class="print" onclick="window.print()">Print / Save as PDF</button></body></html>`;
}
