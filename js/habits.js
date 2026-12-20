// "Quit a habit": a clock of how long you've held on, "I slipped", best record.
import { getState, update, uid } from './store.js';
import { esc, ring, formatDuration, toast, confirmBox, DAY } from './ui.js';
import { t, tn, tData, sameName, inSentence } from './i18n.js';

// The names are saved in English and shown in your language (see i18n.js)
export const HABIT_PRESETS = [
  { name: 'Social media', icon: '📱' },
  { name: 'Gaming', icon: '🎮' },
  { name: 'Sugar', icon: '🍬' },
  { name: 'Energy drinks', icon: '⚡' },
  { name: 'Phone in bed', icon: '🛏️' },
  { name: 'Smoking', icon: '🚬' },
];

// Day goals the ring fills up towards: 1 day, 3 days, 1 week ...
const MILESTONES = [1, 3, 7, 14, 30, 60, 90, 180, 365];

export function nextMilestone(days) {
  const m = MILESTONES.find((x) => x > days);
  return m ?? Math.ceil((days + 1) / 365) * 365;
}

export function habitRing(h, now, size = 72) {
  const elapsed = now - h.startedAt;
  const days = Math.floor(elapsed / DAY);
  const goal = nextMilestone(days);
  return ring(elapsed / (goal * DAY), {
    size,
    stroke: size > 80 ? 10 : 8,
    color: 'var(--green)',
    big: days,
    small: tn(goal, 'of {n} day', 'of {n} days'),
    cls: size > 80 ? 'big' : '',
  });
}

/** Small card for the home screen. */
export function habitMini(h, now) {
  return `
    <a class="item" href="#quit" style="text-decoration:none">
      ${habitRing(h, now, 64)}
      <div class="item-main">
        <div class="item-title">${esc(h.icon)} ${esc(tData(h.name))}</div>
        <div class="clock green-text" data-since="${h.startedAt}">${formatDuration(now - h.startedAt)}</div>
        <div class="muted small-text">${t('without it')}</div>
      </div>
    </a>`;
}

function habitCard(h, now) {
  const best = Math.max(h.best || 0, now - h.startedAt);
  const name = tData(h.name);
  return `
    <div class="card green" data-id="${h.id}">
      <div class="item">
        ${habitRing(h, now, 96)}
        <div class="item-main">
          <div class="item-title">${esc(h.icon)} ${esc(name)}</div>
          <div class="clock green-text" data-since="${h.startedAt}">${formatDuration(now - h.startedAt)}</div>
          <div class="muted small-text">${esc(t('without {name}', { name: inSentence(name) }))}</div>
          <div class="muted small-text">${t('🏆 Best: {best} · Slips: {slips}', { best: formatDuration(best), slips: h.slips.length })}</div>
        </div>
      </div>
      <div class="actions">
        <button class="btn small red" data-act="slip">${t('I slipped')}</button>
        <button class="icon-btn" data-act="remove" aria-label="${esc(t('Remove {name}', { name }))}" title="${t('Remove')}">🗑️</button>
      </div>
    </div>`;
}

export function render(root) {
  const s = getState();
  const now = Date.now();
  const taken = (name) => s.habits.some((h) => sameName(h.name, name));
  root.innerHTML = `
    <div class="hello">
      <h2>${t('Quit a habit')}</h2>
      <p>${t("The clock shows how long you've held on. Keep it going!")}</p>
    </div>
    <button class="urge" data-act="urge">
      <span class="big-emoji">🔥</span>
      <span><b>${t('I want it!')}</b><span>${t('Got the urge? Spin the wheel and do an exercise instead.')}</span></span>
    </button>
    ${s.habits.map((h) => habitCard(h, now)).join('') || `<p class="empty">${t('No habits yet. Pick one below to start your clock.')}</p>`}
    <div class="card">
      <h3>${t('Add a habit to quit')}</h3>
      <div class="chips">
        ${HABIT_PRESETS.filter((p) => !taken(p.name))
          .map((p) => `<button class="chip" data-preset="${esc(p.name)}">${p.icon} ${esc(tData(p.name))}</button>`).join('')}
      </div>
      <form class="row" data-form="custom">
        <input type="text" maxlength="30" placeholder="${esc(t('Or type your own…'))}" aria-label="${esc(t('Your own habit'))}">
        <button class="btn green">${t('Add')}</button>
      </form>
    </div>
    <p class="login-note" style="text-align:center">${t('HoldOn is not a doctor. For serious addiction, talk to a doctor or an adult you trust.')}</p>`;

  root.querySelector('[data-act="urge"]').addEventListener('click', () => { location.hash = '#wheel/urge'; });

  root.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
    const p = HABIT_PRESETS.find((x) => x.name === b.dataset.preset);
    addHabit(p.name, p.icon);
  }));

  root.querySelector('[data-form="custom"]').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = e.target.querySelector('input').value.trim();
    if (!name) return;
    if (taken(name)) { toast(t('You already have that one.')); return; }
    // typed the name of a ready-made one? Save it the ready-made way (so it shows in both languages)
    const preset = HABIT_PRESETS.find((p) => sameName(p.name, name));
    if (preset) addHabit(preset.name, preset.icon);
    else addHabit(name, '⭐');
  });

  root.querySelectorAll('.card[data-id]').forEach((card) => {
    const id = card.dataset.id;
    card.querySelector('[data-act="slip"]').addEventListener('click', () => slip(id));
    card.querySelector('[data-act="remove"]').addEventListener('click', () => removeHabit(id));
  });
}

function addHabit(name, icon) {
  const now = Date.now();
  update((s) => {
    s.habits.push({ id: uid(), name, icon, startedAt: now, best: 0, slips: [], createdAt: now });
  });
  toast(t('Clock started: no more {name}. You can do it! 💪', { name: inSentence(tData(name)) }));
}

async function slip(id) {
  const h = getState().habits.find((x) => x.id === id);
  if (!h) return;
  const ok = await confirmBox(
    t('Start the clock again?'),
    t('It happens. Your best record ({best}) is kept. Be honest, then try again.', { best: formatDuration(Math.max(h.best || 0, Date.now() - h.startedAt)) }),
    t('Yes, start again'),
  );
  if (!ok) return;
  update((s) => {
    const x = s.habits.find((y) => y.id === id);
    const now = Date.now();
    x.best = Math.max(x.best || 0, now - x.startedAt);
    x.slips.push(now);
    x.startedAt = now;
  });
  toast(t('New start. Every minute counts. 🌱'));
}

async function removeHabit(id) {
  const h = getState().habits.find((x) => x.id === id);
  if (!h) return;
  const ok = await confirmBox(t('Remove this habit?'), esc(t('"{name}" and its clock will be deleted.', { name: tData(h.name) })), t('Remove'));
  if (!ok) return;
  update((s) => { s.habits = s.habits.filter((x) => x.id !== id); });
}
