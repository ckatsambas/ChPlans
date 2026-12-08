// Data store: works offline from localStorage and syncs with Supabase when signed in.
// Every change is saved locally first, marked "pending", then pushed. Deletes are soft
// (deleted = true) so they reach your other devices too.

import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const LS_KEY = 'chplans:v1';
const TABLES = { blocks: 'fixed_blocks', todos: 'todos' };

const listeners = new Set();
let sb = null;
let session = null;
let syncing = null;

export const state = {
  blocks: [],
  todos: [],
  pending: { blocks: {}, todos: {} },
  mode: null, // null (not chosen yet) | 'local' | 'cloud'
  lastSync: null,
  syncStatus: 'idle', // idle | syncing | offline | error
  syncError: null,
};

/* ---------- persistence ---------- */

function load() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) Object.assign(state, JSON.parse(raw), { syncStatus: 'idle', syncError: null });
  } catch { /* fresh start */ }
}

function save() {
  const { blocks, todos, pending, mode, lastSync } = state;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({ blocks, todos, pending, mode, lastSync }));
  } catch { /* storage full or blocked */ }
}

function emit() {
  listeners.forEach((fn) => fn(state));
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* ---------- ids ---------- */

export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/* ---------- reads ---------- */

export const blocks = () => state.blocks.filter((b) => !b.deleted);
export const todos = () => state.todos.filter((t) => !t.deleted);

export function blocksForDay(dayIndex) {
  return blocks()
    .filter((b) => b.days.includes(dayIndex))
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
}

export function tasksOn(dateStr, { includeDone = false } = {}) {
  return todos().filter((t) => t.work_date === dateStr && (includeDone || !t.done));
}

export function deadlinesOn(dateStr, { includeDone = false } = {}) {
  return todos().filter((t) => t.deadline === dateStr && (includeDone || !t.done));
}

/* ---------- writes ---------- */

function put(kind, row) {
  row.updated_at = new Date().toISOString();
  const list = state[kind];
  const i = list.findIndex((r) => r.id === row.id);
  if (i >= 0) list[i] = row; else list.push(row);
  if (state.mode === 'cloud') state.pending[kind][row.id] = true;
  save();
  emit();
  scheduleSync();
}

export function saveBlock(data) {
  const prev = state.blocks.find((b) => b.id === data.id) || {};
  put('blocks', { ...prev, deleted: false, tag: null, ...data, id: data.id || uid() });
}

export function deleteBlock(id) {
  const b = state.blocks.find((x) => x.id === id);
  if (b) put('blocks', { ...b, deleted: true });
}

export function saveTodo(data) {
  const prev = state.todos.find((t) => t.id === data.id);
  const base = prev || { done: false, done_at: null, created_at: new Date().toISOString(), deleted: false };
  put('todos', { ...base, ...data, id: data.id || uid() });
}

export function toggleTodo(id) {
  const t = state.todos.find((x) => x.id === id);
  if (!t) return;
  const done = !t.done;
  put('todos', { ...t, done, done_at: done ? new Date().toISOString() : null });
}

export function deleteTodo(id) {
  const t = state.todos.find((x) => x.id === id);
  if (t) put('todos', { ...t, deleted: true });
}

/* ---------- Supabase ---------- */

function client() {
  if (!sb && window.supabase) {
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    sb.auth.onAuthStateChange((_event, s) => {
      session = s;
      emit();
    });
  }
  return sb;
}

export function user() {
  return session?.user || null;
}

export async function init() {
  load();
  const c = client();
  if (c) {
    const { data } = await c.auth.getSession();
    session = data.session;
    if (session && state.mode !== 'cloud') goCloud();
  }
  emit();
  if (state.mode === 'cloud') sync();
  window.addEventListener('online', () => sync());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') sync();
  });
}

/** Switching to cloud: everything made on this device gets uploaded. */
function goCloud() {
  state.mode = 'cloud';
  for (const kind of Object.keys(TABLES)) {
    state[kind].forEach((r) => { state.pending[kind][r.id] = true; });
  }
  save();
}

export function useLocal() {
  state.mode = 'local';
  save();
  emit();
}

export async function signIn(email, password) {
  const { data, error } = await client().auth.signInWithPassword({ email, password });
  if (error) throw error;
  session = data.session;
  goCloud();
  emit();
  await sync();
}

export async function signUp(email, password) {
  const { data, error } = await client().auth.signUp({
    email,
    password,
    options: { emailRedirectTo: location.origin + location.pathname },
  });
  if (error) throw error;
  if (data.session) {
    session = data.session;
    goCloud();
    emit();
    await sync();
    return { confirmed: true };
  }
  return { confirmed: false };
}

export async function signOut() {
  await client()?.auth.signOut();
  session = null;
  // Keep nothing from the account on this device after signing out.
  Object.assign(state, { blocks: [], todos: [], pending: { blocks: {}, todos: {} }, mode: null, lastSync: null });
  save();
  emit();
}

let timer = null;
function scheduleSync() {
  if (state.mode !== 'cloud') return;
  clearTimeout(timer);
  timer = setTimeout(sync, 600);
}

function toRow(kind, r, userId) {
  if (kind === 'blocks') {
    const { id, title, days, start_time, end_time, color, tag, deleted, updated_at } = r;
    return { id, user_id: userId, title, days, start_time, end_time, color, tag: tag || null, deleted: !!deleted, updated_at };
  }
  const { id, title, notes, priority, work_date, deadline, done, done_at, created_at, deleted, updated_at } = r;
  return {
    id, user_id: userId, title, notes: notes || null, priority, work_date: work_date || null,
    deadline: deadline || null, done: !!done, done_at, created_at, deleted: !!deleted, updated_at,
  };
}

function fromRow(kind, r) {
  const { user_id, ...rest } = r;
  if (kind === 'blocks') rest.days = (rest.days || []).map(Number);
  return rest;
}

export function sync() {
  if (state.mode !== 'cloud' || !session) return Promise.resolve();
  if (syncing) return syncing;
  if (!navigator.onLine) {
    state.syncStatus = 'offline';
    emit();
    return Promise.resolve();
  }
  state.syncStatus = 'syncing';
  emit();
  syncing = (async () => {
    try {
      const c = client();
      const userId = session.user.id;
      for (const [kind, table] of Object.entries(TABLES)) {
        // push
        const ids = Object.keys(state.pending[kind]);
        if (ids.length) {
          const rows = state[kind].filter((r) => ids.includes(r.id)).map((r) => toRow(kind, r, userId));
          if (rows.length) {
            const { error } = await c.from(table).upsert(rows, { onConflict: 'id' });
            if (error) throw error;
          }
          const sent = new Map(rows.map((r) => [r.id, r.updated_at]));
          ids.forEach((id) => {
            const now = state[kind].find((r) => r.id === id);
            // keep it pending if it was edited again while uploading
            if (!now || sent.get(id) === now.updated_at) delete state.pending[kind][id];
          });
        }
        // pull
        const { data, error } = await c.from(table).select('*');
        if (error) throw error;
        const remote = new Map(data.map((r) => [r.id, fromRow(kind, r)]));
        const merged = [];
        for (const r of remote.values()) {
          const local = state[kind].find((x) => x.id === r.id);
          if (local && state.pending[kind][r.id]) merged.push(local);
          else if (local && local.updated_at > r.updated_at) merged.push(local);
          else merged.push(r);
        }
        // items changed locally while this sync was running
        state[kind].forEach((l) => {
          if (!remote.has(l.id) && state.pending[kind][l.id]) merged.push(l);
        });
        state[kind] = merged;
      }
      state.lastSync = new Date().toISOString();
      state.syncStatus = 'idle';
      state.syncError = null;
    } catch (e) {
      console.error('[ChPlans] sync failed', e);
      state.syncStatus = navigator.onLine ? 'error' : 'offline';
      state.syncError = e.message || String(e);
    } finally {
      save();
      syncing = null;
      emit();
      if (Object.values(state.pending).some((p) => Object.keys(p).length) && state.syncStatus === 'idle') {
        scheduleSync();
      }
    }
  })();
  return syncing;
}
