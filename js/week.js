// Week summary on Home: what you did last week (Monday to Sunday).
// It shows from Monday, all week, until you close it with ✕ (then it comes back next Monday).
// It is not shown in your very first week, or when last week has nothing to show.
import { update } from './store.js';
import { esc } from './ui.js';
import { t, tn, tData, locale } from './i18n.js';
import { dayKey, startOfDay, addDays, streakInfo } from './streak.js';

const short = (time) => new Date(time).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });

/** The numbers for last week. Exported so they can be tested. */
export function weekInfo(s, now = Date.now()) {
  const today = startOfDay(now);
  const thisMonday = addDays(today, -((new Date(today).getDay() + 6) % 7));
  const from = addDays(thisMonday, -7);      // last week's Monday
  const before = addDays(thisMonday, -14);   // the Monday of the week before
  const inWeek = (time, a, b) => time >= a && time < b;
  const { trained, clean } = streakInfo(s, now);

  const days = [];
  for (let d = from; d < thisMonday; d = addDays(d, 1)) days.push(d);
  const prevDays = [];
  for (let d = before; d < from; d = addDays(d, 1)) prevDays.push(d);

  const trainedDays = days.filter((d) => trained.has(dayKey(d))).length;
  const trainedBefore = prevDays.filter((d) => trained.has(dayKey(d))).length;
  const cleanDays = s.habits.length ? days.filter((d) => clean(d)).length : null;

  let sets = 0;
  let reps = 0;
  const bests = [];
  s.exercises.forEach((x) => {
    const week = x.log.filter((l) => inWeek(l.at, from, thisMonday));
    if (!week.length) return;
    sets += week.length;
    reps += week.reduce((a, l) => a + l.reps, 0);
    const best = Math.max(...week.map((l) => l.reps));
    const earlier = x.log.filter((l) => l.at < from).map((l) => l.reps);
    const bestBefore = earlier.length ? Math.max(...earlier) : null;
    bests.push({ name: x.name, icon: x.icon, best, up: bestBefore == null ? null : best - bestBefore });
  });

  const challenges = (s.challengeLog || []).filter((c) => inWeek(c.at, from, thisMonday));
  const urges = challenges.filter((c) => c.urge).length;

  // only from your second week on: something must have been there before this week
  const startedBefore = [
    ...s.habits.map((h) => h.createdAt || h.startedAt),
    ...s.exercises.map((x) => x.createdAt),
  ].some((time) => time && time < thisMonday) || (s.activeDays || []).some((k) => k < dayKey(thisMonday));

  return {
    week: dayKey(thisMonday), from, to: addDays(thisMonday, -1),
    trainedDays, trainedBefore, cleanDays, sets, reps, bests,
    challenges: challenges.length, urges, startedBefore,
    empty: !trainedDays && !cleanDays && !sets && !challenges.length,
  };
}

export function weekCard(s, now = Date.now()) {
  const w = weekInfo(s, now);
  if (!w.startedBefore || s.weekSeen === w.week || (w.empty && !s.habits.length)) return '';

  const tiles = [
    `<div class="on-stat"><b class="orange-text">${w.trainedDays}</b><span>${tn(w.trainedDays, 'day trained', 'days trained')}</span></div>`,
    w.cleanDays != null ? `<div class="on-stat"><b class="green-text">${w.cleanDays}</b><span>${tn(w.cleanDays, 'day with no slips', 'days with no slips')}</span></div>` : '',
    `<div class="on-stat"><b class="purple-text">${w.challenges}</b><span>${tn(w.challenges, 'challenge', 'challenges')}</span></div>`,
  ].filter(Boolean);

  const lines = [];
  if (w.sets) lines.push(`💪 ${tn(w.sets, '{n} set saved', '{n} sets saved')}, ${tn(w.reps, '{n} rep in total', '{n} reps in total')}.`);
  w.bests.forEach((b) => {
    const name = esc(tData(b.name));
    if (b.up > 0) lines.push(`${b.icon || '💪'} ${t('{name}: best set {n}, that is {up} more than before! 🎉', { name, n: b.best, up: b.up })}`);
    else lines.push(`${b.icon || '💪'} ${t('{name}: best set {n}', { name, n: b.best })}`);
  });
  if (w.urges) lines.push(`🛡️ ${tn(w.urges, '{n} urge beaten', '{n} urges beaten')}`);

  const diff = w.trainedDays - w.trainedBefore;
  let compare = '';
  if (w.trainedDays || w.trainedBefore) {
    if (diff > 0) compare = tn(diff, 'You trained {n} more day than the week before.', 'You trained {n} more days than the week before.');
    else if (diff < 0) compare = tn(-diff, '{n} day less than the week before. This week is a new chance.', '{n} days less than the week before. This week is a new chance.');
    else compare = t('As many training days as the week before.');
  }
  const cheer = w.empty ? t('New week, new start. Even one set counts. 🌱') : t('Good work! Keep it going this week. 💪');

  return `
    <div class="card week-card" data-week-card>
      <div class="section-head">
        <h3>${t('📋 Your week')} <span class="muted small-text">${esc(short(w.from))} – ${esc(short(w.to))}</span></h3>
        <button class="icon-btn" data-act="week-close" aria-label="${esc(t('Close the week summary'))}">✕</button>
      </div>
      <div class="on-stats" style="grid-template-columns: repeat(${tiles.length}, 1fr)">${tiles.join('')}</div>
      ${lines.length ? `<ul class="week-lines">${lines.map((l) => `<li>${l}</li>`).join('')}</ul>` : ''}
      ${compare ? `<p class="muted small-text">${compare}</p>` : ''}
      <p><b>${cheer}</b></p>
    </div>`;
}

export function wireWeekCard(root, s, now = Date.now()) {
  const b = root.querySelector('[data-act="week-close"]');
  if (!b) return;
  const week = weekInfo(s, now).week;
  b.addEventListener('click', () => update((st) => { st.weekSeen = week; }));
}
