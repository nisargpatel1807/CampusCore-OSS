const { readRuntime } = require("../config/runtime");
const jwt = require("jsonwebtoken");
const HelpdeskStaff = require("../models/HelpdeskStaff");

const JWT_SECRET = readRuntime().jwtSecret;

module.exports = async (req, res, next) => {
  let decoded;
  try {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) return res.status(401).json({ message: "Helpdesk staff access token is required." });
    const token = header.slice(7).trim();
    decoded = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    if (decoded.role !== "helpdesk_staff" || decoded.type !== "helpdesk_access" || !/^[a-f0-9]{24}$/i.test(decoded.id || "")) {
      return res.status(403).json({ message: "Invalid helpdesk staff access token." });
    }
  } catch {
    return res.status(401).json({ message: "Helpdesk staff access token is invalid or expired." });
  }
  try {
    const staff = await HelpdeskStaff.findOne({ _id: decoded.id, active: true }).lean();
    if (!staff) return res.status(401).json({ message: "This helpdesk staff account is inactive or unavailable." });
    req.helpdeskStaff = staff;
  } catch {
    return res.status(503).json({ message: "Helpdesk session verification is temporarily unavailable." });
  }
  next();
};
