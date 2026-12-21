const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("./models/user");
const { validateNewPassword } = require("./utils/passwordPolicy");
require("dotenv").config({ quiet: true });

async function bootstrapAdmin() {
  const { MONGO_URI, BOOTSTRAP_ADMIN_ID, BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_PASSWORD } = process.env;
  if (!MONGO_URI || !BOOTSTRAP_ADMIN_ID || !BOOTSTRAP_ADMIN_NAME || !BOOTSTRAP_ADMIN_EMAIL) {
    throw new Error("Set MONGO_URI and all BOOTSTRAP_ADMIN settings.");
  }
  const passwordError = validateNewPassword(BOOTSTRAP_ADMIN_PASSWORD);
  if (passwordError) throw new Error(passwordError);
  await mongoose.connect(MONGO_URI);
  if (await User.exists({ role: "admin" })) {
    console.log("An admin account already exists. Existing accounts were left unchanged.");
    return;
  }
  await User.create({
    id_no: BOOTSTRAP_ADMIN_ID,
    name: BOOTSTRAP_ADMIN_NAME,
    email: BOOTSTRAP_ADMIN_EMAIL,
    role: "admin",
    password: await bcrypt.hash(BOOTSTRAP_ADMIN_PASSWORD, 12),
  });
  console.log("Admin created. Clear the BOOTSTRAP_ADMIN settings.");
}
bootstrapAdmin().catch((error) => {
  const safeMessage = error.name === "Error" ? error.message : "Check the database connection and admin account fields.";
  console.error("Admin setup failed.", safeMessage);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
