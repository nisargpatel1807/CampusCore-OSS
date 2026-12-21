const { createHmac, randomUUID } = require("node:crypto");
const jwt = require("jsonwebtoken");
const { readRuntime } = require("../config/runtime");

const secret = readRuntime().jwtSecret;
const passwordVersion = (hash) => createHmac("sha256", secret).update("campuscore:session:").update(hash).digest("hex");

const signAccountToken = (user, hash = user.password) => jwt.sign({
  id: user._id, id_no: user.id_no, role: user.role, credentialVersion: passwordVersion(hash),
}, secret, { expiresIn: "1d", jwtid: randomUUID() });

module.exports = { passwordVersion, signAccountToken };
