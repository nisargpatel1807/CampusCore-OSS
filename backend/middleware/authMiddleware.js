const { readRuntime } = require("../config/runtime");
const jwt = require("jsonwebtoken");
const User = require("../models/user");
const { passwordVersion } = require("../utils/accountSession");

const JWT_SECRET = readRuntime().jwtSecret;

module.exports = async function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : authHeader.trim();
  if (!token) return res.status(401).json({ message: "Authorization token required." });

  let claims;
  try {
    claims = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    if (!/^[a-f0-9]{24}$/i.test(claims.id || "") || !["student", "teacher", "admin"].includes(claims.role)) throw new Error();
  } catch {
    return res.status(401).json({ message: "Invalid or expired session." });
  }

  try {
    const user = await User.findById(claims.id).select("role status password +passwordSessionsRevoked").lean();
    if (!user || user.status === false || user.role !== claims.role ||
        (claims.credentialVersion === undefined ? user.passwordSessionsRevoked : claims.credentialVersion !== passwordVersion(user.password))) {
      return res.status(401).json({ message: "Your session has ended. Please sign in again." });
    }
    req.user = claims;
    req.accountCredentialVersion = passwordVersion(user.password);
  } catch {
    return res.status(503).json({ message: "Session verification is temporarily unavailable." });
  }
  next();
};
