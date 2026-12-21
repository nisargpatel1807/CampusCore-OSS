import { act, fireEvent, render, screen } from "@testing-library/react";
import axios from "axios";
import App from "../App";

jest.mock("axios", () => ({ get: jest.fn(), post: jest.fn() }));

function openCourseForm() {
  window.history.replaceState(null, "", "/admin/dashboard");
  localStorage.setItem("token", "synthetic-admin-token");
  localStorage.setItem("user", JSON.stringify({ role: "admin" }));
  axios.get.mockImplementation(() => new Promise(() => {}));
  render(<App />);
  fireEvent.click(screen.getAllByRole("button", { name: /add course/i })[0]);
}

afterEach(() => localStorage.clear());

test("labels all required Add Course controls and describes an invalid field", () => {
  openCourseForm();
  for (const name of ["Course Name", "Course Code", "Department", "Duration (in Years)"]) {
    expect(screen.getByLabelText(name)).toBeRequired();
  }
  const code = screen.getByLabelText("Course Code");
  fireEvent.invalid(code);
  expect(code).toHaveAttribute("aria-invalid", "true");
  expect(code).toHaveAccessibleDescription(code.validationMessage);
});

test("course code pattern compiles with Unicode sets and matches the API's character and length rules", () => {
  openCourseForm();
  const pattern = screen.getByLabelText("Course Code").getAttribute("pattern");
  const match = new RegExp("^(?:" + pattern + ")$", "v");
  for (const code of ["CS01", "b2", "A".repeat(20)]) expect(match.test(code)).toBe(true);
  for (const code of ["", "A", "A".repeat(21), "CS_01", "CS/01", "CS 01"]) {
    expect(match.test(code)).toBe(false);
  }
});


test("associates visible labels with required Add Subject controls", () => {
  window.history.replaceState(null, "", "/admin/dashboard");
  localStorage.setItem("token", "synthetic-admin-token");
  localStorage.setItem("user", JSON.stringify({ role: "admin" }));
  axios.get.mockImplementation(() => new Promise(() => {}));
  render(<App />);
  fireEvent.click(screen.getAllByRole("button", { name: /add subject/i })[0]);
  for (const label of ["Select Degree / Course", "Subject Name", "Subject Code", "Semester", "Credits"]) {
    expect(screen.getByLabelText(label, { selector: "input,select" })).toBeInTheDocument();
  }
  expect(screen.queryByLabelText(/assign faculty/i)).not.toBeInTheDocument();
});

test("Subject Code uses a Unicode-sets-compatible pattern", () => {
  window.history.replaceState(null, "", "/admin/dashboard");
  localStorage.setItem("token", "synthetic-admin-token");
  localStorage.setItem("user", JSON.stringify({ role: "admin" }));
  axios.get.mockImplementation(() => new Promise(() => {}));
  render(<App />);
  fireEvent.click(screen.getAllByRole("button", { name: /add subject/i })[0]);
  const code = screen.getByLabelText("Subject Code");
  expect(code).toBeRequired();
  const matches = new RegExp("^(?:" + code.pattern + ")$", "v");
  for (const value of ["CS-01", "b2", "A".repeat(20)]) expect(matches.test(value)).toBe(true);
  for (const value of ["", "A", "A".repeat(21), "CS_01", "CS/01", "CS 01"]) expect(matches.test(value)).toBe(false);
});

test("enrollment updates the server default at rollover and respects an explicit year", async () => {
  window.history.replaceState(null, "", "/admin/dashboard");
  localStorage.setItem("token", "synthetic-admin-token");
  localStorage.setItem("user", JSON.stringify({ role: "admin" }));
  let currentYear = 2026;
  axios.get.mockImplementation((url) => url.endsWith("/student-admission-years")
    ? Promise.resolve({ data: { currentYear, firstYear: 2020 } })
    : new Promise(() => {}));
  render(<App />);
  fireEvent.click(screen.getAllByRole("button", { name: /enroll new student/i })[0]);
  await screen.findByRole("option", { name: "2026" });
  const year = screen.getByLabelText("Admission year");
  expect(year).toHaveValue("2026");
  currentYear = 2027;
  await act(async () => { fireEvent.focus(window); });
  expect(year.options[0].value).toBe("2027");
  expect(year).toHaveValue("2027");
  fireEvent.change(year, { target: { value: "2025" } });
  currentYear = 2028;
  await act(async () => { fireEvent.focus(window); });
  expect(year.options[0].value).toBe("2028");
  expect(year).toHaveValue("2025");
  expect(screen.getByRole("textbox", { name: "Enrollment format preview" })).toHaveAttribute("readonly");
});

test("Add Teacher keeps native validation and shows a toast for the first invalid field", () => {
  window.history.replaceState(null, "", "/admin/dashboard");
  localStorage.setItem("token", "synthetic-admin-token");
  localStorage.setItem("user", JSON.stringify({ role: "admin" }));
  axios.get.mockImplementation(() => new Promise(() => {}));
  axios.post.mockClear();
  render(<App />);
  fireEvent.click(screen.getAllByRole("button", { name: /add teacher/i })[0]);

  const name = screen.getByLabelText("Full name");
  const invalid = new Event("invalid", { bubbles: false, cancelable: true });
  expect(name.form.noValidate).toBe(false);
  expect(fireEvent(name, invalid)).toBe(true);
  expect(screen.getByRole("alert")).toHaveTextContent(name.validationMessage);
  expect(axios.post).not.toHaveBeenCalled();

  const phone = screen.getByLabelText("Phone number (optional)");
  expect(phone).not.toBeRequired();
  fireEvent.change(phone, { target: { value: "12ab3456789012" } });
  expect(phone).toHaveValue("1234567890");
  expect(phone).toHaveAttribute("pattern", "[0-9]{10}");

  const password = screen.getByLabelText("Password");
  expect(password).toHaveAttribute("minlength", "8");
  expect(password).toHaveAttribute("maxlength", "12");
  const rule = new RegExp("^(?:" + password.pattern + ")$", "v");
  expect(rule.test("Faculty!9")).toBe(true);
  expect(rule.test("NoNumber!")).toBe(false);
  expect(rule.test("Password!1234")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(password).toHaveAttribute("type", "text");

  const photo = screen.getByLabelText(/optional profile photo/i);
  fireEvent.change(photo, { target: { files: [new File(["invalid"], "photo.txt", { type: "image/png" })] } });
  expect(photo).toHaveAccessibleDescription(/choose a jpg/i);
});

test("Enroll Student shows native validation, field errors, and the top toast", async () => {
  window.history.replaceState(null, "", "/admin/dashboard");
  localStorage.setItem("token", "synthetic-admin-token");
  localStorage.setItem("user", JSON.stringify({ role: "admin" }));
  axios.get.mockImplementation((url) => url.endsWith("/student-admission-years")
    ? Promise.resolve({ data: { currentYear: 2026, firstYear: 2020 } })
    : new Promise(() => {}));
  render(<App />);
  fireEvent.click(screen.getAllByRole("button", { name: /enroll new student/i })[0]);
  await screen.findByRole("option", { name: "2026" });
  const department = screen.getByLabelText("Department", { selector: "select" });
  const invalid = new Event("invalid", { bubbles: false, cancelable: true });
  expect(department.form.noValidate).toBe(false);
  expect(fireEvent(department, invalid)).toBe(true);
  expect(screen.getByRole("alert")).toHaveTextContent(department.validationMessage);
  expect(department).toHaveAccessibleDescription(department.validationMessage);
  expect(screen.getByLabelText("Surname")).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByLabelText("Email address")).toHaveAttribute("aria-invalid", "true");

  const phone = screen.getByLabelText("Phone number (optional)");
  fireEvent.change(phone, { target: { value: "12x3456789012" } });
  expect(phone).toHaveValue("1234567890");
  expect(phone).not.toBeRequired();

  const password = screen.getByLabelText("Password");
  expect(password).toHaveAttribute("maxlength", "12");
  fireEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(password).toHaveAttribute("type", "text");

  const photo = screen.getByLabelText("Optional profile photo");
  fireEvent.change(photo, { target: { files: [new File(["invalid"], "photo.txt", { type: "text/plain" })] } });
  expect(photo).toHaveAccessibleDescription(/choose a jpg/i);
});
