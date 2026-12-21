export function csvCell(value) {
  const text = String(value ?? "");
  const safe = typeof value === "string" && /^[\s\uFEFF]*[=+@-]/.test(text) ? "'" + text : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}
