import { useEffect, useId, useRef } from "react";

export default function QuizAnswerGroup({ question, selected, onSelect }) {
  const groupName = useId();
  const legendRef = useRef(null);

  useEffect(() => {
    legendRef.current?.focus();
  }, []);

  return (
    <fieldset className="min-w-0 py-2">
      <legend ref={legendRef} tabIndex={-1} className="mb-4 w-full break-words rounded-lg border bg-gray-50 p-3 text-sm font-semibold text-gray-800">
        {question.questionText}
      </legend>
      <div className="space-y-2.5">
        {question.options.map((option, index) => (
          <label
            key={index}
            className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-xs transition focus-within:ring-2 focus-within:ring-blue-700 focus-within:ring-offset-2 ${
              selected === index
                ? "border-blue-500 bg-blue-50 font-semibold text-blue-800 shadow-sm"
                : "border-gray-200 text-gray-700 hover:bg-gray-50"
            }`}
          >
            <input
              type="radio"
              name={groupName}
              checked={selected === index}
              onChange={() => onSelect(index)}
              className="h-4 w-4 shrink-0 accent-blue-700"
            />
            <span className="min-w-0 break-words">{option}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
