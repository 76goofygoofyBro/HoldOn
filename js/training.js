// "Training": pick an exercise and a goal (e.g. 12 pull-ups), save your best set, follow a weekly plan.
import { getState, update, uid } from './store.js';
import { esc, ring, toast, modal, confirmBox, formatDate, DAY } from './ui.js';
import { counterFor, cameraSetting, startCamera } from './camera.js';
import { GOALS, GOAL_EXERCISES } from './profile.js';
import { restButtons, wireRestButtons } from './rest.js';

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
  let t = base;
  while (t < ex.goal && weeks.length < 12) {
    t = Math.min(ex.goal, t + step);
    weeks.push(t);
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
    small: 'best',
    cls: size > 80 ? 'big' : '',
  });
}

export function exerciseMini(ex) {
  const plan = weeklyPlan(ex);
  return `
    <a class="item" href="#train" style="text-decoration:none">
      ${exerciseRing(ex, 64)}
      <div class="item-main">
        <div class="item-title">${esc(ex.icon)} ${esc(ex.name)}</div>
        <div class="orange-text small-text">${plan.length ? `This week: aim for ${plan[0]}` : 'Goal reached! 🎉'}</div>
      </div>
    </a>`;
}

function exerciseCard(ex) {
  const plan = weeklyPlan(ex);
  const best = bestEver(ex);
  const recent = [...ex.log].sort((a, b) => b.at - a.at).slice(0, 5);
  const tip = best === 0 && /pull/i.test(ex.name)
    ? "Can't do one yet? Jump up and lower yourself slowly (3–5 seconds). That builds the strength."
    : 'Do 3 sets with a rest between them. Save your best set.';
  return `
    <div class="card orange" data-id="${ex.id}">
      <div class="item">
        ${exerciseRing(ex, 96)}
        <div class="item-main">
          <div class="item-title">${esc(ex.icon)} ${esc(ex.name)}</div>
          <div class="muted small-text">Goal: ${ex.goal} in one set</div>
          <div class="orange-text">${plan.length ? `This week: aim for <b>${plan[0]}</b>` : 'Goal reached! 🎉'}</div>
        </div>
      </div>
      ${plan.length ? `
        <div>
          <div class="muted small-text" style="margin-bottom:6px">Your plan, week by week:</div>
          <div class="chips">
            ${plan.map((t, i) => `<span class="plan-chip ${i === 0 ? 'now' : ''}">Week ${i + 1}: ${t}</span>`).join('')}
          </div>
        </div>` : ''}
      <p class="muted small-text">${tip}</p>
      <form class="row" data-form="log">
        <input type="number" min="0" max="1000" inputmode="numeric" required
          placeholder="Best set today (reps)" aria-label="Reps in your best set today">
        <button class="btn orange">Save</button>
      </form>
      ${counterFor(ex.name) && cameraSetting() !== 'never'
        ? '<button class="btn ghost wide" data-act="camera">📷 Count with the camera</button>' : ''}
      ${restButtons()}
      ${recent.length ? `
        <ul class="log">
          ${recent.map((e) => `<li><span>${formatDate(e.at)}</span><span><b>${e.reps}</b> reps
            <button class="icon-btn" data-del="${e.id}" aria-label="Delete this entry">✕</button></span></li>`).join('')}
        </ul>` : ''}
      <div class="actions">
        <button class="btn small ghost" data-act="goal">Change goal</button>
        <button class="icon-btn" data-act="remove" aria-label="Remove ${esc(ex.name)}" title="Remove">🗑️</button>
      </div>
    </div>`;
}

let chosenPreset = null;

export function render(root) {
  const s = getState();
  const taken = new Set(s.exercises.map((x) => x.name.toLowerCase()));
  // exercises that fit your goal come first, with a ⭐
  const goal = GOALS[s.profile.goal] ? s.profile.goal : null;
  const good = new Set(goal ? GOAL_EXERCISES[goal] : []);
  const presets = EXERCISE_PRESETS.filter((p) => !taken.has(p.name.toLowerCase()))
    .sort((a, b) => Number(good.has(b.name)) - Number(good.has(a.name)));
  if (chosenPreset && !presets.some((p) => p.name === chosenPreset)) chosenPreset = null;

  root.innerHTML = `
    <div class="hello">
      <h2>Training</h2>
      <p>Pick a goal, like 12 pull-ups. Save your best set, and go up a little every week.</p>
    </div>
    ${s.exercises.map(exerciseCard).join('') || '<p class="empty">No exercises yet. Add one below.</p>'}
    <div class="card">
      <h3>Add an exercise</h3>
      ${goal && presets.some((p) => good.has(p.name))
        ? `<p class="muted small-text">⭐ = good for your goal: ${GOALS[goal].icon} ${esc(GOALS[goal].label)}</p>` : ''}
      <div class="chips">
        ${presets.map((p) => `<button class="chip ${chosenPreset === p.name ? 'on' : ''}" data-preset="${esc(p.name)}">${good.has(p.name) ? '⭐ ' : ''}${p.icon} ${esc(p.name)}</button>`).join('')}
      </div>
      <form data-form="add" style="display:grid;gap:10px">
        <input type="text" data-field="name" maxlength="30" placeholder="Or type your own…" aria-label="Your own exercise">
        <div class="row">
          <label for="goal-input" class="muted" style="white-space:nowrap">Goal (reps):</label>
          <input id="goal-input" type="number" data-field="goal" min="1" max="1000" value="12" inputmode="numeric">
          <button class="btn orange">Add</button>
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
    const goal = Math.round(Number(root.querySelector('[data-field="goal"]').value));
    const name = typed || chosenPreset;
    if (!name) { toast('Pick an exercise or type one.'); return; }
    if (!(goal >= 1)) { toast('The goal must be 1 or more.'); return; }
    if (taken.has(name.toLowerCase())) { toast('You already have that one.'); return; }
    const icon = EXERCISE_PRESETS.find((p) => p.name === name)?.icon || '⭐';
    chosenPreset = null;
    update((st) => {
      st.exercises.push({ id: uid(), name, icon, goal, log: [], goalReachedAt: null, createdAt: Date.now() });
    });
    toast(`Added: ${name}, goal ${goal}. Let's go! 💪`);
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
      if (ex) startCamera(ex, (reps) => saveLog(id, reps)).catch((e) => { console.warn(e); toast('The camera could not start.'); });
    });
    wireRestButtons(card, getState().exercises.find((x) => x.id === id)?.name || '');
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
  else toast(`Saved: ${reps} reps. Nice work!`);
}

async function celebrate(id, name, goal) {
  const r = await modal({
    title: '🎉 You did it!',
    body: `<p>${goal} ${esc(name.toLowerCase())} in one set. That's your goal! Want a new, bigger goal?</p>`,
    buttons: [{ label: 'Not now', value: false }, { label: 'New goal', value: true, cls: 'orange' }],
  });
  if (r && r.value) changeGoal(id, goal + Math.max(2, Math.round(goal * 0.25)));
}

async function changeGoal(id, suggested) {
  const ex = getState().exercises.find((x) => x.id === id);
  if (!ex) return;
  const r = await modal({
    title: `New goal for ${esc(ex.name)}`,
    body: `<label>Reps in one set<input type="number" name="goal" min="1" max="1000" value="${suggested || ex.goal}" inputmode="numeric" style="margin-top:6px"></label>`,
    buttons: [{ label: 'Cancel', value: false }, { label: 'Save', value: true, cls: 'orange' }],
  });
  if (!r || !r.value) return;
  const goal = Math.round(Number(r.inputs.goal));
  if (!(goal >= 1)) { toast('The goal must be 1 or more.'); return; }
  update((st) => {
    const x = st.exercises.find((y) => y.id === id);
    x.goal = goal;
    x.goalReachedAt = bestEver(x) >= goal ? (x.goalReachedAt || Date.now()) : null;
  });
  toast(`New goal: ${goal}. 💪`);
}

async function removeExercise(id) {
  const ex = getState().exercises.find((x) => x.id === id);
  if (!ex) return;
  const ok = await confirmBox('Remove this exercise?', `"${esc(ex.name)}" and everything you saved for it will be deleted.`, 'Remove');
  if (!ok) return;
  update((s) => { s.exercises = s.exercises.filter((x) => x.id !== id); });
}
