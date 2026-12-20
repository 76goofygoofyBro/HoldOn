// "Training": pick an exercise and a goal (e.g. 12 pull-ups), save your best set, follow a weekly plan.
import { getState, update, uid } from './store.js';
import { esc, ring, toast, modal, confirmBox, formatDate, DAY } from './ui.js';
import { counterFor, cameraSetting, startCamera } from './camera.js';
import { GOALS, GOAL_EXERCISES } from './profile.js';
import { restButtons, wireRestButtons } from './rest.js';
import { t, tData, sameName, inSentence } from './i18n.js';

// The names are saved in English and shown in your language (see i18n.js)
export const EXERCISE_PRESETS = [
  { name: 'Pull-ups', icon: '🧗' },
  { name: 'Push-ups', icon: '💪' },
  { name: 'Squats', icon: '🦵' },
  { name: 'Sit-ups', icon: '🔥' },
  { name: 'Dips', icon: '🏋️' },
  { name: 'Burpees', icon: '⚡' },
  { name: 'Jumping jacks', icon: '🤸' },
];

export function bestEver(ex) {
  return ex.log.reduce((m, e) => Math.max(m, e.reps), 0);
}

function bestThisWeek(ex, now) {
  return ex.log.filter((e) => now - e.at < 7 * DAY).reduce((m, e) => Math.max(m, e.reps), 0);
}

/** A little more each week until the goal. */
export function weeklyPlan(ex, now = Date.now()) {
  const base = bestThisWeek(ex, now) || bestEver(ex);
  const step = Math.max(1, Math.round(ex.goal * 0.1));
  const weeks = [];
  let n = base;
  while (n < ex.goal && weeks.length < 12) {
    n = Math.min(ex.goal, n + step);
    weeks.push(n);
  }
  return weeks; // weeks[0] = this week's target
}

export function exerciseRing(ex, size = 72) {
  const best = bestEver(ex);
  return ring(best / ex.goal, {
    size,
    stroke: size > 80 ? 10 : 8,
    color: 'var(--orange)',
    big: `${best}/${ex.goal}`,
    small: t('best'),
    cls: size > 80 ? 'big' : '',
  });
}

export function exerciseMini(ex) {
  const plan = weeklyPlan(ex);
  return `
    <a class="item" href="#train" style="text-decoration:none">
      ${exerciseRing(ex, 64)}
      <div class="item-main">
        <div class="item-title">${esc(ex.icon)} ${esc(tData(ex.name))}</div>
        <div class="orange-text small-text">${plan.length ? t('This week: aim for {n}', { n: plan[0] }) : t('Goal reached! 🎉')}</div>
      </div>
    </a>`;
}

function exerciseCard(ex) {
  const plan = weeklyPlan(ex);
  const best = bestEver(ex);
  const recent = [...ex.log].sort((a, b) => b.at - a.at).slice(0, 5);
  const name = tData(ex.name);
  const tip = best === 0 && counterFor(ex.name) === 'pullups'
    ? t("Can't do one yet? Jump up and lower yourself slowly (3–5 seconds). That builds the strength.")
    : t('Do 3 sets with a rest between them. Save your best set.');
  return `
    <div class="card orange" data-id="${ex.id}">
      <div class="item">
        ${exerciseRing(ex, 96)}
        <div class="item-main">
          <div class="item-title">${esc(ex.icon)} ${esc(name)}</div>
          <div class="muted small-text">${t('Goal: {n} in one set', { n: ex.goal })}</div>
          <div class="orange-text">${plan.length ? t('This week: aim for <b>{n}</b>', { n: plan[0] }) : t('Goal reached! 🎉')}</div>
        </div>
      </div>
      ${plan.length ? `
        <div>
          <div class="muted small-text" style="margin-bottom:6px">${t('Your plan, week by week:')}</div>
          <div class="chips">
            ${plan.map((n, i) => `<span class="plan-chip ${i === 0 ? 'now' : ''}">${t('Week {w}: {n}', { w: i + 1, n })}</span>`).join('')}
          </div>
        </div>` : ''}
      <p class="muted small-text">${tip}</p>
      <form class="row" data-form="log">
        <input type="number" min="0" max="1000" inputmode="numeric" required
          placeholder="${esc(t('Best set today (reps)'))}" aria-label="${esc(t('Reps in your best set today'))}">
        <button class="btn orange">${t('Save')}</button>
      </form>
      ${counterFor(ex.name) && cameraSetting() !== 'never'
        ? `<button class="btn ghost wide" data-act="camera">${t('📷 Count with the camera')}</button>` : ''}
      ${restButtons()}
      ${recent.length ? `
        <ul class="log">
          ${recent.map((e) => `<li><span>${formatDate(e.at)}</span><span>${t('<b>{n}</b> reps', { n: e.reps })}
            <button class="icon-btn" data-del="${e.id}" aria-label="${esc(t('Delete this entry'))}">✕</button></span></li>`).join('')}
        </ul>` : ''}
      <div class="actions">
        <button class="btn small ghost" data-act="goal">${t('Change goal')}</button>
        <button class="icon-btn" data-act="remove" aria-label="${esc(t('Remove {name}', { name }))}" title="${t('Remove')}">🗑️</button>
      </div>
    </div>`;
}

let chosenPreset = null;

export function render(root) {
  const s = getState();
  const taken = (name) => s.exercises.some((x) => sameName(x.name, name));
  // exercises that fit your goal come first, with a ⭐
  const goal = GOALS[s.profile.goal] ? s.profile.goal : null;
  const good = new Set(goal ? GOAL_EXERCISES[goal] : []);
  const presets = EXERCISE_PRESETS.filter((p) => !taken(p.name))
    .sort((a, b) => Number(good.has(b.name)) - Number(good.has(a.name)));
  if (chosenPreset && !presets.some((p) => p.name === chosenPreset)) chosenPreset = null;

  root.innerHTML = `
    <div class="hello">
      <h2>${t('Training')}</h2>
      <p>${t('Pick a goal, like 12 pull-ups. Save your best set, and go up a little every week.')}</p>
    </div>
    ${s.exercises.map(exerciseCard).join('') || `<p class="empty">${t('No exercises yet. Add one below.')}</p>`}
    <div class="card">
      <h3>${t('Add an exercise')}</h3>
      ${goal && presets.some((p) => good.has(p.name))
        ? `<p class="muted small-text">${t('⭐ = good for your goal: {goal}', { goal: `${GOALS[goal].icon} ${esc(t(GOALS[goal].label))}` })}</p>` : ''}
      <div class="chips">
        ${presets.map((p) => `<button class="chip ${chosenPreset === p.name ? 'on' : ''}" data-preset="${esc(p.name)}">${good.has(p.name) ? '⭐ ' : ''}${p.icon} ${esc(tData(p.name))}</button>`).join('')}
      </div>
      <form data-form="add" style="display:grid;gap:10px">
        <input type="text" data-field="name" maxlength="30" placeholder="${esc(t('Or type your own…'))}" aria-label="${esc(t('Your own exercise'))}">
        <div class="row">
          <label for="goal-input" class="muted" style="white-space:nowrap">${t('Goal (reps):')}</label>
          <input id="goal-input" type="number" data-field="goal" min="1" max="1000" value="12" inputmode="numeric">
          <button class="btn orange">${t('Add')}</button>
        </div>
      </form>
    </div>`;

  root.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
    chosenPreset = chosenPreset === b.dataset.preset ? null : b.dataset.preset;
    root.querySelectorAll('[data-preset]').forEach((c) => c.classList.toggle('on', c.dataset.preset === chosenPreset));
    if (chosenPreset) root.querySelector('[data-field="name"]').value = '';
  }));
  root.querySelector('[data-field="name"]').addEventListener('input', () => {
    chosenPreset = null;
    root.querySelectorAll('[data-preset]').forEach((c) => c.classList.remove('on'));
  });

  root.querySelector('[data-form="add"]').addEventListener('submit', (e) => {
    e.preventDefault();
    const typed = root.querySelector('[data-field="name"]').value.trim();
    const goalReps = Math.round(Number(root.querySelector('[data-field="goal"]').value));
    let name = typed || chosenPreset;
    if (!name) { toast(t('Pick an exercise or type one.')); return; }
    if (!(goalReps >= 1)) { toast(t('The goal must be 1 or more.')); return; }
    if (taken(name)) { toast(t('You already have that one.')); return; }
    // typed the name of a ready-made one? Save it the ready-made way (so it shows in both languages)
    const preset = EXERCISE_PRESETS.find((p) => sameName(p.name, name));
    if (preset) name = preset.name;
    const icon = preset?.icon || '⭐';
    chosenPreset = null;
    update((st) => {
      st.exercises.push({ id: uid(), name, icon, goal: goalReps, log: [], goalReachedAt: null, createdAt: Date.now() });
    });
    toast(t("Added: {name}, goal {goal}. Let's go! 💪", { name: tData(name), goal: goalReps }));
  });

  root.querySelectorAll('.card[data-id]').forEach((card) => {
    const id = card.dataset.id;
    card.querySelector('[data-form="log"]').addEventListener('submit', (e) => {
      e.preventDefault();
      const reps = Math.round(Number(e.target.querySelector('input').value));
      if (!(reps >= 0)) return;
      saveLog(id, reps);
    });
    card.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
      update((st) => {
        const ex = st.exercises.find((x) => x.id === id);
        ex.log = ex.log.filter((l) => l.id !== b.dataset.del);
      });
    }));
    const cam = card.querySelector('[data-act="camera"]');
    if (cam) cam.addEventListener('click', () => {
      const ex = getState().exercises.find((x) => x.id === id);
      if (ex) startCamera(ex, (reps) => saveLog(id, reps)).catch((err) => { console.warn(err); toast(t('The camera could not start.')); });
    });
    wireRestButtons(card, tData(getState().exercises.find((x) => x.id === id)?.name || ''));
    card.querySelector('[data-act="goal"]').addEventListener('click', () => changeGoal(id));
    card.querySelector('[data-act="remove"]').addEventListener('click', () => removeExercise(id));
  });
}

function saveLog(id, reps) {
  let reached = false;
  let ex;
  update((st) => {
    ex = st.exercises.find((x) => x.id === id);
    ex.log.push({ id: uid(), at: Date.now(), reps });
    if (reps >= ex.goal && !ex.goalReachedAt) {
      ex.goalReachedAt = Date.now();
      reached = true;
    }
  });
  if (reached) celebrate(id, ex.name, ex.goal);
  else toast(t('Saved: {n} reps. Nice work!', { n: reps }));
}

async function celebrate(id, name, goal) {
  const r = await modal({
    title: t('🎉 You did it!'),
    body: `<p>${esc(t("{goal} {name} in one set. That's your goal! Want a new, bigger goal?", { goal, name: inSentence(tData(name)) }))}</p>`,
    buttons: [{ label: t('Not now'), value: false }, { label: t('New goal'), value: true, cls: 'orange' }],
  });
  if (r && r.value) changeGoal(id, goal + Math.max(2, Math.round(goal * 0.25)));
}

async function changeGoal(id, suggested) {
  const ex = getState().exercises.find((x) => x.id === id);
  if (!ex) return;
  const r = await modal({
    title: esc(t('New goal for {name}', { name: tData(ex.name) })),
    body: `<label>${t('Reps in one set')}<input type="number" name="goal" min="1" max="1000" value="${suggested || ex.goal}" inputmode="numeric" style="margin-top:6px"></label>`,
    buttons: [{ label: t('Cancel'), value: false }, { label: t('Save'), value: true, cls: 'orange' }],
  });
  if (!r || !r.value) return;
  const goal = Math.round(Number(r.inputs.goal));
  if (!(goal >= 1)) { toast(t('The goal must be 1 or more.')); return; }
  update((st) => {
    const x = st.exercises.find((y) => y.id === id);
    x.goal = goal;
    x.goalReachedAt = bestEver(x) >= goal ? (x.goalReachedAt || Date.now()) : null;
  });
  toast(t('New goal: {n}. 💪', { n: goal }));
}

async function removeExercise(id) {
  const ex = getState().exercises.find((x) => x.id === id);
  if (!ex) return;
  const ok = await confirmBox(t('Remove this exercise?'), esc(t('"{name}" and everything you saved for it will be deleted.', { name: tData(ex.name) })), t('Remove'));
  if (!ok) return;
  update((s) => { s.exercises = s.exercises.filter((x) => x.id !== id); });
}
