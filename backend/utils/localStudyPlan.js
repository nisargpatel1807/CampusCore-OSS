const key = (value) => String(value || "").trim().toLowerCase();

function localStudyPlan({ mode, planDates, dailyStudyMinutes, subjects, pendingAssignments, examSchedule, missedTasks = [] }) {
  const remaining = new Map(subjects.map((subject) => [key(subject.name), 100 - subject.progress]));
  const assigned = new Set();
  const backlog = missedTasks.filter((task) => remaining.has(key(task.subject))).map((task) => ({ ...task }));
  const dayOf = (value) => value instanceof Date ? value.toISOString().slice(0, 10) : String(value || "").slice(0, 10);

  return planDates.map((day) => {
    const ordered = [...subjects].sort((a, b) => score(b) - score(a));
    const tasks = [];
    let available = Number(dailyStudyMinutes);
    function score(subject) {
      const subjectKey = key(subject.name);
      let value = remaining.get(subjectKey);
      if (mode === "exam") {
        const next = examSchedule.filter((exam) => key(exam.subject) === subjectKey && exam.examDate >= day)
          .map((exam) => exam.examDate).sort()[0];
        if (next) {
          const days = (Date.parse(next) - Date.parse(day)) / 86400000;
          value += Math.max(0, 7 - days) * 14;
        }
      }
      return value;
    }
    function add(subject, topic, minutes, type) {
      tasks.push({ subject, topic, minutes, type });
      available -= minutes;
    }
    while (backlog.length && available >= 10 && tasks.length < 3) {
      const item = backlog[0];
      const minutes = Math.min(available, item.minutes);
      add(item.subject, item.topic, minutes, item.type);
      item.minutes -= minutes;
      if (!item.minutes) backlog.shift();
    }
    const due = pendingAssignments.find((assignment) =>
      !assigned.has(assignment) && remaining.has(key(assignment.subject)) &&
      dayOf(assignment.dueDate) && dayOf(assignment.dueDate) <= day);
    if (due && available >= 10) {
      const match = subjects.find((subject) => key(subject.name) === key(due.subject));
      add(match.name, due.title || "Work on the pending assignment", Math.min(30, Math.floor(available / 2)), "Assignment");
      assigned.add(due);
    }
    for (const subject of ordered) {
      if (available < 10 || tasks.length >= 6) break;
      const id = key(subject.name);
      const lowProgress = remaining.get(id) >= 50;
      add(subject.name, lowProgress ? "Study an unfinished topic and recall the main points" : "Practice key concepts and review mistakes",
        Math.min(available, lowProgress ? 35 : 25), lowProgress ? "Learning" : "Practice");
      remaining.set(id, Math.max(0, remaining.get(id) - 15));
    }
    return { day, totalMinutes: dailyStudyMinutes - available, tasks };
  });
}

function validStudyPlan(plan, { planDates, dailyStudyMinutes, subjects }) {
  const allowed = new Set(subjects.map((subject) => key(subject.name)));
  return Array.isArray(plan) && plan.length === planDates.length && plan.every((day, index) => {
    if (!day || day.day !== planDates[index] || !Array.isArray(day.tasks) || day.tasks.length > 24) return false;
    const validTasks = day.tasks.every((task) =>
      task && allowed.has(key(task.subject)) && typeof task.topic === "string" && task.topic.length > 0 && task.topic.length <= 500 &&
      typeof task.type === "string" && task.type.length > 0 && task.type.length <= 60 && Number.isInteger(task.minutes) && task.minutes > 0);
    return validTasks && Number.isInteger(day.totalMinutes) &&
      day.tasks.reduce((sum, task) => sum + task.minutes, 0) === day.totalMinutes && day.totalMinutes <= dailyStudyMinutes;
  });
}

module.exports = { localStudyPlan, validStudyPlan };
