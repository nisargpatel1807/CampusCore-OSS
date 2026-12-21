import { useLayoutEffect } from "react";
import { createPortal } from "react-dom";

const gap = 8;
const edge = 12;
const focusables = 'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),[tabindex="0"]';

export default function AnchoredOverlay({ anchorRef, overlayRef, onDismiss, width = 400, children }) {
  const role = anchorRef.current?.closest("[data-prism-role]")?.dataset.prismRole;

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const panel = overlayRef.current;
    if (!anchor || !panel) return undefined;
    const viewport = window.visualViewport;
    let frame = 0;
    let measured = null;

    function position() {
      const rect = anchor.getBoundingClientRect();
      const leftEdge = viewport?.offsetLeft ?? 0;
      const topEdge = viewport?.offsetTop ?? 0;
      const viewportWidth = viewport?.width ?? document.documentElement.clientWidth;
      const viewportHeight = viewport?.height ?? window.innerHeight;
      const panelWidth = Math.max(0, Math.min(width, viewportWidth - 2 * edge));
      const left = Math.min(leftEdge + viewportWidth - edge - panelWidth, Math.max(leftEdge + edge, rect.right - panelWidth));
      const above = Math.max(0, rect.top - gap - topEdge - edge);
      const below = Math.max(0, topEdge + viewportHeight - edge - rect.bottom - gap);
      const desired = panel.scrollHeight + 2;
      const flip = below < Math.min(desired, 220) && above > below;
      const available = flip ? above : below;
      const offsets = [left, panelWidth, available, flip ? rect.top - gap : rect.bottom + gap, flip];
      if (measured?.every((value, index) => value === offsets[index])) return;
      measured = offsets;
      panel.style.setProperty("--overlay-left", left + "px");
      panel.style.setProperty("--overlay-width", panelWidth + "px");
      panel.style.setProperty("--overlay-height", available + "px");
      panel.style.setProperty("--overlay-anchor-y", offsets[3] + "px");
      panel.dataset.placement = flip ? "above" : "below";
    }

    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(position);
    }

    function outside(event) {
      if (!anchor.contains(event.target) && !panel.contains(event.target)) onDismiss(false);
    }

    function keydown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onDismiss(true);
      } else if (event.key === "Tab" && panel.contains(document.activeElement)) {
        const stops = [...panel.querySelectorAll(focusables)].filter((element) => element.getClientRects().length);
        const active = document.activeElement;
        if (!stops.length || (event.shiftKey && (active === stops[0] || active === panel)) || (!event.shiftKey && active === stops.at(-1))) {
          event.preventDefault();
          const toolbar = anchor.closest(".signature8-toolbar");
          const controls = [...(toolbar?.querySelectorAll(focusables) || [])].filter((element) => element.getClientRects().length);
          const next = event.shiftKey ? anchor : controls[controls.indexOf(anchor) + 1];
          onDismiss(!next);
          next?.focus({ preventScroll: true });
        }
      }
    }

    position();
    panel.focus({ preventScroll: true });
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
    observer?.observe(anchor);
    observer?.observe(panel);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", keydown);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", keydown);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
    };
  }, [anchorRef, onDismiss, overlayRef, width]);

  return createPortal(
    <div className="prism-workspace-shell workspace-overlay-root workspace-overlay-popover" data-prism-role={role}>
      {children}
    </div>, document.body
  );
}
