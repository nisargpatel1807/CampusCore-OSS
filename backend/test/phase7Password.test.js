const assert = require("node:assert/strict");
const test = require("node:test");
const express = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/user");
const OtpChallenge = require("../models/OtpChallenge");
const Attempts = require("../models/AuthAttempt");
const mail = require("../services/emailService");
const { validateNewPassword } = require("../utils/passwordPolicy");

let delivered;
let otp;
mail.sendPasswordChangedEmail = async (message) => {
  if (message.to.startsWith("student")) throw new Error("Fixture delivery failure");
  delivered = message;
};
mail.sendAccountOtpEmail = async (message) => { otp = message.otp; };
const auth = require("../routes/auth");

const current = "OldPass1!";
const next = "NewPass2!";
const resetPassword = "ResetPass3!";
const invalid = ["", "   ", "Ab1!", "password1!", "PASSWORD1!", "Password!", "Password1", "Password1 ", "Aa1!" + "😀".repeat(18)];

async function setup(t, role) {
  const account = {
    _id: "67bfa1bde7b7b5024db0b001", id_no: "ACCOUNT01", role,
    email: role + "@example.invalid", status: true, password: await bcrypt.hash(current, 4),
  };
  const attempts = new Map();
  let challenge;
  let forceExpiry = false;
  const snapshot = () => ({ ...account });
  const failUnique = () => Object.assign(new Error("Duplicate fixture key"), { code: 11000 });
  const matches = (row, query) => row && Object.entries(query).every(([key,value]) => {
    const actual = row[key];
    if (value && !(value instanceof Date) && typeof value === "object") {
      return Object.entries(value).every(([op, boundary]) => op === "$lt" ? actual < boundary :
        op === "$gt" ? actual > boundary : op === "$lte" ? actual <= boundary : actual !== boundary);
    }
    return actual === value;
  });
  t.mock.method(User, "findById", (id) => {
    const row = id === account._id ? snapshot() : null;
    return { select: () => ({ lean: async () => row, then: (resolve) => resolve(row) }), then: (resolve) => resolve(row) };
  });
  t.mock.method(User, "findOne", async (query) => matches(account, query) ? snapshot() : null);
  t.mock.method(User, "find", () => ({ limit: async () => [snapshot()] }));
  t.mock.method(User, "updateOne", async (query, update) => {
    if (!matches(account, query)) return { modifiedCount: 0 };
    Object.assign(account, update.$set);
    return { modifiedCount: 1 };
  });
  t.mock.method(Attempts, "findOneAndUpdate", async ({ _id }) => {
    const count = (attempts.get(_id) || 0) + 1;
    attempts.set(_id, count);
    return { count };
  });
  t.mock.method(OtpChallenge, "findOneAndUpdate", async (query, update, options) => {
    if (forceExpiry && challenge) challenge.expiresAt = new Date(0);
    if (!matches(challenge, query)) {
      if (!options?.upsert) return null;
      if (challenge) throw failUnique();
    }
    challenge = { ...challenge, ...update.$set };
    return { ...challenge };
  });
  t.mock.method(OtpChallenge, "updateOne", async (query, update) => {
    if (matches(challenge, query)) challenge.attempts += update.$inc.attempts;
  });
  t.mock.method(OtpChallenge, "exists", async (query) => Boolean(matches(challenge, query)));
  const app = express().use(express.json()).use("/auth", auth);
  const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const request = (endpoint, { token, payload, method = payload === undefined ? "GET" : "POST" } = {}) =>
    fetch("http://127.0.0.1:" + server.address().port + "/auth/" + endpoint, {
      method,
      headers: { "Content-Type":"application/json", ...(token && { Authorization: "Bearer " + token }) },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
  const login = (password) => request("login", { payload: { id_no: account.id_no, role, password } });
  const change = (token, value = next, previous = current, confirmation = value) => request("change-password", {
    token, payload: { currentPassword: previous, newPassword: value, confirmPassword: confirmation, userId: "ignored" },
  });
  const recovery = (stage, extra = {}) => request("forgot-password/" + stage, {
    payload: { id_no: account.id_no, email: account.email, role, ...extra },
  });
  return { request, login, change, recovery, attempts, account, expire: () => { forceExpiry = true; } };
}

test("new password policy validates every requirement and the bcrypt UTF-8 limit", () => {
  for (const value of invalid) assert.ok(validateNewPassword(value));
  assert.equal(validateNewPassword("Aa1!" + "😀".repeat(17)), null);
  assert.ok(validateNewPassword("Password1  "));
  assert.equal(validateNewPassword(next), null);
});

for (const role of ["teacher", "student"]) {
  test(role + " password change rotates the session, rejects other JWTs and preserves account restrictions", async (t) => {
    const { login, change, request, attempts, account } = await setup(t, role);
    const first = await (await login(current)).json();
    const other = await (await login(current)).json();
    assert.notEqual(first.token, other.token);
    assert.equal((await request("me", { token: other.token })).status, 200);
    assert.equal((await change(undefined)).status, 401);
    for (const value of invalid) assert.equal((await change(first.token, value)).status, 400);
    assert.equal((await change(first.token, next, " ")).status, 400);
    assert.equal((await change(first.token, next, current, "Different4!")).status, 400);
    assert.equal((await change(first.token, current)).status, 400);
    assert.equal((await change(first.token, next, "Incorrect1!")).status, 400);
    attempts.clear();
    for (let i=0; i<5; i++) assert.equal((await change(first.token, next, "Incorrect1!")).status, 400);
    assert.equal((await change(first.token)).status, 429);
    attempts.clear();
    for (const endpoint of ["email/request-otp","email/verify-otp","profile-photo"]) {
      assert.equal((await request(endpoint,{ token:first.token,payload:{} })).status, 403);
    }
    assert.equal((await request("update-profile",{ token:first.token,method:"PUT",payload:{ newPassword:next } })).status, 403);
    assert.equal((await request("update-profile",{ token:first.token,method:"PUT",payload:{ name:"New Name", email:"new@example.invalid" } })).status, 403);
    const response = await change(first.token);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.message, "Password updated successfully.");
    assert.equal(result.notificationSent, role === "teacher");
    if (role === "teacher") assert.deepEqual(delivered, { to: account.email });
    assert.equal((await login(current)).status, 401);
    assert.equal((await login(next)).status, 200);
    assert.equal((await request("me",{token:other.token})).status, 401);
    assert.equal((await request("me",{token:result.token})).status, 200);
    assert.ok(await bcrypt.compare(next, account.password));
  });

  test(role + " recovery checks email, cooldown, one-time proof and revokes sessions", async (t) => {
    const { login, request, recovery } = await setup(t, role);
    const { token } = await (await login(current)).json();
    assert.equal((await recovery("request-otp",{email:"other@example.invalid"})).status, 400);
    assert.equal((await recovery("request-otp")).status, 200);
    assert.equal((await recovery("request-otp")).status, 429);
    const verified = await recovery("verify-otp", { otp });
    assert.equal(verified.status, 200);
    const { resetToken } = await verified.json();
    assert.equal((await recovery("verify-otp", { otp })).status, 400);
    assert.equal((await recovery("reset", { newPassword:resetPassword, confirmPassword:resetPassword })).status, 403);
    assert.equal((await recovery("reset", { resetToken, newPassword:"NoNumber!", confirmPassword:"NoNumber!" })).status, 400);
    const payload = { resetToken, newPassword:resetPassword, confirmPassword:resetPassword };
    const results = await Promise.all([recovery("reset", payload), recovery("reset", payload)]);
    assert.deepEqual(results.map((response) => response.status).sort(), [200,403]);
    assert.equal((await request("me", {token})).status, 401);
    assert.equal((await login(current)).status, 401);
    assert.equal((await login(resetPassword)).status, 200);
  });
}

test("OTP attempt limits reject even the correct code after repeated failures", async (t) => {
  const { recovery } = await setup(t, "teacher");
  assert.equal((await recovery("request-otp")).status, 200);
  const incorrect = otp === "123456" ? "654321" : "123456";
  for (let i=0; i<5; i++) assert.equal((await recovery("verify-otp", { otp:incorrect })).status, 400);
  assert.equal((await recovery("verify-otp", { otp })).status, 400);
});

test("an expired OTP is rejected even when no attempts have been used", async (t) => {
  const { recovery, expire } = await setup(t, "teacher");
  assert.equal((await recovery("request-otp")).status, 200);
  expire();
  assert.equal((await recovery("verify-otp", { otp })).status, 400);
});

test("Admin compatibility password changes still sign a replacement session", async (t) => {
  const { request, login } = await setup(t, "admin");
  const { token } = await (await login(current)).json();
  const response = await request("update-profile", {
    token, method: "PUT", payload: { currentPassword: current, newPassword: next, confirmPassword: next },
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal((await request("me", { token: result.token })).status, 200);
  assert.equal((await request("me", { token })).status, 401);
});

test("Admin can change their name and verify a new registered email", async (t) => {
  const { account, request, login } = await setup(t, "admin");
  const { token } = await (await login(current)).json();
  const email = "replacement@example.invalid";
  const update = (payload) => request("update-profile", { token, method: "PUT", payload });
  assert.equal((await update({ name: "X" })).status, 400);
  assert.equal((await update({ name: "New Admin Name" })).status, 200);
  assert.equal(account.name, "New Admin Name");
  assert.equal((await update({ email })).status, 400);
  assert.equal((await request("email/request-otp", { token, payload: { email } })).status, 200);
  const verify = (target) => request("email/verify-otp", { token, payload: { email: target, otp } });
  assert.equal((await verify("other@example.invalid")).status, 400);
  assert.equal((await verify(email)).status, 200);
  assert.equal(account.email, email);
  assert.equal(account.name, "New Admin Name");
  assert.equal((await verify(email)).status, 400);
});
