// Who's online: how many people use HoldOn (online now, today, in total, and by day).
// Only for people who are logged in (online saving). Only numbers are shown, never names.
//
// How it counts (Firebase, free plan):
// - presence/{uid}  { at }        the time you were last seen. Written when the app is open, every 5 minutes.
// - visits/{day_uid} { uid, day } one note for each day you opened the app.
// There is no name or email in these notes. "Delete my account" deletes them too (see auth.js).
// To keep the free amount of reads low, the numbers are kept on this device for 5 minutes,
// and the count of a finished day is kept for good (it does not change any more).
import { cloud } from './auth.js';
import { dayKey } from './streak.js';
import { esc } from './ui.js';
import { t, tn, locale } from './i18n.js';

const ONLINE_MS = 6 * 60 * 1000;  // "online now" = seen in the last 6 minutes
const BEAT_MS = 5 * 60 * 1000;    // how often an open app says "I'm here"
const FRESH_MS = 5 * 60 * 1000;   // how long the numbers are kept before counting again
const DAYS = 14;                  // days in the graph
const NUM_KEY = 'holdon.online';
const DAYS_KEY = 'holdon.onlineDays';
const DAY_MS = 86400000;

let started = false;
let lastBeat = 0;
let beating = null;

/* ---------------- Saying "I'm here" ---------------- */

export function startOnline() {
  if (started) return;
  started = true;
  const visible = () => document.visibilityState === 'visible';
  document.addEventListener('visibilitychange', () => { if (visible() && Date.now() - lastBeat >= 2 * 60 * 1000) beat(); });
  setInterval(() => { if (visible()) beat(); }, BEAT_MS);
  if (visible()) beat();
}

function beat() {
  if (beating) return beating;
  beating = doBeat().finally(() => { beating = null; });
  return beating;
}

async function doBeat() {
  const c = cloud();
  if (!c) return;
  const { fsM, db, uid } = c;
  lastBeat = Date.now();
  let rulesWork = false;
  try {
    await fsM.setDoc(fsM.doc(db, 'presence', uid), { at: fsM.serverTimestamp() });
    rulesWork = true;
  } catch (e) {
    console.warn('Who\'s online: could not say "I\'m here"', e && e.code);
  }
  const day = dayKey(Date.now());
  const seenKey = `holdon.visit.${uid}`;
  if (!rulesWork || localStorage.getItem(seenKey) === day) return;
  try {
    await fsM.setDoc(fsM.doc(db, 'visits', `${day}_${uid}`), { uid, day });
    localStorage.setItem(seenKey, day);
  } catch (e) {
    // already there today (changing it is not allowed), so it is counted
    if (e && e.code === 'permission-denied') localStorage.setItem(seenKey, day);
    else console.warn('Who\'s online: could not save today', e && e.code);
  }
}

/* ---------------- Counting ---------------- */

function readJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; }
}

/** The days in the graph, oldest first: ['2026-12-07', …, today]. */
export function lastDays(now = Date.now(), n = DAYS) {
  const out = [];
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  for (let i = n - 1; i >= 0; i -= 1) out.push(dayKey(d.getTime() - i * DAY_MS));
  return out;
}

/**
 * The numbers: { online, today, total, days: [{ day, n }], at }.
 * Kept for 5 minutes. Throws { code } when counting does not work (for example 'permission-denied').
 */
export async function getNumbers(force = false) {
  const kept = readJson(NUM_KEY, null);
  if (!force && kept && Date.now() - kept.at < FRESH_MS) return kept;
  const c = cloud();
  if (!c) throw Object.assign(new Error('Not logged in'), { code: 'not-logged-in' });
  await beat(); // count yourself too
  const { fsM, db } = c;
  const count = async (q) => (await fsM.getCountFromServer(q)).data().count;
  const presence = fsM.collection(db, 'presence');
  const visits = fsM.collection(db, 'visits');
  const now = Date.now();
  const days = lastDays(now);
  const today = days[days.length - 1];
  const yesterday = days[days.length - 2];
  // finished days don't change, so they are kept for good
  const dayCache = readJson(DAYS_KEY, {});
  const toCount = days.filter((d) => d === today || d === yesterday || !(d in dayCache));
  const [online, total, ...dayNums] = await Promise.all([
    count(fsM.query(presence, fsM.where('at', '>=', fsM.Timestamp.fromMillis(now - ONLINE_MS)))),
    count(presence),
    ...toCount.map((d) => count(fsM.query(visits, fsM.where('day', '==', d)))),
  ]);
  toCount.forEach((d, i) => { dayCache[d] = dayNums[i]; });
  // forget days that are no longer in the graph
  Object.keys(dayCache).forEach((d) => { if (!days.includes(d)) delete dayCache[d]; });
  try { localStorage.setItem(DAYS_KEY, JSON.stringify(dayCache)); } catch { /* ignore */ }
  const nums = { online, today: dayCache[today], total, days: days.map((d) => ({ day: d, n: dayCache[d] })), at: now };
  try { localStorage.setItem(NUM_KEY, JSON.stringify(nums)); } catch { /* ignore */ }
  return nums;
}

/* ---------------- The graph ---------------- */

const W = 340;
const H = 150;
const PAD = { l: 28, r: 8, t: 20, b: 22 };
const BAR = '#3ddc84'; // the green of the app

const parseDay = (d) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd, 12); };
const shortDay = (d) => parseDay(d).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
const longDay = (d) => parseDay(d).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' });

function niceMax(v) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  const m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

/** Bars: people per day. days: [{ day, n }] oldest first. */
export function daysSvg(days) {
  const max = niceMax(Math.max(...days.map((d) => d.n || 0), 1));
  const band = (W - PAD.l - PAD.r) / days.length;
  const bw = Math.max(band - 4, 2);
  const y = (v) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  const base = y(0);
  const grid = [0, max / 2, max].map((v) => {
    const yy = y(v).toFixed(1);
    return `<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${yy}" y2="${yy}" class="wg-grid"/>`
      + `<text x="${PAD.l - 6}" y="${yy}" class="wg-axis" text-anchor="end" dominant-baseline="middle">${v.toLocaleString(locale())}</text>`;
  });
  const bars = days.map((d, i) => {
    const x0 = PAD.l + i * band + (band - bw) / 2;
    const n = d.n || 0;
    const top = y(n);
    const h = base - top;
    const r = Math.min(4, h, bw / 2);
    // rounded top, flat on the base line
    const bar = n > 0 ? `<path class="on-bar" d="M${x0.toFixed(1)} ${base.toFixed(1)} V${(top + r).toFixed(1)} Q${x0.toFixed(1)} ${top.toFixed(1)} ${(x0 + r).toFixed(1)} ${top.toFixed(1)} H${(x0 + bw - r).toFixed(1)} Q${(x0 + bw).toFixed(1)} ${top.toFixed(1)} ${(x0 + bw).toFixed(1)} ${(top + r).toFixed(1)} V${base.toFixed(1)} Z" fill="${BAR}"/>` : '';
    // a bigger, invisible target for tap and hover
    const hit = `<rect class="on-hit" data-i="${i}" x="${(PAD.l + i * band).toFixed(1)}" y="${PAD.t - 10}" width="${band.toFixed(1)}" height="${(base - PAD.t + 10).toFixed(1)}" fill="transparent"/>`;
    return bar + hit;
  });
  const last = days[days.length - 1];
  const lastX = PAD.l + (days.length - 0.5) * band;
  const lastY = y(last.n || 0) - 6;
  return `
    <svg class="wg-svg on-svg" viewBox="0 0 ${W} ${H}" role="img"
      aria-label="${esc(t('People per day, from {a} to {b}. Today: {n}.', { a: shortDay(days[0].day), b: shortDay(last.day), n: last.n || 0 }))}">
      ${grid.join('')}
      ${bars.join('')}
      <text x="${lastX.toFixed(1)}" y="${lastY.toFixed(1)}" class="wg-last" text-anchor="end">${(last.n || 0).toLocaleString(locale())}</text>
      <text x="${PAD.l}" y="${H - 6}" class="wg-axis">${esc(shortDay(days[0].day))}</text>
      <text x="${W - PAD.r}" y="${H - 6}" class="wg-axis" text-anchor="end">${esc(t('Today'))}</text>
    </svg>`;
}

/* ---------------- The card on Home ---------------- */

const num = (n) => (n == null ? '–' : Number(n).toLocaleString(locale()));

function inner(nums, problem) {
  const stats = `
    <div class="on-stats">
      <div class="on-stat"><b><span class="on-dot" aria-hidden="true"></span>${num(nums && nums.online)}</b><span>${t('online now')}</span></div>
      <div class="on-stat"><b>${num(nums && nums.today)}</b><span>${t('today')}</span></div>
      <div class="on-stat"><b>${num(nums && nums.total)}</b><span>${t('in total')}</span></div>
    </div>`;
  const graph = nums && nums.days ? `
    <div class="wg-wrap">
      ${daysSvg(nums.days)}
      <div class="wg-tip" hidden></div>
    </div>
    <details class="on-table">
      <summary>${t('Show the numbers by day')}</summary>
      <ul class="log">
        ${nums.days.slice().reverse().map((d) => `<li><span>${esc(longDay(d.day))}</span><span>${tn(d.n || 0, '{n} person', '{n} people')}</span></li>`).join('')}
      </ul>
    </details>` : '';
  const note = problem
    ? `<p class="muted small-text">${problem}</p>`
    : `<p class="muted small-text">${t('Counted from people who are logged in. Only numbers, never names.')}</p>`;
  return `
    <div class="section-head"><h3>${t('👥 People on HoldOn')}</h3><span class="muted small-text" data-on-when></span></div>
    ${stats}${graph}${note}`;
}

/** The card's HTML, with the numbers kept on this device (filled in fresh by wireOnlineCard). */
export function onlineCard() {
  if (!cloud()) return '';
  return `<div class="card" data-online-card>${inner(readJson(NUM_KEY, null), '')}</div>`;
}

function problemText(e) {
  const code = e && e.code;
  if (code === 'permission-denied') return t("Not switched on yet: the safety rule for who's online is not published yet.");
  if (code === 'unavailable' || !navigator.onLine) return t('No internet right now. These are the last numbers.');
  return t('Could not count right now. Try again later.');
}

function wireTips(card, days) {
  const svg = card.querySelector('.on-svg');
  const tip = card.querySelector('.wg-tip');
  if (!svg || !tip) return;
  const show = (ev) => {
    const r = svg.getBoundingClientRect();
    const vx = ((ev.clientX - r.left) / r.width) * W;
    const i = Math.min(days.length - 1, Math.max(0, Math.floor((vx - PAD.l) / ((W - PAD.l - PAD.r) / days.length))));
    const d = days[i];
    tip.textContent = `${longDay(d.day)}: ${tn(d.n || 0, '{n} person', '{n} people')}`;
    tip.hidden = false;
    tip.style.left = `${Math.min(Math.max(((PAD.l + (i + 0.5) * ((W - PAD.l - PAD.r) / days.length)) / W) * 100, 20), 80)}%`;
  };
  svg.addEventListener('pointermove', show);
  svg.addEventListener('pointerdown', show);
  svg.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') tip.hidden = true; });
}

/** Fills in fresh numbers (counted again at most every 5 minutes). */
export function wireOnlineCard(root) {
  const card = root.querySelector('[data-online-card]');
  if (!card) return;
  const kept = readJson(NUM_KEY, null);
  if (kept && kept.days) wireTips(card, kept.days);
  const when = (at) => {
    const el = card.querySelector('[data-on-when]');
    if (el && at) el.textContent = new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  };
  when(kept && kept.at);
  const showProblem = (text) => {
    card.innerHTML = inner(kept, text);
    when(kept && kept.at);
    if (kept && kept.days) wireTips(card, kept.days);
  };
  if (kept && Date.now() - kept.at < FRESH_MS) return;
  // it did not work a moment ago: don't try again on every redraw of the screen
  if (lastProblem && Date.now() - lastProblem.at < FRESH_MS) { showProblem(lastProblem.text); return; }
  getNumbers().then((nums) => {
    lastProblem = null;
    if (!card.isConnected) return;
    card.innerHTML = inner(nums, '');
    when(nums.at);
    wireTips(card, nums.days);
  }, (e) => {
    console.warn("Who's online: could not count", e && e.code);
    lastProblem = { at: Date.now(), text: problemText(e) };
    if (card.isConnected) showProblem(lastProblem.text);
  });
}

let lastProblem = null;
