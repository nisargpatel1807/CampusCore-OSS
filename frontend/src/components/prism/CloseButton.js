import { forwardRef } from "react";

const CloseButton = forwardRef(function CloseButton({ children, className = "", ...props }, ref) {
  return (
    <button type="button" {...props} ref={ref} className={"phase5-close " + className}
      aria-label={props["aria-label"] || (children ? undefined : "Close")}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
      {children}
    </button>
  );
});

export default CloseButton;
