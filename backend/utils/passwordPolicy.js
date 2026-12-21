const validatePassword = (value) => {
  const password = String(value ?? "");
  if (password.length < 8 || password.length > 100) return "Password must be 8–100 characters.";
  if (password !== password.trim()) return "Password cannot start or end with spaces.";
  if (!/[A-Z]/.test(password)) return "Password must include at least one uppercase letter.";
  if (!/[a-z]/.test(password)) return "Password must include at least one lowercase letter.";
  if (!/[^A-Za-z0-9]/.test(password)) return "Password must include at least one special character.";
  return null;
};
const isVerifiablePassword = (value) => typeof value === "string" && Boolean(value.trim()) &&
  Buffer.byteLength(value, "utf8") <= 72;

function validateNewPassword(value) {
  if (!isVerifiablePassword(value)) return "Enter a non-empty password of at most 72 UTF-8 bytes.";
  if ([...value].length < 8) return "Password must contain at least 8 characters.";
  if (value !== value.trim()) return "Password cannot start or end with spaces.";
  if (!/[A-Z]/.test(value)) return "Password must include at least one uppercase letter.";
  if (!/[a-z]/.test(value)) return "Password must include at least one lowercase letter.";
  if (!/[0-9]/.test(value)) return "Password must include at least one number.";
  if (!/[^\p{L}\p{N}\s]/u.test(value)) return "Password must include at least one special character.";
  return null;
}


function validateRegistrationPassword(value) {
  if (value.length < 8 || value.length > 12) return "Use 8 to 12 characters for the password.";
  if (value !== value.trim()) return "Password cannot start or end with spaces.";
  return validateNewPassword(value) ? "Include an uppercase letter, a lowercase letter, a number and a special character." : null;
}

module.exports = { validatePassword, validateNewPassword, validateRegistrationPassword, isVerifiablePassword };
