import * as D from './dates.js';
import * as S from './store.js';
import * as V from './voice.js';
import { VAPID_PUBLIC_KEY } from './config.js';

/* ============================================================
   UI state (not synced)
   ============================================================ */
const ui = {
  view: localStorage.getItem('chplans:view') || 'calendar', // calendar | todos | program
  calMode: localStorage.getItem('chplans:calMode') || 'week', // week | month
  anchor: D.today(),
  slide: '', // animation direction for the calendar body
  todoFilter: 'open',
  todoSort: localStorage.getItem('chplans:sort') || 'day', // day | priority | tag
  programLocked: null, // decided on first render of the program view
  authMode: 'signin',
  authError: '',
  authInfo: '',
};

const COLORS = ['blue', 'cyan', 'green', 'amber', 'pink', 'violet'];
const PRIORITY = { 1: 'Low', 2: 'Medium', 3: 'High' };
const TAGS = ['ODYCEO', 'UNIVERSITY', 'APPLICATIONS ABROAD', 'THESIS', 'OTHER'];
const tagOf = (t) => (TAGS.includes(t.tag) ? t.tag : 'OTHER');
const lastDate = (t) => [t.work_date, t.deadline].filter(Boolean).sort().pop();
const KEEP_FROM = () => D.iso(D.addDays(D.today(), -14));

const $app = document.getElementById('app');
const $layer = document.getElementById('sheet-layer');
const $toast = document.getElementById('toast');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/* ============================================================
   Icons (inline, stroke-based)
   ============================================================ */
const I = {
  cal: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.5" cy="6.5" r="1.2"/><circle cx="4.5" cy="12" r="1.2"/><circle cx="4.5" cy="17.5" r="1.2"/></svg>',
  week: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4" width="17" height="16" rx="3"/><path d="M8 8.5h8M8 12h8M8 15.5h5"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M14.5 6l-6 6 6 6"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M9.5 6l6 6-6 6"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>',
  unlock: '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 7.6-1.8"/></svg>',
  cog: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  check: '<svg viewBox="0 0 24 24" class="check-svg"><circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.6 2.6L16 9.6"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>',
  dot: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/></svg>',
};

/* ============================================================
   Shell
   ============================================================ */
function render() {
  if (!S.state.mode) {
    $app.className = 'app app--welcome';
    $app.innerHTML = welcomeView();
    return;
  }
  $app.className = `app view-${ui.view}`;
  const main = ui.view === 'calendar' ? calendarView() : ui.view === 'todos' ? todosView() : programView();
  $app.innerHTML = `
    ${railView()}
    <main class="main" id="main">${main}</main>
    ${ui.view === 'calendar' ? `<aside class="side">${upNextView()}</aside>` : ''}
    ${tabbarView()}
    <button class="settings-btn sync--${syncLabel().cls}" data-act="settings" aria-label="Settings">${I.cog}<span class="sync-dot"></span></button>
    ${ui.view !== 'program' ? `<button class="fab fab--mic" data-act="voice" aria-label="Add to-dos by voice">${I.mic}</button><button class="fab" data-act="new-todo" aria-label="Add to-do">${I.plus}</button>` : ''}
  `;
  ui.slide = '';
}

function syncLabel() {
  const st = S.state;
  if (st.mode === 'local') return { cls: 'local', text: 'On this device only' };
  if (st.syncStatus === 'syncing') return { cls: 'busy', text: 'Syncing…' };
  if (st.syncStatus === 'offline') return { cls: 'off', text: 'Offline, changes saved here' };
  if (st.syncStatus === 'error') return { cls: 'err', text: 'Sync failed, tap to retry' };
  return { cls: 'ok', text: 'Synced' };
}

function railView() {
  const s = syncLabel();
  const nav = [
    ['calendar', 'Calendar', I.cal],
    ['todos', 'To-dos', I.list],
    ['program', 'Weekly program', I.week],
  ];
  return `
    <aside class="rail">
      <div class="brand">${logo()}<span>ChPlans</span></div>
      <nav class="rail-nav">
        ${nav.map(([v, label, icon]) => `
          <button class="rail-link ${ui.view === v ? 'is-on' : ''}" data-view="${v}">${icon}<span>${label}</span></button>`).join('')}
      </nav>
      <button class="sync sync--${s.cls}" data-act="settings"><span class="sync-dot"></span><span>${s.text}</span>${I.cog}</button>
    </aside>`;
}

function tabbarView() {
  const tabs = [
    ['calendar', 'Calendar', I.cal],
    ['todos', 'To-dos', I.list],
    ['program', 'Program', I.week],
  ];
  return `
    <nav class="tabbar">
      ${tabs.map(([v, label, icon]) => `
        <button class="tab ${ui.view === v ? 'is-on' : ''}" data-view="${v}">${icon}<span>${label}</span></button>`).join('')}
    </nav>`;
}

function logo() {
  return '<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="2" width="28" height="28" rx="9" fill="#242832"/><rect x="8" y="9" width="16" height="3" rx="1.5" fill="#8098ee"/><rect x="8" y="14.5" width="11" height="3" rx="1.5" fill="#8098ee" opacity=".6"/><circle cx="22.5" cy="21.5" r="3" fill="#ef7a6c"/></svg>';
}

/* ============================================================
   Welcome / sign in
   ============================================================ */
function welcomeView() {
  const up = ui.authMode === 'signup';
  return `
    <section class="welcome">
      <div class="welcome-mark">${logo()}</div>
      <h1 class="welcome-title">ChPlans</h1>
      <p class="welcome-sub">Your fixed week and everything you need to get done, on your PC and your phone.</p>
      <form class="auth" data-form="auth" novalidate>
        <label class="field"><span>Email</span>
          <input name="email" type="email" autocomplete="email" required inputmode="email"></label>
        <label class="field"><span>Password</span>
          <input name="password" type="password" autocomplete="${up ? 'new-password' : 'current-password'}" minlength="6" required></label>
        ${ui.authError ? `<p class="form-error">${esc(ui.authError)}</p>` : ''}
        ${ui.authInfo ? `<p class="form-info">${esc(ui.authInfo)}</p>` : ''}
        <button class="btn btn--primary btn--block" type="submit">${up ? 'Create account' : 'Sign in'}</button>
        <button class="btn btn--ghost btn--block" type="button" data-act="auth-toggle">
          ${up ? 'I already have an account' : 'Create an account'}</button>
      </form>
      <button class="link" data-act="use-local">Use on this device without syncing</button>
    </section>`;
}

/* ============================================================
   Calendar
   ============================================================ */
function calendarView() {
  const week = ui.calMode === 'week';
  const start = D.weekStart(ui.anchor);
  const title = week ? D.fmtWeekRange(start) : D.fmtMonth(ui.anchor);
  const isCurrent = week ? D.sameDay(start, D.weekStart(D.today()))
    : ui.anchor.getMonth() === D.today().getMonth() && ui.anchor.getFullYear() === D.today().getFullYear();
  return `
    <header class="head">
      <div class="head-title">
        <h1>${title}</h1>
        <p class="head-sub">${week ? weekSub(start) : monthSub()}</p>
      </div>
      <div class="head-controls">
        <div class="seg" role="tablist" data-on="${ui.calMode}">
          <span class="seg-thumb"></span>
          <button role="tab" aria-selected="${week}" data-cal="week">Week</button>
          <button role="tab" aria-selected="${!week}" data-cal="month">Month</button>
        </div>
        <div class="stepper">
          <button class="icon-btn" data-step="-1" aria-label="Previous ${ui.calMode}">${I.prev}</button>
          <button class="btn btn--chip ${isCurrent ? 'is-hidden' : ''}" data-act="go-today">Today</button>
          <button class="icon-btn" data-step="1" aria-label="Next ${ui.calMode}">${I.next}</button>
        </div>
      </div>
    </header>
    <div class="cal-body ${ui.slide}">${week ? weekView(start) : monthView()}</div>`;
}

function weekSub(start) {
  let tasks = 0, dues = 0;
  for (let i = 0; i < 7; i++) {
    const day = D.iso(D.addDays(start, i));
    tasks += S.tasksOn(day).length;
    dues += S.deadlinesOn(day).length;
  }
  if (!tasks && !dues) return 'Nothing planned beyond your fixed program';
  return `${plural(tasks, 'task', 'tasks')} and ${plural(dues, 'deadline', 'deadlines')} this week`;
}

function monthSub() {
  const y = ui.anchor.getFullYear(), m = ui.anchor.getMonth();
  const prefix = `${y}-${String(m + 1).padStart(2, '0')}`;
  const dues = S.todos().filter((t) => !t.done && t.deadline?.startsWith(prefix)).length;
  return dues ? `${plural(dues, 'deadline', 'deadlines')} this month` : 'No deadlines this month';
}

function weekView(start) {
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const todayIso = D.iso(D.today());
  let html = '<ol class="week">';
  for (let i = 0; i < 7; i++) {
    const date = D.addDays(start, i);
    const day = D.iso(date);
    const isToday = day === todayIso;
    const isPast = day < todayIso;
    const blocks = S.blocksForDay(i);
    const hist = { includeDone: day < todayIso }; // past days also show finished ones (history)
    const tasks = S.tasksOn(day, hist).length;
    const dues = S.deadlinesOn(day, hist).length;
    html += `
      <li class="day ${isToday ? 'is-today' : ''} ${isPast ? 'is-past' : ''}" style="--i:${i}">
        <button class="day-date" data-day="${day}" aria-label="Open ${D.fmtLong(date)}">
          <span class="day-num">${date.getDate()}</span>
          <span class="day-wd">${isToday ? 'Today' : D.DAY_SHORT[i]}</span>
        </button>
        <div class="day-body">
          ${blocks.length ? `<ul class="blocks">${blocks.map((b) => blockRow(b, isToday, nowMin)).join('')}</ul>`
            : '<p class="day-free">No fixed plans</p>'}
          ${isToday ? todayItems(day) : countsRow(day, tasks, dues)}
        </div>
      </li>`;
  }
  return html + '</ol>';
}

function blockRow(b, isToday, nowMin) {
  const s = D.minutes(b.start_time), e = D.minutes(b.end_time);
  let state = '', p = 0;
  if (isToday) {
    if (nowMin >= e) state = 'is-done';
    else if (nowMin >= s) { state = 'is-now'; p = (nowMin - s) / (e - s); }
  }
  return `
    <li class="blk ${state}" style="--c:var(--c-${b.color});--p:${p.toFixed(3)}">
      <span class="blk-time">${b.start_time}<span class="blk-end">–${b.end_time}</span></span>
      <span class="blk-title">${esc(b.title)}</span>
      ${b.tag ? `<span class="blk-tag">${esc(b.tag)}</span>` : ''}
      ${state === 'is-now' ? '<span class="blk-now" aria-label="Happening now"></span>' : ''}
    </li>`;
}

function countsRow(day, tasks, dues) {
  if (!tasks && !dues) return '';
  return `
    <div class="counts">
      ${tasks ? `<button class="count count--task" data-day="${day}" data-tab="tasks">${I.dot}${plural(tasks, 'task', 'tasks')}</button>` : ''}
      ${dues ? `<button class="count count--due" data-day="${day}" data-tab="deadlines">${I.flag}${plural(dues, 'deadline', 'deadlines')}</button>` : ''}
    </div>`;
}

function todayItems(day) {
  const seen = new Set();
  const items = [...S.tasksOn(day, { includeDone: true }), ...S.deadlinesOn(day, { includeDone: true })]
    .filter((t) => !seen.has(t.id) && seen.add(t.id))
    .sort((a, b) => a.done - b.done || b.priority - a.priority);
  if (!items.length) return '';
  return `<ul class="todo-list todo-list--compact today-list">${items.map((t) => todoRow(t, true)).join('')}</ul>`;
}

function monthView() {
  const first = new Date(ui.anchor.getFullYear(), ui.anchor.getMonth(), 1);
  const gridStart = D.weekStart(first);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  const weeks = Math.ceil((D.diffDays(gridStart, last) + 1) / 7);
  const todayIso = D.iso(D.today());
  let html = `<div class="month"><div class="month-head">${D.DAY_SHORT.map((d) => `<span>${d}</span>`).join('')}</div><div class="month-grid" style="--weeks:${weeks}">`;
  for (let i = 0; i < weeks * 7; i++) {
    const date = D.addDays(gridStart, i);
    const day = D.iso(date);
    const out = date.getMonth() !== first.getMonth();
    const blocks = S.blocksForDay(D.dow(date));
    const hist = { includeDone: day < todayIso }; // past days also show finished ones (history)
    const tasks = S.tasksOn(day, hist).length;
    const dues = S.deadlinesOn(day, hist).length;
    html += `
      <button class="mcell ${out ? 'is-out' : ''} ${day === todayIso ? 'is-today' : ''} ${day < todayIso ? 'is-past' : ''}" data-day="${day}" aria-label="${D.fmtLong(date)}: ${plural(tasks, 'task', 'tasks')}, ${plural(dues, 'deadline', 'deadlines')}">
        <span class="mcell-num">${date.getDate()}</span>
        <span class="mcell-blocks">${blocks.slice(0, 6).map((b) => `<i style="--c:var(--c-${b.color})"></i>`).join('')}</span>
        <span class="mcell-counts">
          ${tasks ? `<span class="mc mc--task"><b>${tasks}</b><em>${tasks === 1 ? ' task' : ' tasks'}</em></span>` : ''}
          ${dues ? `<span class="mc mc--due"><b>${dues}</b><em>${dues === 1 ? ' deadline' : ' deadlines'}</em></span>` : ''}
        </span>
      </button>`;
  }
  return html + '</div></div>';
}

/* side panel on wide screens */
function upNextView() {
  const t = D.iso(D.today());
  const horizon = D.iso(D.addDays(D.today(), 7));
  const items = S.todos()
    .filter((x) => !x.done && (primaryDate(x) <= horizon || (x.deadline && x.deadline < t)))
    .sort(byPrimary);
  return `
    <header class="side-head"><h2>Coming up</h2><span><button class="icon-btn" data-act="voice" aria-label="Add to-dos by voice">${I.mic}</button><button class="icon-btn" data-act="new-todo" aria-label="Add to-do">${I.plus}</button></span></header>
    ${items.length ? `<ul class="todo-list todo-list--compact">${items.map((x) => todoRow(x, true)).join('')}</ul>`
      : '<p class="empty-small">Nothing due in the next 7 days.</p>'}
    <button class="link" data-view="todos">All to-dos</button>`;
}

/* ============================================================
   To-dos
   ============================================================ */
function primaryDate(t) {
  return t.work_date || t.deadline;
}
function byPrimary(a, b) {
  return primaryDate(a).localeCompare(primaryDate(b)) || b.priority - a.priority;
}

function todosView() {
  const all = S.todos();
  const open = all.filter((t) => !t.done);
  // finished to-dos from past days live only in the calendar
  const done = all.filter((t) => t.done && lastDate(t) >= D.iso(D.today()));
  const showDone = ui.todoFilter === 'done';
  let body;
  if (showDone) {
    const list = done.sort((a, b) => (b.done_at || '').localeCompare(a.done_at || ''));
    body = list.length ? `<ul class="todo-list">${list.map((t) => todoRow(t)).join('')}</ul>`
      : '<div class="empty"><p>To-dos you finish show up here until their day passes. After that, find them in the calendar for 14 days.</p></div>';
  } else if (!open.length) {
    body = `<div class="empty">
      <p class="empty-title">Nothing to do yet</p>
      <p>Add what you need to get done this week. Give each one a day to work on it, a deadline, or both.</p>
      <button class="btn btn--primary" data-act="new-todo">${I.plus}Add a to-do</button></div>`;
  } else if (ui.todoSort !== 'day') {
    const groups = ui.todoSort === 'priority'
      ? [3, 2, 1].map((p) => [`${PRIORITY[p]} priority`, (x) => x.priority === p])
      : TAGS.map((tag) => [tag, (x) => tagOf(x) === tag]);
    body = groups.map(([label, test]) => {
      const items = open.filter(test).sort(byPrimary);
      if (!items.length) return '';
      return `<section class="group"><h2>${label}<span>${items.length}</span></h2>
        <ul class="todo-list">${items.map((x) => todoRow(x)).join('')}</ul></section>`;
    }).join('');
  } else {
    const t = D.today();
    const tIso = D.iso(t);
    const tomorrow = D.iso(D.addDays(t, 1));
    const week = D.iso(D.addDays(t, 7));
    const groups = [
      ['Overdue', (x) => x.deadline && x.deadline < tIso],
      ['Today', (x) => primaryDate(x) <= tIso],
      ['Tomorrow', (x) => primaryDate(x) === tomorrow],
      ['Next 7 days', (x) => primaryDate(x) <= week],
      ['Later', () => true],
    ];
    const used = new Set();
    body = groups.map(([label, test]) => {
      const items = open.filter((x) => !used.has(x.id) && test(x)).sort(byPrimary);
      items.forEach((x) => used.add(x.id));
      if (!items.length) return '';
      return `<section class="group ${label === 'Overdue' ? 'group--due' : ''}"><h2>${label}<span>${items.length}</span></h2>
        <ul class="todo-list">${items.map((x) => todoRow(x)).join('')}</ul></section>`;
    }).join('');
  }
  return `
    <header class="head">
      <div class="head-title"><h1>To-dos</h1>
        <p class="head-sub">${open.length ? `${open.length} open` : 'All clear'}${done.length ? `, ${done.length} done` : ''}</p></div>
      <div class="head-controls">
        <div class="seg" data-on="${ui.todoFilter}">
          <span class="seg-thumb"></span>
          <button data-filter="open" aria-selected="${!showDone}">Open</button>
          <button data-filter="done" aria-selected="${showDone}">Done</button>
        </div>
        <button class="btn btn--ghost head-add" data-act="voice">${I.mic}Speak</button>
        <button class="btn btn--primary head-add" data-act="new-todo">${I.plus}Add to-do</button>
      </div>
    </header>
    ${showDone ? '' : `<div class="sortbar"><span>Sort by</span>
      <div class="seg" data-on="${ui.todoSort}">
        <span class="seg-thumb"></span>
        ${['day', 'priority', 'tag'].map((k) => `<button data-sort="${k}" aria-selected="${ui.todoSort === k}">${k === 'day' ? 'Day' : k === 'priority' ? 'Priority' : 'Tag'}</button>`).join('')}
      </div></div>`}
    <div class="todos-body">${body}</div>`;
}

function dueClass(deadline) {
  const n = D.diffDays(D.today(), D.parse(deadline));
  if (n < 0) return 'is-over';
  if (n <= 1) return 'is-soon';
  return '';
}

function dueText(day) {
  const r = D.relative(day);
  return 'Due ' + (/^(Today|Tomorrow|Yesterday)$/.test(r) ? r.toLowerCase() : r);
}

function todoRow(t, compact = false, repeat = false) {
  const meta = [`<span class="chip chip--tag">${tagOf(t)}</span>`];
  if (t.work_date) meta.push(`<span class="chip chip--work">${I.dot}${D.relative(t.work_date)}</span>`);
  if (t.deadline) meta.push(`<span class="chip chip--due ${t.done ? '' : dueClass(t.deadline)}">${I.flag}${dueText(t.deadline)}</span>`);
  return `
    <li class="todo p${t.priority} ${t.done ? 'is-done' : ''}" data-id="${t.id}">
      <button class="check" data-toggle="${t.id}" aria-pressed="${t.done}" aria-label="${t.done ? 'Mark as not done' : 'Mark as done'}">${I.check}</button>
      <button class="todo-main" data-edit="${t.id}">
        <span class="todo-title">${esc(t.title)}</span>
        ${!compact && t.notes ? `<span class="todo-notes">${esc(t.notes)}</span>` : ''}
        <span class="todo-meta">${meta.join('')}${!compact && t.priority === 3 ? '<span class="chip chip--hi">High priority</span>' : ''}</span>
      </button>
      ${repeat ? `<button class="repeat" data-repeat="${t.id}">Set again</button>` : ''}
    </li>`;
}

/* ============================================================
   Weekly program
   ============================================================ */
function programView() {
  const all = S.blocks();
  if (ui.programLocked === null) ui.programLocked = all.length > 0;
  const locked = ui.programLocked;
  const hours = all.reduce((sum, b) => sum + (D.minutes(b.end_time) - D.minutes(b.start_time)) * b.days.length, 0) / 60;
  const days = D.DAY_LONG.map((name, i) => {
    const list = S.blocksForDay(i);
    return `
      <section class="pday">
        <h2>${name}</h2>
        ${list.length ? `<ul class="pblocks">${list.map((b) => `
          <li><button class="pblk" style="--c:var(--c-${b.color})" ${locked ? 'disabled' : `data-edit-block="${b.id}"`}>
            <span class="pblk-time">${b.start_time}–${b.end_time}</span>
            <span class="pblk-title">${esc(b.title)}</span>
            ${b.tag ? `<span class="pblk-tag">${esc(b.tag)}</span>` : ''}
          </button></li>`).join('')}</ul>` : '<p class="pday-free">Free</p>'}
      </section>`;
  }).join('');

  return `
    <header class="head">
      <div class="head-title"><h1>Weekly program</h1>
        <p class="head-sub">${all.length ? `${plural(all.length, 'block', 'blocks')}, ${Math.round(hours * 10) / 10} hours a week` : 'Your fixed weekly schedule'}</p></div>
      <div class="head-controls">
        ${!locked ? `<button class="btn btn--primary" data-act="new-block">${I.plus}Add block</button>` : ''}
        ${lockButton(locked)}
      </div>
    </header>
    <p class="lock-hint ${locked ? '' : 'is-open'}">${locked
      ? 'Locked. Press and hold the lock to edit.'
      : all.length ? 'Unlocked. Tap a block to edit it, and tap the lock when you’re done.' : 'Add the things you do every week: classes, work, training. Lock it when you’re done.'}</p>
    ${all.length ? `<div class="program ${locked ? 'is-locked' : 'is-open'}">${days}</div>`
      : `<div class="empty"><p class="empty-title">No fixed program yet</p><p>Blocks you add here repeat every week and show up in your calendar.</p>
         ${locked ? '' : `<button class="btn btn--primary" data-act="new-block">${I.plus}Add your first block</button>`}</div>`}`;
}

function lockButton(locked) {
  return `
    <button class="lock ${locked ? 'is-locked' : 'is-open'}" data-lock aria-label="${locked ? 'Press and hold to unlock' : 'Lock weekly program'}">
      <svg class="lock-ring" viewBox="0 0 48 48"><circle cx="24" cy="24" r="21"/></svg>
      <span class="lock-icon">${locked ? I.lock : I.unlock}</span>
    </button>`;
}

/* ============================================================
   Sheets (bottom sheet on phone, dialog on desktop)
   ============================================================ */
let lastFocus = null;
function openSheet(html, { onMount, wide = false } = {}) {
  lastFocus = document.activeElement;
  $layer.innerHTML = `
    <div class="sheet-backdrop" data-close></div>
    <div class="sheet ${wide ? 'sheet--wide' : ''}" role="dialog" aria-modal="true">
      <div class="sheet-grip" aria-hidden="true"></div>
      ${html}
    </div>`;
  $layer.hidden = false;
  requestAnimationFrame(() => $layer.classList.add('is-open'));
  document.body.classList.add('has-sheet');
  onMount?.($layer.querySelector('.sheet'));
  const f = $layer.querySelector('[autofocus]');
  if (f && matchMedia('(hover: hover)').matches) f.focus();
}

function closeSheet() {
  if ($layer.hidden) return;
  if ($layer.querySelector('[data-voice]')) V.stopVoice();
  $layer.classList.remove('is-open');
  document.body.classList.remove('has-sheet');
  setTimeout(() => { $layer.hidden = true; $layer.innerHTML = ''; }, 260);
  lastFocus?.focus?.();
}

function sheetHead(title, sub = '') {
  return `
    <header class="sheet-head">
      <div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>
      <button class="icon-btn" data-close aria-label="Close">${I.close}</button>
    </header>`;
}

/* ----- day sheet ----- */
let dayCtx = null;
function openDay(day, tab = 'tasks') {
  dayCtx = { day, tab };
  openSheet(daySheet(), { onMount: (s) => { s.dataset.day = day; } });
}

function daySheet() {
  const { day, tab } = dayCtx;
  const date = D.parse(day);
  const blocks = S.blocksForDay(D.dow(date));
  const tasks = S.tasksOn(day, { includeDone: true });
  const dues = S.deadlinesOn(day, { includeDone: true });
  const list = (tab === 'tasks' ? tasks : dues).sort((a, b) => a.done - b.done || b.priority - a.priority);
  const past = day < D.iso(D.today());
  const openTasks = tasks.filter((t) => !t.done).length;
  const openDues = dues.filter((t) => !t.done).length;
  const rel = D.relative(day);
  return `
    ${sheetHead(D.fmtLong(date), /day|ago|in /i.test(rel) || ['Today', 'Tomorrow', 'Yesterday'].includes(rel) ? rel : '')}
    <div class="sheet-body">
      ${blocks.length ? `<ul class="mini-blocks">${blocks.map((b) => `
        <li style="--c:var(--c-${b.color})"><span>${b.start_time}–${b.end_time}</span>${esc(b.title)}</li>`).join('')}</ul>` : ''}
      <div class="seg seg--full" data-on="${tab}">
        <span class="seg-thumb"></span>
        <button data-daytab="tasks" aria-selected="${tab === 'tasks'}">Tasks${openTasks ? ` <b>${openTasks}</b>` : ''}</button>
        <button data-daytab="deadlines" aria-selected="${tab === 'deadlines'}">Deadlines${openDues ? ` <b class="b-due">${openDues}</b>` : ''}</button>
      </div>
      ${list.length ? `<ul class="todo-list">${list.map((t) => todoRow(t, false, past)).join('')}</ul>`
        : `<p class="empty-small">${day < KEEP_FROM() ? 'History is kept for 14 days.' : tab === 'tasks' ? 'No tasks planned for this day.' : 'Nothing due this day.'}</p>`}
      ${past ? '' : `<button class="btn btn--ghost btn--block" data-act="new-todo-day">${I.plus}${tab === 'tasks' ? 'Plan a task for this day' : 'Add a deadline on this day'}</button>`}
    </div>`;
}

function refreshDaySheet() {
  if (!dayCtx || $layer.hidden) return;
  const sheet = $layer.querySelector('.sheet');
  if (!sheet?.dataset.day) return;
  sheet.innerHTML = '<div class="sheet-grip" aria-hidden="true"></div>' + daySheet();
}

/* ----- to-do form ----- */
function openTodoForm(id = null, preset = {}) {
  const t = id ? S.todos().find((x) => x.id === id) : null;
  const v = t || { title: '', notes: '', tag: 'OTHER', priority: 2, work_date: '', deadline: '', ...preset };
  const back = dayCtx && !$layer.hidden ? dayCtx : null;
  openSheet(`
    ${sheetHead(t ? 'Edit to-do' : preset.title ? 'Set again' : 'New to-do', preset.title && !t ? 'Pick new dates' : '')}
    <form class="sheet-body form" data-form="todo" novalidate>
      <input type="hidden" name="id" value="${t ? t.id : ''}">
      <label class="field"><span>Title</span>
        <input name="title" value="${esc(v.title)}" maxlength="120" required autofocus placeholder="What needs doing?"></label>
      <label class="field"><span>Explanation</span>
        <textarea name="notes" rows="3" maxlength="2000" placeholder="Details, links, steps (optional)">${esc(v.notes)}</textarea></label>
      <label class="field"><span>Tag</span>
        <select name="tag">${TAGS.map((x) => `<option ${tagOf(v) === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <fieldset class="field"><legend>Priority</legend>
        <div class="seg seg--full seg--prio" data-on="p${v.priority}">
          <span class="seg-thumb"></span>
          ${[1, 2, 3].map((p) => `<label><input type="radio" name="priority" value="${p}" ${v.priority === p ? 'checked' : ''}><span>${PRIORITY[p]}</span></label>`).join('')}
        </div>
      </fieldset>
      <div class="field-row">
        <label class="field"><span>Work on</span>
          <input type="date" name="work_date" value="${v.work_date || ''}"></label>
        <label class="field field--due"><span>Deadline</span>
          <input type="date" name="deadline" value="${v.deadline || ''}"></label>
      </div>
      <p class="field-hint" data-hint>Set a day to work on it, a deadline, or both.</p>
      <div class="form-actions">
        ${t ? '<button type="button" class="btn btn--danger" data-act="delete-todo">Delete</button>' : ''}
        <span class="spacer"></span>
        <button type="button" class="btn btn--ghost" data-close>Cancel</button>
        <button type="submit" class="btn btn--primary">${t ? 'Save' : 'Add to-do'}</button>
      </div>
    </form>`, {
    onMount(sheet) { sheet.dataset.back = back ? JSON.stringify(back) : ''; },
  });
}

/* ----- block form ----- */
function openBlockForm(id = null) {
  const b = id ? S.blocks().find((x) => x.id === id) : null;
  const v = b || { title: '', tag: '', days: [], start_time: '09:00', end_time: '10:00', color: 'blue' };
  openSheet(`
    ${sheetHead(b ? 'Edit block' : 'New block', 'Repeats every week')}
    <form class="sheet-body form" data-form="block" novalidate>
      <input type="hidden" name="id" value="${b ? b.id : ''}">
      <label class="field"><span>Title</span>
        <input name="title" value="${esc(v.title)}" maxlength="80" required autofocus placeholder="e.g. Corporate Finance lecture"></label>
      <label class="field"><span>Category</span>
        <input name="tag" value="${esc(v.tag || '')}" maxlength="30" placeholder="e.g. University (optional)" list="tags">
        <datalist id="tags">${[...new Set(S.blocks().map((x) => x.tag).filter(Boolean))].map((x) => `<option value="${esc(x)}">`).join('')}</datalist></label>
      <fieldset class="field"><legend>Days</legend>
        <div class="days-pick">
          ${D.DAY_SHORT.map((d, i) => `<label><input type="checkbox" name="days" value="${i}" ${v.days.includes(i) ? 'checked' : ''}><span>${d}</span></label>`).join('')}
        </div>
      </fieldset>
      <div class="field-row">
        <label class="field"><span>Starts</span><input type="time" name="start_time" value="${v.start_time}" required></label>
        <label class="field"><span>Ends</span><input type="time" name="end_time" value="${v.end_time}" required></label>
      </div>
      <fieldset class="field"><legend>Color</legend>
        <div class="swatches">
          ${COLORS.map((c) => `<label style="--c:var(--c-${c})"><input type="radio" name="color" value="${c}" ${v.color === c ? 'checked' : ''} aria-label="${c}"><span></span></label>`).join('')}
        </div>
      </fieldset>
      <p class="form-error" data-error hidden></p>
      <div class="form-actions">
        ${b ? '<button type="button" class="btn btn--danger" data-act="delete-block">Delete</button>' : ''}
        <span class="spacer"></span>
        <button type="button" class="btn btn--ghost" data-close>Cancel</button>
        <button type="submit" class="btn btn--primary">${b ? 'Save' : 'Add block'}</button>
      </div>
    </form>`);
}

/* ----- settings ----- */
function openSettings() {
  const st = S.state;
  const u = S.user();
  const s = syncLabel();
  const last = st.lastSync ? new Date(st.lastSync).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'never';
  openSheet(`
    ${sheetHead('Settings')}
    <div class="sheet-body">
      <section class="setting">
        <h3>Sync</h3>
        ${st.mode === 'cloud' && u ? `
          <p>Signed in as <strong>${esc(u.email)}</strong></p>
          <p class="muted">${s.text}. Last synced ${last}.</p>
          ${st.syncError ? `<p class="form-error">${esc(st.syncError)}</p>` : ''}
          <div class="setting-actions">
            <button class="btn btn--ghost" data-act="sync-now">Sync now</button>
            <button class="btn btn--ghost" data-act="sign-out">Sign out</button>
          </div>` : `
          <p class="muted">Your plans are saved on this device only. Sign in to see them on your PC and your phone.</p>
          <div class="setting-actions"><button class="btn btn--primary" data-act="go-signin">Sign in to sync</button></div>`}
      </section>
      <section class="setting">
        <h3>Morning summary</h3>
        <p class="muted">A notification with today’s program, tasks and deadlines. On iPhone it works from the home-screen app.</p>
        <div class="setting-actions">
          <input type="time" id="notify-time" value="${localStorage.getItem('chplans:notifyTime') || '08:30'}" style="max-width:140px">
          <button class="btn ${localStorage.getItem('chplans:push') ? 'btn--ghost' : 'btn--primary'}" data-act="push-toggle">${localStorage.getItem('chplans:push') ? 'Turn off' : 'Turn on'}</button>
        </div>
        <p class="form-error" id="push-msg" hidden></p>
      </section>
      <section class="setting">
        <h3>Voice answers</h3>
        <p class="muted">The app asks in English. Pick the language you answer in.</p>
        <div class="seg" data-on="${localStorage.getItem('chplans:voiceLang') === 'el-GR' ? 'done' : 'open'}">
          <span class="seg-thumb"></span>
          <button data-vlang="en-US" aria-selected="${localStorage.getItem('chplans:voiceLang') !== 'el-GR'}">English</button>
          <button data-vlang="el-GR" aria-selected="${localStorage.getItem('chplans:voiceLang') === 'el-GR'}">Ελληνικά</button>
        </div>
      </section>
      <section class="setting">
        <h3>Install on iPhone</h3>
        <p class="muted">Open this page in Safari, tap Share, then “Add to Home Screen”. ChPlans then opens full screen like an app.</p>
      </section>
    </div>`);
}

/* ============================================================
   Voice to-dos
   ============================================================ */
let voiceItems = [];
const VSTATE = {
  speaking: 'Asking…', listening: 'Listening… speak now', heard: 'Got it', done: 'Done',
  denied: 'Microphone or speech recognition is blocked. Allow it in Settings → Safari (or your browser), then try again.',
};

function openVoice() {
  if (!V.voiceSupported()) {
    toast('Voice input isn’t supported in this browser. Use Safari on iPhone or Chrome/Edge on PC.');
    return;
  }
  voiceItems = [];
  dayCtx = null;
  const lang = localStorage.getItem('chplans:voiceLang') || 'en-US';
  openSheet(`
    ${sheetHead('Speak your to-dos', lang === 'el-GR' ? 'Answering in Greek' : 'Answering in English')}
    <div class="sheet-body voice">
      <div class="orb" data-orb><span></span></div>
      <p class="voice-state" data-vstate>Starting…</p>
      <p class="voice-heard" data-vheard></p>
      <ul class="voice-list" data-vlist></ul>
      <div class="form-actions">
        <button class="btn btn--ghost" data-act="voice-stop" data-vstop>Stop</button>
        <span class="spacer"></span>
        <button class="btn btn--primary" data-act="voice-save" data-vsave disabled>Save to-dos</button>
      </div>
    </div>`, { onMount: (sh) => { sh.dataset.voice = '1'; } });
  V.runVoice(lang, {
    setState(state, question, heard) {
      const sh = $layer.querySelector('[data-voice]');
      if (!sh) return;
      sh.querySelector('[data-orb]').dataset.state = state;
      sh.querySelector('[data-vstate]').textContent = state === 'speaking' || state === 'listening' ? `${VSTATE[state]}  ${question}` : VSTATE[state] || '';
      if (heard !== undefined) sh.querySelector('[data-vheard]').textContent = heard ? `“${heard}”` : '';
      if (state === 'speaking') sh.querySelector('[data-vheard]').textContent = '';
    },
    addItem(t) { voiceItems.push(t); drawVoiceList(); },
  }).then(() => {
    const sh = $layer.querySelector('[data-voice]');
    if (sh) { sh.querySelector('[data-vstop]').hidden = true; sh.querySelector('[data-orb]').dataset.state = 'done'; }
  });
}

function drawVoiceList() {
  const sh = $layer.querySelector('[data-voice]');
  if (!sh) return;
  sh.querySelector('[data-vlist]').innerHTML = voiceItems.map((t, i) => `
    <li class="vitem">
      <div><strong>${esc(t.title)}</strong>
        ${t.notes ? `<span class="todo-notes">${esc(t.notes)}</span>` : ''}
        <span class="todo-meta"><span class="chip chip--tag">${t.tag}</span><span class="chip">${PRIORITY[t.priority]}</span>
        ${t.work_date ? `<span class="chip chip--work">${I.dot}${D.relative(t.work_date)}${t.assumed ? ' (no day given)' : ''}</span>` : ''}
        ${t.deadline ? `<span class="chip chip--due">${I.flag}${dueText(t.deadline)}</span>` : ''}</span></div>
      <button class="icon-btn" data-act="voice-remove" data-i="${i}" aria-label="Remove">${I.close}</button>
    </li>`).join('');
  sh.querySelector('[data-vsave]').disabled = !voiceItems.length;
}

function saveVoice() {
  V.stopVoice();
  voiceItems.forEach(({ assumed, ...t }) => S.saveTodo(t));
  const n = voiceItems.length;
  voiceItems = [];
  closeSheet();
  toast(`${plural(n, 'to-do', 'to-dos')} added`);
}

/* ============================================================
   Morning summary (web push)
   ============================================================ */
function b64ToBytes(b64) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function togglePush(btn) {
  const msg = document.getElementById('push-msg');
  const show = (t) => { msg.hidden = false; msg.textContent = t; };
  const time = document.getElementById('notify-time').value || '08:30';
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (!reg?.pushManager) return show('Notifications need the home-screen app on iPhone (iOS 16.4 or later), or Chrome/Edge on PC.');
    if (!S.user()) return show('Sign in first, so the summary knows your plans.');
    if (localStorage.getItem('chplans:push')) {
      const sub = await reg.pushManager.getSubscription();
      if (sub) { await S.removePush(sub.endpoint); await sub.unsubscribe(); }
      localStorage.removeItem('chplans:push');
      btn.textContent = 'Turn on'; btn.className = 'btn btn--primary';
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return show('Notifications are blocked. Allow them for ChPlans in your phone’s Settings → Notifications.');
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC_KEY) });
    await S.savePush(sub.toJSON(), time);
    localStorage.setItem('chplans:push', '1');
    localStorage.setItem('chplans:notifyTime', time);
    btn.textContent = 'Turn off'; btn.className = 'btn btn--ghost';
    toast(`Morning summary on, every day at ${time}`);
  } catch (e) {
    show(e.message || String(e));
  }
}

document.addEventListener('change', async (e) => {
  if (e.target.id !== 'notify-time' || !localStorage.getItem('chplans:push')) return;
  const time = e.target.value || '08:30';
  localStorage.setItem('chplans:notifyTime', time);
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if (sub) { await S.savePush(sub.toJSON(), time); toast(`Morning summary moved to ${time}`); }
});

/* ============================================================
   Toast with undo
   ============================================================ */
let toastTimer = null;
function toast(text, undo) {
  clearTimeout(toastTimer);
  $toast.innerHTML = `<span>${esc(text)}</span>${undo ? '<button data-undo>Undo</button>' : ''}`;
  $toast.classList.add('is-on');
  $toast.onclick = (e) => {
    if (e.target.closest('[data-undo]')) { undo(); hideToast(); }
  };
  toastTimer = setTimeout(hideToast, 5000);
}
function hideToast() { $toast.classList.remove('is-on'); }

/* ============================================================
   Events
   ============================================================ */
function setView(v) {
  if (ui.view === 'program' && v !== 'program') ui.programLocked = null; // relock on leaving
  ui.view = v;
  localStorage.setItem('chplans:view', v);
  render();
  document.getElementById('main')?.classList.add('enter');
  window.scrollTo({ top: 0 });
}

function step(dir) {
  ui.anchor = ui.calMode === 'week' ? D.addDays(ui.anchor, dir * 7) : D.addMonths(ui.anchor, dir);
  ui.slide = dir > 0 ? 'slide-next' : 'slide-prev';
  render();
}

document.addEventListener('click', async (e) => {
  const el = e.target.closest('button, [data-close]');
  if (!el) return;
  const d = el.dataset;

  if ('close' in d) return closeSheet();
  if (d.view) { closeSheet(); return setView(d.view); }
  if (d.cal) {
    if (ui.calMode === d.cal) return;
    ui.calMode = d.cal;
    localStorage.setItem('chplans:calMode', d.cal);
    ui.slide = 'fade-in';
    return render();
  }
  if (d.step) return step(Number(d.step));
  if (d.filter) { ui.todoFilter = d.filter; return render(); }
  if (d.sort) { ui.todoSort = d.sort; localStorage.setItem('chplans:sort', d.sort); return render(); }
  if (d.repeat) {
    const o = S.todos().find((t) => t.id === d.repeat);
    dayCtx = null;
    return openTodoForm(null, { title: o.title, notes: o.notes || '', tag: tagOf(o), priority: o.priority });
  }
  if (d.toggle) {
    const wasDone = S.todos().find((t) => t.id === d.toggle)?.done;
    if (!wasDone) {
      el.closest('.todo')?.classList.add('is-checking');
      await new Promise((r) => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 380));
    }
    S.toggleTodo(d.toggle);
    return;
  }
  if (d.edit) return openTodoForm(d.edit);
  if (d.editBlock) return openBlockForm(d.editBlock);
  if (d.daytab) { dayCtx.tab = d.daytab; return refreshDaySheet(); }
  if (d.day) return openDay(d.day, d.tab || 'tasks');

  if (d.vlang) {
    localStorage.setItem('chplans:voiceLang', d.vlang);
    const seg = el.closest('.seg');
    seg.dataset.on = d.vlang === 'el-GR' ? 'done' : 'open';
    seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', b === el));
    return;
  }

  switch (d.act) {
    case 'voice': return openVoice();
    case 'voice-stop': V.stopVoice(); return;
    case 'voice-save': return saveVoice();
    case 'voice-remove': voiceItems.splice(Number(d.i), 1); return drawVoiceList();
    case 'push-toggle': return togglePush(el);
    case 'new-todo': dayCtx = null; return openTodoForm();
    case 'new-todo-day':
      return openTodoForm(null, dayCtx.tab === 'tasks' ? { work_date: dayCtx.day } : { deadline: dayCtx.day });
    case 'new-block': return openBlockForm();
    case 'go-today': ui.anchor = D.today(); ui.slide = 'fade-in'; return render();
    case 'settings': return openSettings();
    case 'sync-now': S.sync(); return closeSheet();
    case 'sign-out': closeSheet(); return S.signOut();
    case 'go-signin': closeSheet(); S.state.mode = null; ui.authMode = 'signin'; return render();
    case 'use-local': S.useLocal(); return;
    case 'auth-toggle':
      ui.authMode = ui.authMode === 'signin' ? 'signup' : 'signin';
      ui.authError = ''; ui.authInfo = '';
      return render();
    case 'delete-todo': {
      const id = $layer.querySelector('[name=id]').value;
      const snapshot = { ...S.todos().find((t) => t.id === id) };
      S.deleteTodo(id);
      closeSheet();
      return toast('To-do deleted', () => S.saveTodo({ ...snapshot, deleted: false }));
    }
    case 'delete-block': {
      const id = $layer.querySelector('[name=id]').value;
      const snapshot = { ...S.blocks().find((b) => b.id === id) };
      S.deleteBlock(id);
      closeSheet();
      return toast('Block deleted', () => S.saveBlock({ ...snapshot, deleted: false }));
    }
  }
});

/* segmented radio inside forms: move the thumb */
document.addEventListener('change', (e) => {
  if (e.target.name === 'priority') e.target.closest('.seg').dataset.on = 'p' + e.target.value;
});

document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const fd = new FormData(f);

  if (f.dataset.form === 'auth') {
    const email = fd.get('email').trim();
    const password = fd.get('password');
    if (!email || password.length < 6) {
      ui.authError = 'Enter your email and a password of at least 6 characters.';
      return render();
    }
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true; btn.textContent = 'One moment…';
    try {
      if (ui.authMode === 'signup') {
        const r = await S.signUp(email, password);
        if (!r.confirmed) {
          ui.authMode = 'signin'; ui.authError = '';
          ui.authInfo = 'Check your inbox and confirm your email, then sign in here.';
        }
      } else {
        await S.signIn(email, password);
      }
      ui.authError = '';
    } catch (err) {
      ui.authError = /invalid login/i.test(err.message) ? 'Wrong email or password.' : err.message;
    }
    return render();
  }

  if (f.dataset.form === 'todo') {
    const data = {
      id: fd.get('id') || undefined,
      title: fd.get('title').trim(),
      notes: fd.get('notes').trim(),
      tag: fd.get('tag') || 'OTHER',
      priority: Number(fd.get('priority') || 2),
      work_date: fd.get('work_date') || null,
      deadline: fd.get('deadline') || null,
    };
    const hint = f.querySelector('[data-hint]');
    if (!data.title) { f.title.focus(); f.title.classList.add('is-invalid'); return; }
    if (!data.work_date && !data.deadline) {
      hint.classList.add('is-error');
      hint.textContent = 'Pick a day to work on it or a deadline. You can set both.';
      return;
    }
    if (data.work_date && data.deadline && data.work_date > data.deadline) {
      hint.classList.add('is-error');
      hint.textContent = 'The work-on day is after the deadline. Move one of them.';
      return;
    }
    const back = f.closest('.sheet').dataset.back;
    S.saveTodo(data);
    if (back) { dayCtx = JSON.parse(back); openDay(dayCtx.day, dayCtx.tab); } else closeSheet();
    return;
  }

  if (f.dataset.form === 'block') {
    const err = f.querySelector('[data-error]');
    const data = {
      id: fd.get('id') || undefined,
      title: fd.get('title').trim(),
      tag: fd.get('tag').trim() || null,
      days: fd.getAll('days').map(Number).sort(),
      start_time: fd.get('start_time'),
      end_time: fd.get('end_time'),
      color: fd.get('color') || 'blue',
    };
    const problem = !data.title ? 'Give the block a title.'
      : !data.days.length ? 'Pick at least one day.'
      : !data.start_time || !data.end_time ? 'Set a start and end time.'
      : data.end_time <= data.start_time ? 'The end time has to be after the start time.' : '';
    if (problem) { err.hidden = false; err.textContent = problem; return; }
    S.saveBlock(data);
    closeSheet();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSheet();
});


/* ----- press-and-hold lock ----- */
const HOLD_MS = 750;
let holdTimer = null;
let unlockedAt = 0;
function holdStart(btn) {
  if (!btn.classList.contains('is-locked')) return;
  btn.classList.add('is-holding');
  holdTimer = setTimeout(() => {
    btn.classList.remove('is-holding');
    btn.classList.add('is-unlocking');
    navigator.vibrate?.(12);
    setTimeout(() => { ui.programLocked = false; unlockedAt = Date.now(); render(); }, 220);
  }, HOLD_MS);
}
function holdEnd(btn) {
  clearTimeout(holdTimer);
  btn?.classList.remove('is-holding');
}
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('[data-lock]');
  if (b) holdStart(b);
});
['pointerup', 'pointercancel', 'pointerleave'].forEach((type) => {
  document.addEventListener(type, (e) => {
    const b = e.target.closest?.('[data-lock]');
    if (b || type !== 'pointerleave') holdEnd(document.querySelector('[data-lock].is-holding'));
  }, true);
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-lock]');
  if (b && b.classList.contains('is-open') && Date.now() - unlockedAt > 700) { ui.programLocked = true; render(); }
});
document.addEventListener('keydown', (e) => {
  const b = e.target.closest?.('[data-lock]');
  if (b && (e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); holdStart(b); }
});
document.addEventListener('keyup', (e) => {
  const b = e.target.closest?.('[data-lock]');
  if (b && (e.key === ' ' || e.key === 'Enter')) holdEnd(b);
});
document.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-lock]')) e.preventDefault(); });

/* ============================================================
   Boot
   ============================================================ */
S.subscribe(() => {
  if (document.querySelector('.welcome') && S.state.mode) ui.authInfo = '';
  const scrollY = window.scrollY;
  const mainScroll = document.getElementById('main')?.scrollTop || 0;
  render();
  window.scrollTo(0, scrollY);
  const m = document.getElementById('main');
  if (m) m.scrollTop = mainScroll;
  refreshDaySheet();
});

// keep the "now" marker and today highlight fresh
setInterval(() => {
  if (ui.view === 'calendar' && $layer.hidden) render();
}, 60_000);

S.init();
render();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js');
}
