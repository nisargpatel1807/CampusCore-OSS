const router = require("express").Router();
const auth = require("../middleware/authMiddleware");
const staffAuth = require("../middleware/helpdeskStaffAuth");
const { campusContext } = require("../services/campusContext");
const { campusDay } = require("./timetable");
const { classify, roleTopics, campusWindow } = require("../services/campusIntents");
const { answerCampusQuestion, classifyCampusQuestion, campusProviderConfigured } = require("../services/geminiService");

const calls = new Map();
const briefings = new Map();
const minute = 60000;

function rateAllowed(identity) {
  const now = Date.now();
  for (const [id, entry] of calls) if (entry.expiry <= now) calls.delete(id);
  const key = identity.role + ":" + identity.id;
  const entry = calls.get(key) || { count: 0, expiry: now + minute };
  if (entry.count >= 8 || (!calls.has(key) && calls.size >= 4000)) return false;
  entry.count++;
  calls.set(key, entry);
  return true;
}

function cachedBriefing(identity, now) {
  const instant = +now;
  for (const [key, entry] of briefings) if (entry.expiry <= instant) briefings.delete(key);
  const key = identity.role + ":" + identity.id + ":" + campusDay(now);
  if (briefings.has(key)) return briefings.get(key).promise;
  const promise = campusContext(identity, now).catch((error) => { briefings.delete(key); throw error; });
  if (briefings.size < 500) briefings.set(key, { expiry: instant + 15000, promise });
  return promise;
}

function redact(text) {
  return text.normalize("NFKC")
    .replace(/\b(?:https?:\/\/|mongodb(?:\+srv)?:\/\/)\S+/gi, "[link removed]")
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "[email removed]")
    .replace(/\b(?:bearer\s+)?[A-Za-z0-9_-]{18,}(?:\.[A-Za-z0-9_-]{10,}){0,2}\b/gi, "[identifier removed]")
    .replace(/\b(?:HD-[a-f\d]{6,24}|(?:ADMIN|MCA|BCA|TEACH|STU|STAFF)[\d-]{3,})\b/gi, "[identifier removed]")
    .replace(/(?:\+?\d[ .-]?){8,}/g, "[number removed]")
    .replace(/\b(password|passcode|otp|api[ _-]?key|secret|token)\s*(?::|=|is)\s*\S+/gi, "$1 [removed]")
    .slice(0, 1000);
}

function identityFor(req) {
  return req.helpdeskStaff ? { role: "staff", id: String(req.helpdeskStaff._id) } : req.user;
}

async function briefing(req, res) {
  const context = await cachedBriefing(identityFor(req), new Date());
  if (!context.sections.length && context.failures?.length) {
    return res.status(503).json({ status: "backend_failure", message: "Campus records could not be loaded. Try again shortly." });
  }
  return res.json({
    date: context.date, asOf: context.asOf, items: context.briefing, tasks: context.tasks,
    unavailableSources: context.failures, providerConfigured: campusProviderConfigured(),
  });
}

const topicFor = (row) => ["today","tomorrow","week"].includes(row.key) ? "timetable" : row.key;
function factsFor(context, intent, window) {
  const topics = new Set(intent.keys.flatMap((key) => key === "allocations" ? ["allocations","unmapped"] : key === "conflicts" ? ["conflicts","rooms"] : key));
  let sections = intent.plan || intent.keys.includes("reports") ? context.sections : context.sections.filter((row) => topics.has(topicFor(row)));
  if (intent.plan) {
    const order = ["timetable","calendar","assignments","evaluations","tickets","notifications","studyplan","fees","unmapped","quizzes","counseling"];
    sections = [...sections].sort((a, b) => (topics.has(topicFor(b)) - topics.has(topicFor(a))) ||
      order.indexOf(topicFor(a)) - order.indexOf(topicFor(b)));
  }
  return sections.slice(0, intent.plan ? 8 : 6).map(({ key, module, summary, items, count }) => {
    // A requested date narrows deadline lists; an assignment's existence is independent of its due date.
    const filterDate = !window.default && !intent.plan && ["counseling","materials","feedback","attempts"].includes(key);
    const visible = filterDate ? items.filter((item) => item.date && item.date >= window.start && item.date <= window.end) : items;
    const capped = visible.slice(0, intent.plan ? 5 : 18);
    return { key, module, summary: filterDate ? visible.length + " matching listed records " + window.label : summary, items: capped, count: filterDate ? visible.length : count };
  });
}

function noRead(res, status, message) {
  return res.json({ status, mode: "campus", asOf: new Date().toISOString(), text: message, facts: [] });
}

async function chat(req, res) {
  const identity = identityFor(req);
  const { question, history = [] } = req.body || {};
  if (typeof question !== "string" || !question.trim() || question.length > 1200 ||
      !Array.isArray(history) || history.length > 4 || history.some((message) => !message || typeof message.question !== "string" || message.question.length > 1200)) {
    return res.status(400).json({ message: "Enter a question up to 1,200 characters." });
  }
  if (!rateAllowed(identity)) {
    return res.set("Retry-After", "60").status(429).json({ message: "CampusCore AI is busy. Try again in a minute." });
  }

  const now = new Date();
  const intent = classify(question, history, identity.role);
  if (intent.restricted) return noRead(res, "forbidden", "I can only read information this workspace is authorized to show. Account secrets and other users' private records are unavailable.");
  if (intent.mutation) return noRead(res, "unsupported", "CampusCore AI is read-only. Open the appropriate workspace module to make changes.");

  const providerQuestion = redact(question);
  const providerHistory = history.filter((turn) => !classify(turn.question, [], identity.role).restricted).slice(-3).map((turn) => redact(turn.question));
  let availability;
  let interpretation = "local";
  if (!intent.keys.length && !intent.plan && !intent.forbidden && !intent.advice) {
    if (campusProviderConfigured()) {
      try {
        const allowed = roleTopics[identity.role];
        const detected = await classifyCampusQuestion({ question: providerQuestion, history: providerHistory, allowed });
        intent.keys = detected.keys.filter((key) => allowed.includes(key));
        intent.plan = detected.plan;
        intent.advice = detected.advice;
        interpretation = "gemini";
      } catch (error) {
        availability = error.code || "unavailable";
      }
    } else availability = "not-configured";
  }
  if (intent.forbidden && !intent.keys.length && !intent.plan) {
    return noRead(res, "forbidden", "That information is unavailable for this workspace role.");
  }
  if (!intent.keys.length && !intent.plan && !intent.advice) {
    return res.json({
      status: "unsupported", mode: "campus", interpretation, availability, facts: [], asOf: now.toISOString(),
      text: "I could not match that question to a campus information source. Try asking about your schedule, notifications or pending work.",
    });
  }

  const window = campusWindow(question, campusDay(now), intent.priorText);
  const context = intent.keys.length || intent.plan
    ? await campusContext(identity, now, { keys: intent.keys, plan: intent.plan, window, intent })
    : { asOf: now.toISOString(), sections: [], tasks: [] };
  const facts = factsFor(context, intent, window);
  const failures = context.failures || [];
  const hasRecords = facts.some((fact) => fact.count > 0 || fact.items.length > 0) || Boolean(context.tasks?.length);
  const status = failures.length ? facts.length ? "partial_failure" : "backend_failure" : hasRecords ? "ok" : "no_records";
  const reply = {
    facts, asOf: context.asOf, window: window.label, mode: "campus", interpretation, status, availability, unavailableSources: failures,
    text: status === "backend_failure" ? "The requested campus records could not be loaded. Try again shortly."
      : status === "partial_failure" ? "Some campus sources could not be loaded. The available records are shown below."
      : status === "no_records" ? "No matching records for this question in your authorized workspace."
      : intent.forbidden ? "The records below are available in your workspace. Other requested information is outside your role."
      : intent.plan ? "Your priorities are based on current campus dates and records." : "Here is what is confirmed in your workspace.",
  };
  if (intent.plan) reply.tasks = context.tasks;

  if (intent.advice && status !== "backend_failure") {
    try {
      const recommendation = await answerCampusQuestion({
        role: identity.role, question: providerQuestion, history: providerHistory,
        facts: facts.map(({ module, count }) => ({ module, count })),
      });
      reply.recommendation = recommendation;
      reply.mode = "gemini";
      if (!hasRecords && !facts.length) reply.text = "This recommendation is general guidance. Campus records did not inform it.";
    } catch (error) {
      reply.availability = error.code || "unavailable";
      if (!hasRecords && !facts.length) reply.text = "The AI provider is unavailable and there are no matching campus records to show.";
    }
  }
  return res.json(reply);
}

router.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
router.get("/briefing", auth, briefing);
router.post("/chat", auth, chat);
router.get("/staff/briefing", staffAuth, briefing);
router.post("/staff/chat", staffAuth, chat);
router.use((error, _req, res, _next) => {
  console.error("CampusCore AI lookup failed:", error.name, error.code || "");
  res.status(503).json({ status: "backend_failure", message: "CampusCore data is temporarily unavailable. Try again shortly." });
});

module.exports = router;
