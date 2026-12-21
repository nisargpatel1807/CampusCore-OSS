import { useLayoutEffect } from "react";

// Animate a presentation-only copy. Effects, form state and focus in the real overlay
// still end immediately. Snapshots can never receive pointer or keyboard input.
export default function useOverlayExit(ref, kind = "dialog", enabled = true) {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !enabled) return undefined;

    return () => {
      const owner = node.closest(".prism-workspace-shell, .prism");
      if (!node.isConnected || !Element.prototype.animate ||
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

      const rect = node.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const copy = node.cloneNode(true);
      const copyNodes = [copy, ...copy.querySelectorAll("*")];
      const scrollPositions = [node, ...node.querySelectorAll("*")].flatMap((child, index) =>
        child.scrollTop || child.scrollLeft ? [[index, child.scrollLeft, child.scrollTop]] : []
      );
      copy.removeAttribute("id");
      copy.removeAttribute("role");
      copy.removeAttribute("aria-modal");
      copy.removeAttribute("aria-labelledby");
      copy.removeAttribute("aria-label");
      copy.removeAttribute("open");
      copy.querySelectorAll("[id], [name], [autofocus]").forEach((child) => {
        child.removeAttribute("id");
        child.removeAttribute("name");
        child.removeAttribute("autofocus");
      });
      copy.querySelectorAll("input, textarea").forEach((control) => {
        control.removeAttribute("value");
        control.value = "";
        if (control.tagName === "TEXTAREA") control.textContent = "";
      });

      const host = document.createElement("div");
      const nested = node.parentElement?.closest(".prism-workspace-dialog");
      host.className = owner?.classList.contains("prism-workspace-shell")
        ? "prism-workspace-shell phase5-exit-host" : "prism phase5-exit-host";
      host.dataset.prismRole = owner?.dataset.prismRole || node.dataset.prismRole || "general";
      host.dataset.exitKind = kind;
      if (nested) host.dataset.exitNested = "true";
      host.inert = true;
      host.setAttribute("aria-hidden", "true");

      if (kind === "popover" || kind === "native") {
        Object.assign(copy.style, {
          position: "absolute", inset: "auto", top: rect.top + "px", left: rect.left + "px",
          width: rect.width + "px", maxHeight: rect.height + "px", margin: "0", display: "flex",
        });
      }
      copy.classList.add("phase5-exit-copy");
      host.append(copy);

      queueMicrotask(() => {
        if (node.isConnected || (owner && !owner.isConnected)) return;
        document.body.append(host);
        scrollPositions.forEach(([index, left, top]) => {
          copyNodes[index].scrollLeft = left;
          copyNodes[index].scrollTop = top;
        });
        const animation = host.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: parseFloat(getComputedStyle(host).getPropertyValue("--signature-exit")),
          easing: "cubic-bezier(.4,0,.5,1)",
          fill: "both",
        });
        animation.finished.then(() => host.remove(), () => host.remove());
      });
    };
  }, [ref, kind, enabled]);
}
