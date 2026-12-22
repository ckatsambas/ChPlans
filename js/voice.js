// Voice to-dos: the app asks each field out loud and listens to the answer.
// Questions: the device's built-in voice (free). Answers: the device's speech recognition
// (Safari / Chrome), in English or Greek. Nothing here needs a paid service.

import * as D from './dates.js';

const TAGS = ['ODYCEO', 'UNIVERSITY', 'APPLICATIONS ABROAD', 'THESIS', 'OTHER'];
const Q = {
  start: "Let's add a to-do.",
  title: "What's the title?",
  notes: 'Any explanation? Say skip to leave it empty.',
  tag: 'Which tag? Odyceo, University, Applications abroad, Thesis, or Other.',
  priority: 'Priority: high, medium, or low?',
  work: 'Which day will you work on it? Say skip for none.',
  deadline: 'And the deadline? Say skip for none.',
  needDate: 'I need a work day or a deadline. Which day will you work on it?',
  another: 'Got it. Another to-do?',
  repeat: "Sorry, I didn't catch that. Please say it again.",
  done: 'All set. Check them and tap save.',
  none: 'Okay, nothing added.',
};

const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
export const voiceSupported = () => !!Rec && 'speechSynthesis' in window;

/* ---------------- text helpers ---------------- */
// lower-case and strip Greek accents so "Παρασκευή" == "παρασκευη"
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.,!?;·]/g, ' ').replace(/\s+/g, ' ').trim();
const isSkip = (s) => /^(skip|no|nope|none|nothing|no thanks|τιποτα|οχι|κανενα|καμια|δεν εχει|παραλειψη|σκιπ)\b/.test(norm(s));
const isYes = (s) => /^(yes|yeah|yep|sure|ok|okay|another|one more|ναι|ναι ρε|αλλο ενα|ενα ακομα|ακομα ενα|βεβαια|ντακ|οκ)\b/.test(norm(s));

export function parseTag(s) {
  const t = norm(s);
  if (/odyc|odys|odis|odic|οδυσ|οδισ|οντισ|ο ντι|odyssey|οδυσσεο/.test(t)) return 'ODYCEO';
  if (/univ|uni\b|πανεπιστ|σχολη|μαθημ/.test(t)) return 'UNIVERSITY';
  if (/abroad|applic|erasmus|εξωτερ|αιτησ|εραζμ/.test(t)) return 'APPLICATIONS ABROAD';
  if (/thesis|thesys|διπλωματ|πτυχιακ|θεσισ/.test(t)) return 'THESIS';
  if (/other|αλλο|αλλα|γενικ/.test(t)) return 'OTHER';
  return null;
}

export function parsePriority(s) {
  const t = norm(s);
  if (/high|hi\b|urgent|top|υψηλ|ψηλ|επειγ|μεγαλ|υψιλ/.test(t)) return 3;
  if (/medium|mid|normal|middle|μεσαι|μετρι|κανονικ|μεση/.test(t)) return 2;
  if (/low|χαμηλ|μικρ/.test(t)) return 1;
  return null;
}

const WD = [
  ['monday', 'δευτερα'], ['tuesday', 'τριτη'], ['wednesday', 'τεταρτη'], ['thursday', 'πεμπτη'],
  ['friday', 'παρασκευη'], ['saturday', 'σαββατο'], ['sunday', 'κυριακη'],
];
const MONTHS = [
  ['jan', 'ιαν'], ['feb', 'φεβ'], ['mar', 'μαρ'], ['apr', 'απρ'], ['may', 'μαι'], ['jun', 'ιουν'],
  ['jul', 'ιουλ'], ['aug', 'αυγ'], ['sep', 'σεπ'], ['oct', 'οκτ'], ['nov', 'νοε'], ['dec', 'δεκ'],
];
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ενα: 1, μια: 1, δυο: 2, τρεις: 3, τρια: 3, τεσσερις: 4, πεντε: 5, εξι: 6, επτα: 7, εφτα: 7 };

/** Spoken day → "YYYY-MM-DD", or null. Understands English and Greek. */
export function parseDate(s, base = D.today()) {
  const t = norm(s);
  if (/day after tomorrow|μεθαυριο/.test(t)) return D.iso(D.addDays(base, 2));
  if (/today|tonight|σημερα|αποψε/.test(t)) return D.iso(base);
  if (/tomorrow|αυριο/.test(t)) return D.iso(D.addDays(base, 1));

  const inDays = t.match(/(?:in|σε)\s+(\d+|\p{L}+)\s+(days?|μερ\p{L}*|ημερ\p{L}*)/u);
  if (inDays) {
    const n = Number(inDays[1]) || NUM[inDays[1]];
    if (n) return D.iso(D.addDays(base, n));
  }
  const inWeeks = t.match(/(?:in|σε)\s+(\d+|a|one|μια|ενα|\p{L}+)?\s*(weeks?|εβδομαδ\p{L}*)/u);
  if (inWeeks) {
    const n = Number(inWeeks[1]) || NUM[inWeeks[1]] || 1;
    return D.iso(D.addDays(base, 7 * n));
  }

  // "22 december", "december 22", "22 δεκεμβριου", "22/12"
  const slash = t.match(/\b(\d{1,2})\s*[/.-]\s*(\d{1,2})\b/);
  let day = null, month = null;
  if (slash) { day = +slash[1]; month = +slash[2] - 1; }
  else {
    const mi = MONTHS.findIndex(([en, gr]) => new RegExp(`(?:^|\\s|\\d)(${en}|${gr})`).test(t));
    const dm = t.match(/\b(\d{1,2})(?:st|nd|rd|th|η|ης)?\b/);
    if (mi >= 0 && dm) { month = mi; day = +dm[1]; }
  }
  if (day && month !== null && month >= 0 && month < 12) {
    let d = new Date(base.getFullYear(), month, day);
    if (d < base) d = new Date(base.getFullYear() + 1, month, day);
    return D.iso(d);
  }

  // weekday names: "friday", "next friday", "την αλλη παρασκευη"
  const wi = WD.findIndex(([en, gr]) => t.includes(en) || t.includes(gr));
  if (wi >= 0) {
    // "friday" = the coming one (today counts); "next friday" = the one in next week
    const n = /next|αλλη|αλλο|επομεν/.test(t) ? 7 - D.dow(base) + wi : (wi - D.dow(base) + 7) % 7;
    return D.iso(D.addDays(base, n));
  }
  return null;
}

/* ---------------- speech in / out ---------------- */
let voice = null;
function pickVoice() {
  const all = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'));
  const pref = ['Samantha', 'Ava', 'Allison', 'Google US English', 'Microsoft Aria', 'Microsoft Jenny', 'Karen', 'Daniel'];
  voice = pref.map((n) => all.find((v) => v.name.includes(n))).find(Boolean) || all[0] || null;
}
if ('speechSynthesis' in window) {
  pickVoice();
  speechSynthesis.onvoiceschanged = pickVoice;
}

function speak(text) {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice?.lang || 'en-US';
    u.rate = 1.02;
    let done = false;
    const end = () => { if (!done) { done = true; setTimeout(resolve, 250); } };
    u.onend = end; u.onerror = end;
    setTimeout(end, 1200 + text.length * 90); // safety if onend never fires
    try { speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { end(); }
  });
}

let rec = null;
function listen(lang) {
  return new Promise((resolve) => {
    rec = new Rec();
    rec.lang = lang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.continuous = false;
    let text = '';
    rec.onresult = (e) => { text = Array.from(e.results).map((r) => r[0].transcript).join(' ').trim(); };
    rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') text = '__denied__'; };
    rec.onend = () => { rec = null; resolve(text); };
    try { rec.start(); } catch { resolve(''); }
  });
}

/* ---------------- the conversation ---------------- */
let running = false;
let ui = null; // { setState(state, question, heard), addItem(todo) }

export function stopVoice() {
  running = false;
  try { rec?.abort(); } catch { /* ignore */ }
  speechSynthesis.cancel();
}

/** Ask one question; retry once if nothing usable is heard. parse returns undefined for "not understood". */
async function ask(key, lang, parse) {
  for (let attempt = 0; attempt < 2 && running; attempt++) {
    ui.setState('speaking', Q[attempt ? 'repeat' : key]);
    await speak(attempt ? `${Q.repeat} ${Q[key]}` : Q[key]);
    if (!running) return undefined;
    ui.setState('listening', Q[key]);
    const heard = await listen(lang);
    if (heard === '__denied__') { ui.setState('denied'); running = false; return undefined; }
    if (!running) return undefined;
    ui.setState('heard', Q[key], heard);
    const v = heard ? parse(heard) : undefined;
    if (v !== undefined) return v;
  }
  return undefined;
}

export async function runVoice(lang, hooks) {
  ui = hooks;
  running = true;
  const items = [];
  await speak(Q.start);
  while (running) {
    const title = await ask('title', lang, (s) => (s.length > 1 ? s.charAt(0).toUpperCase() + s.slice(1) : undefined));
    if (!running || title === undefined) break;
    const notes = await ask('notes', lang, (s) => (isSkip(s) ? '' : s));
    if (!running) break;
    const tag = await ask('tag', lang, (s) => parseTag(s) || undefined);
    if (!running) break;
    const priority = await ask('priority', lang, (s) => parsePriority(s) || undefined);
    if (!running) break;
    let work = await ask('work', lang, (s) => (isSkip(s) ? null : parseDate(s) || undefined));
    if (!running) break;
    const deadline = await ask('deadline', lang, (s) => (isSkip(s) ? null : parseDate(s) || undefined));
    if (!running) break;
    let assumed = false;
    if (!work && !deadline) {
      work = await ask('needDate', lang, (s) => parseDate(s) || undefined);
      if (!work) { work = D.iso(D.today()); assumed = true; }
    }
    const todo = {
      title, notes: notes || '', tag: tag || 'OTHER', priority: priority || 2,
      work_date: work || null, deadline: deadline || null, assumed,
    };
    items.push(todo);
    ui.addItem(todo);
    const more = await ask('another', lang, (s) => isYes(s));
    if (!more) break;
  }
  if (running) {
    ui.setState('done');
    await speak(items.length ? Q.done : Q.none);
  }
  running = false;
  return items;
}

export { TAGS };
