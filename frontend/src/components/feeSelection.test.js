import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import AdminFeesPanel from "./AdminFeesPanel";

jest.mock("axios", () => ({ get: jest.fn(), post: jest.fn() }));

test("fee assignment reviews and sends only the explicitly selected students", async () => {
  axios.get.mockImplementation(async (url) => ({
    data: url.endsWith("/meta") ? { courses: [{ _id: "course", courseName: "Computing" }] } :
      url.endsWith("/students") ? { students: [
        { _id: "a", name: "Avery", id_no: "A01", division: "A", course: "Computing", semester: 2 },
        { _id: "b", name: "Blair", id_no: "B01", division: "B", course: "Computing", semester: 2 },
      ] } : {},
  }));
  axios.post.mockResolvedValue({ data: { assigned: 1 } });
  render(<AdminFeesPanel />);
  await screen.findByRole("checkbox", { name: /Avery/ });
  fireEvent.change(screen.getByLabelText("Course", { exact: true }), { target: { value:"Computing" } });
  await screen.findByRole("checkbox", { name: /Blair/ });
  fireEvent.click(screen.getByRole("button", { name: /select all shown/i }));
  expect(screen.getByRole("checkbox", { name: /Blair/ })).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: /clear selection/i }));
  fireEvent.change(screen.getByRole("textbox", { name: "Search students" }), { target:{ value:"A01" } });
  fireEvent.click(screen.getByRole("button", { name: /select all shown/i }));
  expect(screen.getByRole("checkbox", { name: /Avery/ })).toBeChecked();
  expect(screen.queryByRole("checkbox", { name: /Blair/ })).toBeNull();
  fireEvent.change(screen.getByLabelText("Fee Description"), { target:{ value:"Tuition" } });
  fireEvent.change(screen.getByLabelText("Fee component 1 name"), { target:{ value:"Tuition" } });
  fireEvent.change(screen.getByLabelText("Fee component 1 amount"), { target:{ value:"500" } });
  fireEvent.change(screen.getByLabelText("Installment 1 due date"), { target:{ value:"2099-12-30" } });
  fireEvent.click(screen.getByRole("button", { name:/assign to 1 selected/i }));
  await screen.findByRole("dialog", { name:"Confirm fee assignment" });
  expect(axios.post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name:"Confirm assignment" }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledWith(expect.stringContaining("/admin/invoices/bulk"), expect.objectContaining({ mode:"selected", studentIds:["a"] }), expect.anything()));
});
