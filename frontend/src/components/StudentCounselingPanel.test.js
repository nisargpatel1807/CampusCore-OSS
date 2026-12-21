import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import axios from "axios";
import StudentCounselingPanel from "./StudentCounselingPanel";

jest.mock("axios", () => ({ get: jest.fn(), post: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  axios.get.mockResolvedValue({ data: [] });
});

test("booking fields have labels, required state and associated validation", async () => {
  render(<StudentCounselingPanel onClose={jest.fn()} />);
  const teacher = await screen.findByLabelText("Teacher");
  const required = ["Teacher", "Reason", "Date", "Start", "End"];

  required.forEach((label) => expect(screen.getByLabelText(label)).toBeRequired());
  expect(screen.getByLabelText("Details (optional)")).not.toBeRequired();
  fireEvent.click(screen.getByRole("button", { name: "Request Appointment" }));
  expect(teacher).toHaveFocus();
  expect(teacher).toHaveAccessibleDescription("Please select a teacher.");
  expect(screen.getByLabelText("End")).toHaveAccessibleDescription("Enter an end time.");
  expect(axios.post).not.toHaveBeenCalled();
});
