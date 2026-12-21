import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axios from "axios";
import AdminFeesPanel from "./AdminFeesPanel";

jest.mock("axios", () => ({ get: jest.fn() }));

test("shows an overview failure without fake totals and clears it on refresh", async () => {
  let outage = true;
  axios.get.mockImplementation((url) => {
    if (url.endsWith("/overview") && outage) {
      return Promise.reject({ response: { data: { message: "Overview unavailable" } } });
    }
    return Promise.resolve({ data: {} });
  });
  render(<AdminFeesPanel />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Overview unavailable");
  expect(screen.queryByText("Total Assigned")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /assign to/i })).not.toBeInTheDocument();

  outage = false;
  fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
  await screen.findByText("Total Assigned");
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  expect(screen.getByRole("textbox", { name: "Fee component 1 name" })).toHaveAttribute("maxlength", "100");
  expect(screen.getByLabelText("Installment 1 due date")).toBeRequired();
});
test("opens the selected fee group with its installments and linked payments", async () => {
  axios.get.mockImplementation((url) => Promise.resolve({ data: url.endsWith("/overview") ? {
    invoices: [
      { _id: "fee-1", department: "Computing", course: "MCA", description: "Tuition invoice", totalAmount: 500, paidAmount: 100, balance: 400, status: "partial",
        installments: [{ _id: "term-1", title: "First installment", amount: 500, paidAmount: 100, dueDate: "2026-11-12" }] },
      { _id: "fee-2", department: "Computing", course: "BCA", description: "Other invoice", totalAmount: 200 }
    ],
    payments: [{ _id: "payment-1", invoice: { _id: "fee-1" }, amount: 100, status: "paid", method: "upi", reference: "test-reference" }]
  } : {} }));
  render(<AdminFeesPanel />);
  const buttons = await screen.findAllByRole("button", { name: "View details" });
  fireEvent.click(buttons[1]);
  const dialog = screen.getByRole("dialog", { name: /fee details.*mca/i });
  expect(dialog).toHaveTextContent("Tuition invoice");
  expect(dialog).toHaveTextContent("First installment");
  expect(dialog).toHaveTextContent("test-reference");
  expect(dialog).not.toHaveTextContent("Other invoice");
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
