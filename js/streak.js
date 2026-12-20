// Streak calendar on Home: the last 5 weeks.
// Orange day = you trained (saved a set, or did a wheel challenge). Green ✓ = no slips that day.
import { esc } from './ui.js';
import { t, tn, locale } from './i18n.js';

const WEEKS = 5;
// M T W T F S S in your language (5 Jan 2026 was a Monday)
const dayNames = () => [0, 1, 2, 3, 4, 5, 6].map((i) => new Date(2026, 0, 5 + i).toLocaleDateString(locale(), { weekday: 'narrow' }));
const monthName = (t0) => new Date(t0).toLocaleDateString(locale(), { month: 'short' }).replace('.', '');
const longDay = (t0) => new Date(t0).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'short' });

/** "2026-12-20" in the phone's own time zone. */
export function dayKey(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function startOfDay(t) {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function addDays(t, n) {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime(); // safe with summer/winter time
}

/** Remember that you trained today (used by the wheel's "Done"). Call inside update(). */
export function markTrained(st, t = Date.now()) {
  const k = dayKey(t);
  if (!Array.isArray(st.activeDays)) st.activeDays = [];
  if (!st.activeDays.includes(k)) st.activeDays.push(k);
  if (st.activeDays.length > 400) st.activeDays = st.activeDays.slice(-400);
}

function trainedDays(s) {
  const set = new Set(s.activeDays || []);
  s.exercises.forEach((x) => x.log.forEach((l) => set.add(dayKey(l.at))));
  return set;
}

/** For each day: is it clean (habits running and no slip)? */
function cleanTest(s) {
  const slips = new Set();
  s.habits.forEach((h) => (h.slips || []).forEach((t) => slips.add(dayKey(t))));
  const firstHabit = s.habits.reduce((m, h) => Math.min(m, h.createdAt || h.startedAt || Infinity), Infinity);
  const firstDay = Number.isFinite(firstHabit) ? startOfDay(firstHabit) : Infinity;
  return (dayStart) => dayStart >= firstDay && !slips.has(dayKey(dayStart));
}

/** Days in a row, ending today (or yesterday, if today isn't done yet). */
function inARow(test, today) {
  let t = test(today) ? today : addDays(today, -1);
  let n = 0;
  while (test(t) && n < 3660) { n += 1; t = addDays(t, -1); }
  return n;
}

export function streakInfo(s, now = Date.now()) {
  const trained = trainedDays(s);
  const clean = cleanTest(s);
  const today = startOfDay(now);
  return {
    trainedInARow: inARow((t) => trained.has(dayKey(t)), today),
    cleanInARow: s.habits.length ? inARow(clean, today) : 0,
    trained,
    clean,
    today,
  };
}

export function calendarCard(s, now = Date.now()) {
  const { trainedInARow, cleanInARow, trained, clean, today } = streakInfo(s, now);
  const weekday = (new Date(today).getDay() + 6) % 7; // Monday = 0
  const last = addDays(today, 6 - weekday);           // Sunday of this week
  const first = addDays(last, -(WEEKS * 7 - 1));
  const cells = [];
  let trainedCount = 0;
  let cleanCount = 0;
  for (let day = first, i = 0; i < WEEKS * 7; day = addDays(day, 1), i += 1) {
    const d = new Date(day);
    if (day > today) { cells.push(`<span class="cal-day future" aria-hidden="true">${d.getDate()}</span>`); continue; }
    const tr = trained.has(dayKey(day));
    const cl = clean(day);
    if (tr) trainedCount += 1;
    if (cl) cleanCount += 1;
    const said = [tr && t('trained'), cl && t('no slips')].filter(Boolean).join(', ') || t('nothing yet');
    const label = `${longDay(day)}: ${said}`;
    cells.push(`<span class="cal-day${tr ? ' trained' : ''}${cl ? ' clean' : ''}${day === today ? ' today' : ''}" title="${esc(label)}" aria-label="${esc(label)}">${d.getDate()}</span>`);
  }
  const m1 = monthName(first);
  const m2 = monthName(last);
  const lines = [];
  if (trainedInARow >= 1) lines.push(`<span class="orange-text">🔥 ${tn(trainedInARow, '<b>{n}</b> day in a row with training', '<b>{n}</b> days in a row with training')}</span>`);
  if (cleanInARow >= 1) lines.push(`<span class="green-text">✓ ${tn(cleanInARow, '<b>{n}</b> day in a row with no slips', '<b>{n}</b> days in a row with no slips')}</span>`);
  const empty = !trainedCount && !cleanCount;
  return `
    <div class="card">
      <div class="section-head"><h3>${t('📅 Your days')}</h3><span class="muted small-text">${m1 === m2 ? m1 : `${m1} – ${m2}`}</span></div>
      ${lines.length ? `<div class="streaks">${lines.join('')}</div>` : ''}
      <div class="cal" role="group" aria-label="${esc(t('The last {n} weeks', { n: WEEKS }))}">
        ${dayNames().map((n) => `<span class="cal-head" aria-hidden="true">${n}</span>`).join('')}
        ${cells.join('')}
      </div>
      <div class="cal-legend muted small-text">
        <span><i class="cal-key trained"></i> ${t('Trained')}</span>
        <span><i class="cal-key clean">✓</i> ${t('No slips')}</span>
      </div>
      ${empty ? `<p class="muted small-text">${t('Train, do a wheel challenge, or start a habit clock, and your days fill up here.')}</p>` : ''}
    </div>`;
}
