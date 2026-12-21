export const passwordHint = "8 to 100 characters, uppercase, lowercase and a special character, with no leading or trailing spaces.";

export function validatePassword(password) {
  if (password.length < 8 || password.length > 100) return "Password must be 8 to 100 characters.";
  if (password !== password.trim()) return "Password cannot start or end with spaces.";
  if (!/[A-Z]/.test(password)) return "Password must include at least one uppercase letter.";
  if (!/[a-z]/.test(password)) return "Password must include at least one lowercase letter.";
  if (!/[^A-Za-z0-9]/.test(password)) return "Password must include at least one special character.";
  return null;
}

function utf8Length(value) {
  let bytes = 0;
  for (const character of value) {
    const codePoint = character.codePointAt(0);
    bytes += codePoint < 0x80 ? 1 : codePoint < 0x800 ? 2 : codePoint < 0x10000 ? 3 : 4;
  }
  return bytes;
}

export const isVerifiablePassword = (value) => typeof value === "string" && Boolean(value.trim()) &&
  utf8Length(value) <= 72;

export function passwordRequirements(password) {
  return [
    { label: "At least 8 characters", met: [...password].length >= 8 },
    { label: "One uppercase letter", met: /[A-Z]/.test(password) },
    { label: "One lowercase letter", met: /[a-z]/.test(password) },
    { label: "One number", met: /[0-9]/.test(password) },
    { label: "One special character", met: /[^\p{L}\p{N}\s]/u.test(password) },
  ];
}

export function validateNewPassword(value) {
  if (!isVerifiablePassword(value)) return "Enter a non-empty password of at most 72 UTF-8 bytes.";
  if (value !== value.trim()) return "Password cannot start or end with spaces.";
  if (passwordRequirements(value).some((rule) => !rule.met)) return "Please satisfy all password requirements.";
  return "";
}

export function validateRegistrationPassword(value) {
  if (value.length < 8 || value.length > 12) return "Use 8 to 12 characters for the password.";
  if (value !== value.trim()) return "Password cannot start or end with spaces.";
  return validateNewPassword(value) ? "Include an uppercase letter, a lowercase letter, a number and a special character." : null;
}
