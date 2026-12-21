import React, { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import AdminResultPanel from "./AdminResultPanel";

function Fixture() {
  const [open, setOpen] = useState(false);
  return <>
    <button onClick={() => setOpen(true)}>Open results</button>
    {open && <AdminResultPanel onClose={() => setOpen(false)} />}
  </>;
}

test("Results dialog focuses its named close control and restores the opener on Escape", () => {
  render(<Fixture />);
  const opener = screen.getByRole("button", { name: "Open results" });
  opener.focus();
  fireEvent.click(opener);
  const dialog = screen.getByRole("dialog", { name: "Result Management" });
  const close = screen.getByRole("button", { name: "Close Result Management" });
  expect(close).toHaveFocus();
  fireEvent.keyDown(close, { key: "Escape" });
  expect(dialog).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
});
