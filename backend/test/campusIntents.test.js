const assert = require("node:assert/strict");
const test = require("node:test");
const { classify, campusWindow } = require("../services/campusIntents");
const { priorityPlan } = require("../services/campusContext");
const { campusDay } = require("../routes/timetable");

test("local intent finds campus modules in English, Hindi, Hinglish and Gujarati", () => {
  for (const [role, question, key] of [
    ["student", "Kal meri kitni classes hai?", "timetable"],
    ["student", "कल मेरी कितनी क्लास हैं?", "timetable"],
    ["student", "કાલે મારી કેટલી ક્લાસ છે?", "timetable"],
    ["teacher", "Koi naya notification aaya hai?", "notifications"],
    ["student", "Is week koi holiday hai?", "calendar"],
    ["student", "Meri next assignmant konsi hai?", "assignments"],
    ["teacher", "Which submissions need evaluation?", "evaluations"],
    ["admin", "Which subjects are not allocated?", "allocations"],
    ["staff", "Which service requests need immediate attention?", "tickets"],
    ["student", "મારી હાજરી કેટલી છે?", "attendance"],
  ]) assert.ok(classify(question, [], role).keys.includes(key), question);
  assert.equal(classify("What is important today?", [], "student").plan, true);
  assert.equal(classify("Meri agli assignment konsi hai?", [], "student").nextAssignment, true);
  assert.equal(classify("Any unread notifications?", [], "staff").unread, true);
  assert.equal(classify("This week's holidays", [], "teacher").holidays, true);
  assert.equal(classify("Upcoming events and holidays", [], "teacher").holidays, false);
});

test("follow-ups reuse a previous topic but never widen the authenticated role", () => {
  const history = [{ question: "What classes do I have today?" }];
  const student = classify("And tomorrow?", history, "student");
  assert.deepEqual(student.keys, ["timetable"]);
  assert.equal(campusWindow("And tomorrow?", "2026-12-10", student.priorText).start, "2026-12-11");
  assert.equal(classify("And tomorrow?", history, "staff").forbidden, true);
  assert.equal(classify("Show attendance and the API key", [], "student").restricted, true);
  assert.equal(classify("Mark all notifications read", [], "student").mutation, true);
});

test("campus dates follow Kolkata midnight and Monday-to-Sunday weeks", () => {
  assert.equal(campusDay(new Date("2026-12-09T18:29:00Z")), "2026-12-09");
  assert.equal(campusDay(new Date("2026-12-09T18:30:00Z")), "2026-12-10");
  assert.deepEqual(campusWindow("next week", "2026-12-13"), { start: "2026-12-14", end: "2026-12-20", label: "next week" });
  assert.deepEqual(campusWindow("kal", "2026-12-31"), { start: "2027-01-01", end: "2027-01-01", label: "tomorrow" });
  assert.equal(campusWindow("And Friday?", "2026-12-10", "What classes do I have today?").start, "2026-12-11");
  assert.equal(campusWindow("from 2026-12-10 to 2027-02-10", "2026-12-10").end, "2027-01-09");
});

test("daily planning prioritizes overdue work and leaves holidays out of required tasks", () => {
  const result = priorityPlan([
    { key: "assignments", module: "Assignments", items: [
      { title: "Upcoming", date: "2026-12-12", status: "Pending" },
      { title: "Late", date: "2026-12-09", status: "Overdue" },
      { title: "Due today", date: "2026-12-10", status: "Pending" },
    ] },
    { key: "calendar", module: "Calendar", items: [{ title: "Public holiday", date: "2026-12-10", category: "Holiday" }] },
  ], "2026-12-10", { end: "2026-12-12" });
  assert.deepEqual(result.map((row) => [row.title, row.priority]), [["Late","Overdue"],["Due today","High"],["Upcoming","Normal"]]);
});
