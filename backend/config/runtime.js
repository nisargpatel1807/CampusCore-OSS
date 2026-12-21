const { randomBytes } = require("node:crypto");
const developmentSecret = randomBytes(32).toString("hex");

function readRuntime(env = process.env) {
  const production = env.NODE_ENV === "production";
  const jwtSecret = env.JWT_SECRET?.trim();
  if (production && (!jwtSecret || jwtSecret.length < 32 || jwtSecret === "campuscore_secret_key_2026")) {
    throw new Error("Set a strong JWT_SECRET before starting production.");
  }
  if (production && !/^mongodb(?:\+srv)?:\/\//.test(env.MONGO_URI || "")) {
    throw new Error("Set MONGO_URI before starting production.");
  }
  const allowedOrigins = new Set(production ? [] : ["http://localhost:3000", "http://127.0.0.1:3000"]);
  for (const value of (env.CORS_ALLOWED_ORIGINS || "").split(",").map((item) => item.trim()).filter(Boolean)) {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.origin !== value || (production && url.protocol !== "https:")) {
      throw new Error("CORS_ALLOWED_ORIGINS must contain exact HTTP origins, using HTTPS in production.");
    }
    allowedOrigins.add(value);
  }
  const port = Number(env.PORT || 5000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be an integer from 1 to 65535.");
  return { jwtSecret: jwtSecret || developmentSecret, allowedOrigins, port };
}

module.exports = { readRuntime };
