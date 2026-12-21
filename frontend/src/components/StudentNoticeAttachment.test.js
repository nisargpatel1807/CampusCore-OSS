import { fireEvent, render, screen } from "@testing-library/react";
import axios from "axios";
import StudentNoticeAttachment from "./StudentNoticeAttachment";

jest.mock("axios", () => ({ get: jest.fn() }));

beforeEach(() => localStorage.setItem("token", "signed-in"));
afterEach(() => localStorage.clear());

test("requests the image with authorization and announces a missing attachment", async () => {
  axios.get.mockRejectedValueOnce(new Error("Not found"));
  render(<StudentNoticeAttachment url="/uploads/missing.png" name="Notice image" type="image/png" />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Attachment unavailable");
  expect(axios.get).toHaveBeenCalledWith(expect.stringContaining("/uploads/missing.png"), expect.objectContaining({
    headers: { Authorization: "Bearer signed-in" }, responseType: "blob",
  }));
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
});

test("announces a failed document download and leaves the retry control available", async () => {
  axios.get.mockRejectedValueOnce(new Error("Not found"));
  render(<StudentNoticeAttachment url="/uploads/missing.pdf" name="Notice PDF" type="application/pdf" />);
  fireEvent.click(screen.getByRole("button", { name: "Download attachment" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Attachment unavailable");
  expect(screen.getByRole("button", { name: "Download attachment" })).toBeEnabled();
});
