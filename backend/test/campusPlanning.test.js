const test = require("node:test");
const assert = require("node:assert/strict");
const { localStudyPlan, validStudyPlan } = require("../utils/localStudyPlan");
const { timetableConflicts } = require("../utils/timetableConflicts");

test("local exam planning prioritizes an imminent exam and a due assignment without exceeding time", () => {
  const inputs = {
    mode: "exam", planDates: ["2026-12-10", "2026-12-11"], dailyStudyMinutes: 60,
    subjects: [{ name: "DBMS", progress: 92 }, { name: "Networks", progress: 30 }],
    examSchedule: [{ subject: "DBMS", examDate: "2026-12-11" }],
    pendingAssignments: [{ title: "Database report", subject: "DBMS", dueDate: new Date("2026-12-10") }],
  };
  const plan = localStudyPlan(inputs);
  assert.equal(validStudyPlan(plan, inputs), true);
  assert.equal(plan[0].tasks[0].topic, "Database report");
  assert.equal(plan[0].tasks[1].subject, "DBMS");
  assert.ok(!plan[1].tasks.some((task) => task.topic === "Database report"));
  assert.equal(validStudyPlan([{ ...plan[0], totalMinutes: 999 }, plan[1]], inputs), false);
  assert.equal(validStudyPlan([plan[1], plan[0]], inputs), false);
});

test("timetable conflict counts ignore touching slots and identify shared resources", () => {
  const baseline = { dayOfWeek: "Monday", course: "MCA", semester: 1, division: "A", room: "R1", teacher: "T1" };
  assert.deepEqual(timetableConflicts([
    { ...baseline, startTime: "09:00", endTime: "10:00" },
    { ...baseline, startTime: "10:00", endTime: "11:00" },
    { ...baseline, startTime: "09:30", endTime: "10:30", division: "B", room: "R2" },
    { ...baseline, startTime: "09:30", endTime: "10:30", dayOfWeek: "Tuesday" },
  ]), { division: 0, faculty: 2, classroom: 0 });
});
