import { fireEvent, render, screen } from "@testing-library/react";
import App from "./App";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

test("shows the workspace chooser with the four supported roles", () => {
  render(<App />);
  expect(screen.getByRole("heading", { name: /choose your workspace/i })).toBeInTheDocument();
  for (const role of [/admin/i, /teacher/i, /student/i, /helpdesk staff/i]) {
    expect(screen.getByRole("button", { name: role })).toBeInTheDocument();
  }
});

test.each([
  [/admin/i, "/login/admin", /admin login/i],
  [/teacher/i, "/login/teacher", /teacher login/i],
  [/student/i, "/login/student", /student login/i],
  [/helpdesk staff/i, "/staff/login", /helpdesk staff/i],
])("opens the %s workspace login", (role, path, heading) => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: role }));
  expect(window.location.pathname).toBe(path);
  expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
});

test("redirects an unsupported login route to the workspace chooser", () => {
  window.history.replaceState(null, "", "/login/unsupported");
  render(<App />);
  expect(screen.getByRole("heading", { name: /choose your workspace/i })).toBeInTheDocument();
  expect(window.location.pathname).toBe("/");
});

test("an unknown direct URL offers navigation back to the workspace chooser", () => {
  window.history.replaceState(null, "", "/unknown-page");
  render(<App />);
  expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "Choose a workspace" }));
  expect(window.location.pathname).toBe("/");
  expect(screen.getByRole("heading", { name: /choose your workspace/i })).toBeInTheDocument();
});
