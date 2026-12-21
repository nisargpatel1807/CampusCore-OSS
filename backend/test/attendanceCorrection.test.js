const assert = require("node:assert/strict");
const test = require("node:test");
const { correctAttendance, setCorrectionLock, withinTeacherWindow, lockedReportingPeriod } = require("../utils/attendanceCorrection");
const Attendance = require("../models/Attendance");
const Notification = require("../models/Notification");
const User = require("../models/user");
const id = "1234567890abcdef12345678";
const editor = "1234567890abcdef12345679";
const studentId = "1234567890abcdef12345670";

test("teacher correction uses Kolkata calendar days and a configurable inclusive window", () => {
  const date = new Date("2026-12-31T18:30:00Z");
  assert(withinTeacherWindow(date, new Date("2027-01-08T18:29:59Z"), "7"));
  assert(!withinTeacherWindow(date, new Date("2027-01-08T18:30:00Z"), "7"));
  assert(!withinTeacherWindow(date, new Date("2027-01-08T18:29:59Z"), "6"));
  assert(!withinTeacherWindow(date, new Date("2026-12-31T18:29:59Z"), "7"));
  assert(!withinTeacherWindow(date, date, "-1"));
});

test("configured reporting locks include both boundary dates and can scope to a subject", () => {
  const date = new Date("2026-12-31T18:30:00Z");
  const config = JSON.stringify([{ from:"2027-01-01", to:"2027-01-31", subjectId:id }]);
  assert(lockedReportingPeriod(date, id, config));
  assert(!lockedReportingPeriod(date, editor, config));
  assert.throws(() => lockedReportingPeriod(date, id, "{}"));
});

async function invoke(handler, { role = "teacher", body = { previous:"absent",status:"present",reason:"Roll call reconciliation" } } = {}) {
  const req = {user:{id:editor,role},params:{id,studentId},body};
  const res = { code:200,status(code){this.code=code;return this},json(value){this.value=value;return this} };
  await handler(req,res);
  return res;
}

function fixture(t, { date = new Date(), lock = false, modifiedCount = 1, active = true } = {}) {
  const originalDb = Attendance.db.db;
  Attendance.db.db = { collection: () => ({ findOne: async () => null }) };
  t.after(() => { Attendance.db.db = originalDb; });
  t.mock.method(User, "exists", async () => active);
  t.mock.method(Attendance, "findById", () => ({select:()=>({lean:async()=>({teacher:editor,subject:id,date,correctionLocked:lock})})}));
  return t.mock.method(Attendance, "updateOne",async()=>({modifiedCount}));
}

test("correction records old and new status, reason and actor in one guarded update", async (t) => {
  const write = fixture(t);
  const notify = t.mock.method(Notification, "updateOne", async () => ({ modifiedCount: 1 }));
  assert.equal((await invoke(correctAttendance(async()=>true, operation=>operation()))).code,200);
  assert.equal(notify.mock.callCount(), 1);
  const [filter, update] = write.mock.calls[0].arguments;
  assert.deepEqual(filter.records,{$elemMatch:{student:studentId,status:"absent"}});
  assert.deepEqual(filter.correctionLocked,{$ne:true});
  assert.equal(update.$set["records.$.status"],"present");
  const { at, ...audit } = update.$push.correctionHistory;
  assert(at instanceof Date);
  assert.deepEqual(audit,{student:studentId,editor,role:"teacher",action:"corrected",previous:"absent",updated:"present",reason:"Roll call reconciliation"});
});

test("teacher authorization and reporting locks prevent a correction without writing", async (t) => {
  const write = fixture(t,{lock:true});
  assert.equal((await invoke(correctAttendance(async()=>false, operation=>operation()))).code,403);
  assert.equal((await invoke(correctAttendance(async()=>true, operation=>operation()))).code,409);
  assert.equal((await invoke(correctAttendance(async()=>true, operation=>operation()),{role:"student"})).code,403);
  assert.equal((await invoke(correctAttendance(async()=>true, operation=>operation()),{body:{previous:"absent",status:"present",reason:" "}})).code,400);
  assert.equal(write.mock.callCount(),0);
});

test("expired records require admin, and concurrent stale submissions return conflict", async (t) => {
  const write = fixture(t,{date:new Date(0),modifiedCount:0});
  assert.equal((await invoke(correctAttendance(async()=>true, operation=>operation()))).code,403);
  assert.equal((await invoke(correctAttendance(undefined, operation=>operation()),{role:"admin"})).code,409);
  assert.equal(write.mock.callCount(),1);
});

test("only active admins can reopen a record and the reopening reason is audited", async (t) => {
  const write = fixture(t);
  const body = {locked:false,reason:"Approved correction"};
  assert.equal((await invoke(setCorrectionLock,{body})).code,403);
  assert.equal((await invoke(setCorrectionLock,{role:"admin",body})).code,200);
  const [filter,update] = write.mock.calls[0].arguments;
  assert.equal(filter.correctionLocked,true);
  assert.equal(update.$push.correctionHistory.action,"reopened");
  assert.equal(update.$push.correctionHistory.reason,body.reason);
});

test("a stored reporting period covers a future session only for its configured subject and dates", async (t) => {
  const { isReportingLocked } = require("../utils/attendanceCorrection");
  const original = Attendance.db.db;
  Attendance.db.db = { collection: () => ({findOne: async () => ({
    periods: [{subjectId:id,from:"2030-02-01",to:"2030-02-03",locked:true}],
  })}) };
  t.after(() => { Attendance.db.db = original; });
  assert.equal(await isReportingLocked(new Date("2030-01-31T18:30:00.000Z"),id),true);
  assert.equal(await isReportingLocked(new Date("2030-01-31T18:29:59.999Z"),id),false);
  assert.equal(await isReportingLocked(new Date("2030-02-03T18:30:00.000Z"),id),false);
  assert.equal(await isReportingLocked(new Date("2030-02-02T00:00:00.000Z"),editor),false);
});
