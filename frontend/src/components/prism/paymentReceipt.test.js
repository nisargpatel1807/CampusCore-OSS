import paymentReceipt from "./paymentReceipt";

const format = { money: (amount) => "INR " + amount, dateTimeText: (date) => date, methodLabel: (method) => method };

test("receipt uses recorded totals and escapes account and transaction details", () => {
  const html = paymentReceipt({
    receiptNumber: "RC-01", amount: 250, status: "paid", gatewayPaymentId: "<transaction>",
    student: { name: "<script>alert(1)</script>", id_no: "ACCOUNT-01" },
    invoice: { description: "Fees", totalAmount: 1000, balance: 750 },
  }, format);
  const document = new DOMParser().parseFromString(html, "text/html");
  expect(document.querySelector("script")).toBeNull();
  expect(document.body.textContent).toContain("<transaction>");
  expect(document.body.textContent).toContain("INR 1000");
  expect(document.body.textContent).toContain("INR 750");
  expect(document.body.textContent).toContain("INR 250");
  expect(document.querySelector(".print").textContent).toBe("Print / Save as PDF");
});

test("receipt omits unavailable invoice totals and provider data", () => {
  const html = paymentReceipt({ receiptNumber: "RC-02", amount: 250 }, format);
  expect(html).not.toContain("Transaction ID");
  expect(html).not.toContain("Outstanding balance");
  expect(html).not.toContain("undefined");
});
