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
    activeDays: [],        // 'YYYY-MM-DD' days with a wheel challenge done (for the calendar)
    weights: [],           // { id, at, kg } for the weight graph (only when turned on)
    challengeLog: [],      // { at, urge } each wheel challenge done (for the week summary)
    weekSeen: '',          // the Monday ('YYYY-MM-DD') of the week whose summary was closed
    profile: freshProfile(),
    updatedAt: 0,
  };
}

/** Settings about you. Everything is optional. Weight and height are always stored in kg and cm. */
export function freshProfile() {
  return {
    units: 'metric',       // 'metric' (kg, cm) or 'imperial' (lb, ft/in)
    age: null,             // 13–100
    weightKg: null,
    heightCm: null,
    goal: null,            // 'lose' | 'fit' | 'muscle'
    asked: false,          // the first-time settings screen was shown (saved or skipped)
    weightGraph: false,    // show the weight graph on Home (off until turned on)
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
    profile: { ...base.profile, ...(s.profile || {}) },
    habits: Array.isArray(s.habits) ? s.habits : [],
    exercises: Array.isArray(s.exercises) ? s.exercises : [],
    activeDays: Array.isArray(s.activeDays) ? s.activeDays.filter((d) => typeof d === 'string') : [],
    weights: Array.isArray(s.weights) ? s.weights.filter((w) => w && Number.isFinite(w.kg) && Number.isFinite(w.at)) : [],
    challengeLog: Array.isArray(s.challengeLog) ? s.challengeLog.filter((c) => c && Number.isFinite(c.at)) : [],
    weekSeen: typeof s.weekSeen === 'string' ? s.weekSeen : '',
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

/** Deletes all progress but stays logged in (and keeps your settings). */
export function clearProgress() {
  const { user, profile } = state;
  state = fresh();
  state.user = user;
  state.profile = profile;
  state.updatedAt = Date.now();
  persist();
  notify();
}

/** Has the person done anything yet (a habit, training, a challenge, a weight or an own wheel option)? */
export function hasProgress(s) {
  return !!(s && ((s.habits || []).length || (s.exercises || []).length || (s.weights || []).length
    || (s.stats && (s.stats.urgesBeaten || s.stats.challengesDone))
    || ((s.wheel && s.wheel.options) || []).some((o) => !DEFAULT_WHEEL.includes(o))));
}

/**
 * Puts progress made without an account ("Try it first") into an account that already has progress.
 * Nothing in the account is removed or changed: only what it does not have yet is added.
 */
export function mergeProgress(s, guest) {
  const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  guest.habits.forEach((h) => { if (!s.habits.some((x) => same(x.name, h.name))) s.habits.push(h); });
  guest.exercises.forEach((g) => {
    const mine = s.exercises.find((x) => same(x.name, g.name));
    if (!mine) { s.exercises.push(g); return; }
    const known = new Set(mine.log.map((l) => l.id));
    mine.log = [...mine.log, ...g.log.filter((l) => !known.has(l.id))].sort((a, b) => a.at - b.at);
    if (!mine.goalReachedAt && mine.log.some((l) => l.reps >= mine.goal)) mine.goalReachedAt = Date.now();
  });
  guest.wheel.options.forEach((o) => {
    if (!DEFAULT_WHEEL.includes(o) && !s.wheel.options.some((x) => same(x, o))) s.wheel.options.push(o);
  });
  s.weights = [...s.weights, ...guest.weights].sort((a, b) => a.at - b.at);
  s.challengeLog = [...s.challengeLog, ...guest.challengeLog].sort((a, b) => a.at - b.at);
  s.activeDays = [...new Set([...s.activeDays, ...guest.activeDays])].sort();
  s.stats.urgesBeaten += guest.stats.urgesBeaten;
  s.stats.challengesDone += guest.stats.challengesDone;
  Object.entries(guest.badges).forEach(([id, at]) => { if (!s.badges[id]) s.badges[id] = at; });
}

export function setCloudSaver(fn) { cloudSaver = fn; }

export function uid() {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
}
