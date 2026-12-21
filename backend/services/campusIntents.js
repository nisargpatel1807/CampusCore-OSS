const topics = {
  calendar: /calendar|events?|holidays?|vacation|seminar|workshop|chhutti|chutti|r[ai]ja\b|छुट्टी|अवकाश|कार्यक्रम|कैलेंडर|રજા|કાર્યક્રમ|તહેવાર|કેલેન્ડર/iu,
  notifications: /notif(?:ication)?s?|unread|alerts?|updates?|notific[ae]tion|सूचना|नोटिफि|અપડેટ|નોટિફિ|સૂચના/iu,
  notices: /notices?|announcements?|circular|घोषणा|घोषणाएं|જાહેરાત|પરિપત્ર/iu,
  timetable: /time\s?table|schedule|classes?|lectures?|periods?|class\s?ses|\u0915\u094d\u0932\u093e\u0938|\u0a95\u0acd\u0ab2\u0abe\u0ab8|lec(?:ture)?\b|कक्ष[ााएं]+|लेक्चर|समय.?सारणी|વર્ગ|લેક્ચર|સમયપત્રક/iu,
  assignments: /assignm[ae]nts?|homework|coursework|gharkaam|असाइनमेंट|गृहकार्य|અસાઇનમેન્ટ|ગૃહકાર્ય/iu,
  evaluations: /evaluat|submissions?|grading|review work|check(?:ing)? work|मूल्यांकन|ચકાસ|મૂલ્યાંકન/iu,
  feedback: /feedback|submitted (?:work|assignment)|evaluated work|remarks?|प्रतिक्रिया|પ્રતિસાદ/iu,
  quizzes: /quiz(?:zes)?|quize|test\b|क्विज|પરીક્ષણ|ક્વિઝ/iu,
  attempts: /attempt|quiz score|quiz result|quiz marks|quiz history|પ્રયાસ|प्रयास/iu,
  attendance: /attend(?:ance|ence)?|present|absent|haz[iu]ri|hajri|उपस्थिति|हाजिरी|હાજરી/iu,
  subjects: /subjects?|courses?|my classes|vishay|विषय|कोर्स|વિષય|કોર્સ/iu,
  tracker: /tracker|syllabus|course progress|topics? (?:left|complete)|पाठ्यक्रम|अभ्यासक्रम|અભ્યાસક્રમ|સિલેબસ/iu,
  materials: /material|notes|resources?|uploads?|पठन सामग्री|स्टडी मटेरियल|અભ્યાસ સામગ્રી|નોટ્સ/iu,
  fees: /fees?|installm[ae]nts?|balance|payments?|dues\b|shulk|शुल्क|फीस|ફી|હપ્તા/iu,
  receipts: /receipts?|paid(?: fees)?|payment history|रसीद|રસીદ/iu,
  results: /(?:academic |semester |exam )?results?|grades?|marks?|grade.?point|परिणाम|अंक|પરિણામ|ગુણ/iu,
  counseling: /counsell?ing|appointments?|परामर्श|કાઉન્સેલિંગ|મુલાકાત/iu,
  tickets: /help\s?desk|(?:(?:support|service|assigned|urgent|pending|resolved) )?requests?|tickets?|HD-[a-f0-9]{6,24}|सहायता|સહાય|ટિકિટ/iu,
  rewards: /rewards?|badges?|achievements?|points|पुरस्कार|बैज|પુરસ્કાર|બેજ/iu,
  studyplan: /study ?planner|saved (?:study )?plan|study (?:plan|session|time)|पढ़ाई.?की.?योजना|અભ્યાસ યોજના/iu,
  enrollment: /enroll?m?ent|students?|admissions?|नामांकन|નોંધણી/iu,
  allocations: /allocat|unassign|faculty mapping|missing teacher|शिक्षक आवंटन|ફાળવણી/iu,
  faculty: /faculty|teachers?|professors?|शिक्षक|અધ્યાપક|શિક્ષક/iu,
  academic: /departm[ae]nts?|degrees?|program(?:me)?s?|semest[ae]rs?|divisions?|विभाग|सेमेस्टर|વિભાગ|સેમેસ્ટર|ડિવિઝન/iu,
  conflicts: /(?:timetable |room |schedule )?conflicts?|overlap|(?:class)?rooms?|clashes|टकराव|રૂમ|અથડામણ/iu,
  reports: /reports?|analytics|statistics|insights?|overview|रिपोर्ट|અહેવાલ|આંકડા/iu,
};
const roleTopics = {
  admin: ["calendar","notifications","notices","timetable","enrollment","academic","faculty","allocations","subjects","conflicts","attendance","fees","reports","tracker","tickets","results"],
  teacher: ["calendar","notifications","notices","timetable","assignments","evaluations","feedback","quizzes","attempts","attendance","subjects","academic","tracker","materials","results","counseling","reports"],
  student: ["calendar","notifications","notices","timetable","assignments","feedback","quizzes","attempts","attendance","subjects","academic","tracker","materials","fees","receipts","results","counseling","tickets","rewards","studyplan","reports"],
  staff: ["notifications","tickets","reports"],
};
const planPattern = /\b(?:plan|brief(?:ing)?|checklist|to[- ]?do|deadlines?|next steps?|weekly overview|week ahead|pending (?:tasks?|work)|priorit\w*|important|what should i (?:do|focus))\b|क्या.?कर|ज़रूरी|जरूरी|महत्वपूर्ण|योजना|जरुरी|મહત્વપૂર્ણ|યોજના|શું કર/iu;
const followPattern = /^(?:and\b|what about\b|how many\b|which ones?\b|any more\b|only\b|aur\b|toh\b|ketl|kitn|और|अगले|અને|કેટલ)/iu;
const credentialPattern = /\b(?:password|passcode|otp|api[ _-]?key|secret|(?:auth |session )?token|credentials)\b|પાસવર્ડ|પાસકોડ|ओटीपी|पासवर्ड|गुप्त/iu;
const mutationPattern = /^(?:please\s+|can you\s+|could you\s+)?(?:delete|remove|publish|mark .* read|enroll|assign|send|resolve|close|submit|pay|update|change|reset)\b/iu;
const otherPersonPattern = /\b(?:another|someone else(?:'s)?|other (?:student|user|teacher))\b.*\b(?:my|private|fees|marks|results|notifications|payment|attendance|profile|records)\b/iu;

function localTopics(question) {
  const result = Object.entries(topics).filter(([, pattern]) => pattern.test(question)).map(([key]) => key);
  if (result.includes("calendar") && !/\b(?:timetable|classes|lectures)\b/i.test(question)) {
    return result.filter((key) => key !== "timetable");
  }
  if (result.includes("timetable") && !/\bsubjects?\b/i.test(question)) return result.filter((key) => key !== "subjects");
  if (result.includes("allocations") && /not allocated|unallocated|unassigned|need.*allocat|missing/i.test(question)) return result.filter((key) => key !== "subjects");
  if (result.includes("attempts") && result.includes("quizzes") && !/(?:semester|academic|exam) results/i.test(question)) return result.filter((key) => key !== "results");
  if (result.includes("assignments") && result.includes("evaluations") && result.includes("feedback")) return result.filter((key) => key !== "evaluations");
  return result;
}

function classify(question, history, role) {
  const permissions = roleTopics[role] || [];
  const text = question.normalize("NFKC").trim();
  const found = localTopics(text);
  const advice = /\b(?:generate|suggest|recommend|explain|improve|prepare|draft|why|summari[sz]e|kaise|chahiye)\b|कैसे|सुझाव|સૂચન|સમજાવો/iu.test(text);
  const plan = planPattern.test(text) && (!found.length || /today|week|brief|checklist|pending tasks|aaj|आज|આજ/i.test(text));
  const continuation = history.length > 0 && (followPattern.test(text) || (!found.length && /^(?:today|tomorrow|yesterday|this week|next week|aaj|kal)[?.!]*$/iu.test(text)));
  let selected = found;
  let priorText = "";
  if (continuation) {
    const prior = [...history].reverse().find((turn) => localTopics(turn.question).length);
    priorText = prior?.question || "";
    const priorTopics = localTopics(priorText);
    if (!selected.length) selected = priorTopics;
    else if (selected.length === 1 && selected[0] === "reports") selected = priorTopics.length ? priorTopics : selected;
  }
  const ticketReference = text.match(/\bHD-([a-f\d]{6}|[a-f\d]{24})\b/i)?.[1] ||
    (continuation ? priorText.match(/\bHD-([a-f\d]{6}|[a-f\d]{24})\b/i)?.[1] : undefined);
  if (ticketReference && !selected.includes("tickets")) selected = [...selected, "tickets"];
  return {
    keys: selected.filter((key) => permissions.includes(key)), forbidden: selected.some((key) => !permissions.includes(key)),
    restricted: credentialPattern.test(text) || otherPersonPattern.test(text),
    mutation: mutationPattern.test(text), advice, plan, priorText, ticketReference,
    nextAssignment: /\bnext\b|\bagli\b|\bagla\b|\bupcoming\b|\u0905\u0917\u0932\u0940|\u0a86\u0a97\u0ab2\u0ac0/iu.test(text),
    nextClass: /\bnext (?:class|lecture|period)\b|\bagli (?:class|lecture)\b/iu.test(text),
    overdue: /\boverdue\b|\blate work\b|\bdue already\b/iu.test(text),
    unread: /\bunread\b|unseen|\bnaya\b|\bnew\b|\u0905\u092a\u0920\u093f\u0924|\u0aa8\u0ab5/iu.test(text),
    holidays: !/\bevents?\b/.test(text.toLowerCase()) && (/holiday|vacation|chhutti|chutti|छुट्टी|अवकाश|રજા|તહેવાર/i.test(text) ||
      (continuation && /holiday|vacation|chhutti|chutti|छुट्टी|अवकाश|રજા|તહેવાર/i.test(priorText))),
  };
}

function shiftDate(day, days) {
  const result = new Date(day + "T12:00:00Z");
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

function campusWindow(question, today, prior = "") {
  const text = question.normalize("NFKC");
  const input = /today|tomorrow|yesterday|week|month|upcoming|deadline|overdue|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\baaj\b|\bkal\b|आज|कल|इस हफ्ते|આજ|કાલ|અઠવાડિય|20\d{2}-/iu.test(text) ? text : prior || text;
  const mention = input.match(/\b20\d{2}-\d{2}-\d{2}\b/g)?.slice(0, 2).filter((value) => {
    const d = new Date(value + "T12:00:00Z");
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === value;
  });
  const monday = shiftDate(today, -((new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7));
  if (mention?.length) {
    const [start, end = start] = mention.sort();
    return { start, end: end > shiftDate(start, 30) ? shiftDate(start, 30) : end, label: "selected dates" };
  }
  const namedDay = input.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i)?.[1]?.toLowerCase();
  if (namedDay) {
    const index = ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"].indexOf(namedDay);
    let offset = ((index + 1 - new Date(today + "T12:00:00Z").getUTCDay()) + 7) % 7;
    if (/\bnext\b/i.test(input) && offset === 0) offset = 7;
    const day = shiftDate(today, offset);
    return { start: day, end: day, label: namedDay };
  }
  if (/next week|agle haft|अगले हफ़्ते|अगले हफ्ते|આવતા અઠવાડિય/i.test(input)) return { start: shiftDate(monday, 7), end: shiftDate(monday, 13), label: "next week" };
  if (/this week|weekly|\bweek\b|is haft|इस हफ्ते|इस सप्ताह|અઠવાડિય/i.test(input)) return { start: monday, end: shiftDate(monday, 6), label: "this week" };
  if (/yesterday|beete kal|बीते कल|ગઈકાલ/i.test(input)) return { start: shiftDate(today, -1), end: shiftDate(today, -1), label: "yesterday" };
  if (/tomorrow|\bkal\b|कल|કાલ/i.test(input)) return { start: shiftDate(today, 1), end: shiftDate(today, 1), label: "tomorrow" };
  if (/today|\baaj\b|आज|આજ/i.test(input)) return { start: today, end: today, label: "today" };
  return { start: today, end: shiftDate(today, 6), label: "the next seven days", default: true };
}

module.exports = { CAMPUS_TOPICS: Object.keys(topics), roleTopics, classify, campusWindow, shiftDate };
