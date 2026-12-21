import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import ChangePassword, { PasswordUpdated } from "./ChangePassword";
import { validateNewPassword } from "../../utils/passwordPolicy";

jest.mock("axios");

test("the client applies the bcrypt limit in UTF-8 bytes and requires a digit", () => {
  expect(validateNewPassword("Aa1!" + "😀".repeat(17))).toBe("");
  expect(validateNewPassword("Aa1!" + "😀".repeat(18))).toBeTruthy();
  expect(validateNewPassword("MissingNumber!")).toBeTruthy();
});

test("validates, toggles individual fields, suppresses duplicate submissions and rotates the current token", async () => {
  localStorage.setItem("token", "old");
  let finish;
  axios.post.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  const onSuccess = jest.fn();
  render(<ChangePassword onCancel={jest.fn()} onSuccess={onSuccess} />);
  const current = screen.getByLabelText(/^Current password$/i);
  const next = screen.getByLabelText(/^New password$/i);
  const confirm = screen.getByLabelText(/^Confirm new password$/i);
  const submit = screen.getByRole("button", { name: /^Update password$/i });
  expect(submit).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /^Show current password$/i }));
  expect(current.type).toBe("text");
  expect(next.type).toBe("password");
  expect(confirm.type).toBe("password");
  fireEvent.change(current, { target: { value: "Original1!" } });
  fireEvent.change(next, { target: { value: "Replacement2!" } });
  fireEvent.change(confirm, { target: { value: "Wrong3!" } });
  fireEvent.blur(confirm);
  expect(screen.getByText("Passwords do not match.")).toBeVisible();
  expect(submit).toBeDisabled();
  fireEvent.change(confirm, { target: { value: "Replacement2!" } });
  expect(submit).toBeEnabled();
  fireEvent.submit(submit.form);
  fireEvent.submit(submit.form);
  expect(axios.post).toHaveBeenCalledTimes(1);
  finish({ data: { token:"rotated", notificationSent:false } });
  await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(true));
  expect(localStorage.getItem("token")).toBe("rotated");
  expect(current.value).toBe("");
});

test("email failure is shown alongside password success", () => {
  render(<PasswordUpdated result={{ emailFailed: true }} />);
  expect(screen.getByRole("status")).toHaveTextContent("Password updated successfully.");
  expect(screen.getByRole("status")).toHaveTextContent("The security email could not be delivered.");
});