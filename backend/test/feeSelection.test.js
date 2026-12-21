const assert = require("node:assert/strict");
const test = require("node:test");
const express = require("express");
const User = require("../models/user");
const { signAccountToken } = require("../utils/accountSession");

test("fee assignment rejects malformed IDs and ineligible divisions before invoice creation", async (t) => {
  const admin = { _id:"67bfa1bde7b7b5024db0b020", role:"admin", status:true, password:"fixture-hash" };
  const student = "67bfa1bde7b7b5024db0b021";
  t.mock.method(User, "findById", () => ({ select: () => ({ lean: async () => admin }) }));
  const filters = [];
  t.mock.method(User, "find", (filter) => {
    filters.push(filter);
    return { select: () => ({ lean: async () => [] }) };
  });
  const app = express();
  app.use(express.json());
  app.use("/fees", require("../routes/fees"));
  const server = await new Promise((resolve) => { const result = app.listen(0, "127.0.0.1", () => resolve(result)); });
  t.after(() => server.close());
  const send = (studentIds) => fetch("http://127.0.0.1:" + server.address().port + "/fees/admin/invoices/bulk", {
    method:"POST", headers:{ Authorization:"Bearer " + signAccountToken(admin), "Content-Type":"application/json" },
    body:JSON.stringify({ mode:"selected", studentIds, target:{ semester:2, division:"a" } }),
  });
  assert.equal((await send([student,"invalid"])).status,400);
  assert.equal(filters.length,0);
  const outside = await send([student]);
  assert.equal(outside.status,400);
  assert.match((await outside.json()).message,/outside the selected academic group/);
  assert.deepEqual(filters[0]._id.$in,[student]);
  assert.equal(filters[0].semester,2);
  assert.equal(filters[0].division,"A");
});
