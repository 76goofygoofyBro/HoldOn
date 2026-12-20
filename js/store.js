// Keeps all the app's data. Saved on this device (localStorage), and online too when logged in with Google.
const KEY = 'holdon.v1';

export const DEFAULT_WHEEL = [
  '10 push-ups',
  '5 pull-ups',
  '20 squats',
  '30 sec plank',
  '15 sit-ups',
  '1 hour no phone',
  '10 min walk',
  'Drink a glass of water',
];

function fresh() {
  return {
    version: 1,
    plan: 'free',          // room for 'premium' later
    user: null,            // { name, mode: 'local' | 'google', uid?, photo? }
    habits: [],            // { id, name, icon, startedAt, best, slips: [time], createdAt }
    exercises: [],         // { id, name, icon, goal, log: [{ id, at, reps }], goalReachedAt, createdAt }
    wheel: { options: [...DEFAULT_WHEEL] },
    stats: { urgesBeaten: 0, challengesDone: 0 },
    badges: {},            // badgeId -> time earned
    updatedAt: 0,
  };
}

function normalize(s) {
  const base = fresh();
  if (!s || typeof s !== 'object') return base;
  return {
    ...base,
    ...s,
    wheel: { ...base.wheel, ...(s.wheel || {}) },
    stats: { ...base.stats, ...(s.stats || {}) },
    badges: { ...(s.badges || {}) },
    habits: Array.isArray(s.habits) ? s.habits : [],
    exercises: Array.isArray(s.exercises) ? s.exercises : [],
  };
}

function load() {
  try {
    return normalize(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return fresh();
  }
}

let state = load();
const listeners = new Set();
let cloudSaver = null;

export function getState() { return state; }

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('Could not save on this device', e); }
  if (cloudSaver) cloudSaver(state);
}

function notify() { listeners.forEach((fn) => fn(state)); }

/** Change the data: update(s => { s.something = 1 }) */
export function update(fn) {
  fn(state);
  state.updatedAt = Date.now();
  persist();
  notify();
}

/** Put in data loaded from the cloud. */
export function replaceState(s) {
  state = normalize(s);
  persist();
  notify();
}

export function resetAll() {
  state = fresh();
  persist();
  notify();
}

/** Deletes all progress but stays logged in. */
export function clearProgress() {
  const user = state.user;
  state = fresh();
  state.user = user;
  state.updatedAt = Date.now();
  persist();
  notify();
}

export function setCloudSaver(fn) { cloudSaver = fn; }

export function uid() {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
}
