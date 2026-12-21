import { fireEvent, render, screen } from "@testing-library/react";
import QuizAnswerGroup from "./QuizAnswerGroup";

const question = { questionText: "Which value is even?", options: ["One", "Two"] };

test("names the radio group and its options and puts focus at the question", () => {
  render(<QuizAnswerGroup question={question} onSelect={() => {}} />);
  expect(screen.getByRole("group", { name: question.questionText })).toBeInTheDocument();
  expect(screen.getByText(question.questionText)).toHaveFocus();
  expect(screen.getByRole("radio", { name: "One" })).not.toBeChecked();
  expect(screen.getByRole("radio", { name: "Two" })).not.toBeChecked();
});

test("selects by answer label and preserves the controlled answer index", () => {
  const onSelect = jest.fn();
  const { rerender } = render(<QuizAnswerGroup question={question} onSelect={onSelect} />);
  fireEvent.click(screen.getByText("Two"));
  expect(onSelect).toHaveBeenCalledWith(1);
  rerender(<QuizAnswerGroup question={question} selected={1} onSelect={onSelect} />);
  expect(screen.getByRole("radio", { name: "Two" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "One" })).not.toBeChecked();
});
