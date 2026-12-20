// "The wheel": spin for a random challenge. Your own options. "I want it!" spins it to beat an urge.
import { getState, update, DEFAULT_WHEEL } from './store.js';
import { esc, toast, confirmBox } from './ui.js';
import { GOALS, GOAL_WHEEL } from './profile.js';
import { markTrained } from './streak.js';
import { t, tData, sameName } from './i18n.js';

const COLORS = ['#a78bfa', '#3ddc84', '#ff9d4d', '#5cc8ff', '#ff5d6c', '#ffd166', '#f472b6', '#2dd4bf'];
const MAX_OPTIONS = 16;
const MIN_OPTIONS = 2;
const SPIN_MS = 4200;

let rotation = 0;        // current angle of the wheel (radians)
let spinning = false;
let result = null;       // { text, urge }
let pendingUrge = false; // set when opened with the "I want it!" button

export function isSpinning() { return spinning; }

function colorFor(i, n) {
  // avoid the same colour next to each other where the wheel joins up
  let c = COLORS[i % COLORS.length];
  if (i === n - 1 && n % COLORS.length === 1 && n > 1) c = COLORS[(i + 1) % COLORS.length];
  return c;
}

function draw(canvas, options) {
  const dpr = window.devicePixelRatio || 1;
  const size = canvas.clientWidth || 300;
  if (canvas.width !== Math.round(size * dpr)) {
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const r = size / 2;
  const seg = (Math.PI * 2) / options.length;
  ctx.clearRect(0, 0, size, size);
  options.forEach((saved, i) => {
    const text = tData(saved);
    const a0 = rotation + i * seg;
    ctx.beginPath();
    ctx.moveTo(r, r);
    ctx.arc(r, r, r - 4, a0, a0 + seg);
    ctx.closePath();
    ctx.fillStyle = colorFor(i, options.length);
    ctx.fill();
    ctx.strokeStyle = '#0f1115';
    ctx.lineWidth = 2;
    ctx.stroke();
    // text along the middle of the slice
    ctx.save();
    ctx.translate(r, r);
    ctx.rotate(a0 + seg / 2);
    ctx.fillStyle = '#14101f';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const maxW = r * 0.64; // keeps the text clear of the middle circle
    // long text: first make it smaller, only cut it when it's still too long
    let fontSize = Math.max(10, Math.min(15, size / 22));
    ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
    while (ctx.measureText(text).width > maxW && fontSize > 9) {
      fontSize -= 0.5;
      ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
    }
    let label = text;
    while (ctx.measureText(label).width > maxW && label.length > 3) label = label.slice(0, -2) + '…';
    ctx.fillText(label, r - 12, 0);
    ctx.restore();
  });
  // outer rim
  ctx.beginPath();
  ctx.arc(r, r, r - 3, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.stroke();
}

export function render(root, sub) {
  const s = getState();
  const options = s.wheel.options;
  if (sub === 'urge') {
    pendingUrge = true;
    result = null;
    history.replaceState(null, '', '#wheel'); // so reloading doesn't spin again
  }
  const urgeNow = pendingUrge || (result && result.urge);
  // challenges that fit your goal and are not on the wheel yet
  const goal = GOALS[s.profile.goal] ? s.profile.goal : null;
  const onWheel = (text) => options.some((o) => sameName(o, text));
  const ideas = goal ? GOAL_WHEEL[goal].filter((x) => !onWheel(x)) : [];
  const full = options.length >= MAX_OPTIONS;

  root.innerHTML = `
    <div class="hello">
      <h2>${t('The wheel')}</h2>
      <p>${t('Spin it and do what it says. Change the options below.')}</p>
    </div>
    ${urgeNow ? `<div class="banner">${t('🔥 Beat the urge! Instead of scrolling, do this:')}</div>` : ''}
    <div class="card purple">
      <div class="wheel-wrap">
        <div class="wheel-pointer"></div>
        <canvas aria-label="${esc(t('Challenge wheel with {n} options', { n: options.length }))}"></canvas>
        <div class="wheel-hub">🎡</div>
      </div>
      <div class="result" data-result>
        ${result ? resultHtml(result) : `<button class="btn purple wide" data-act="spin">${t('Spin!')}</button>`}
      </div>
    </div>
    <div class="card">
      <h3>${t('Wheel options ({n}/{max})', { n: options.length, max: MAX_OPTIONS })}</h3>
      <ul class="opt-list">
        ${options.map((o, i) => `
          <li><span class="dot" style="background:${colorFor(i, options.length)}"></span><span>${esc(tData(o))}</span>
          <button class="icon-btn" data-remove="${i}" aria-label="${esc(t('Remove {name}', { name: tData(o) }))}" ${options.length <= MIN_OPTIONS ? 'disabled' : ''}>✕</button></li>`).join('')}
      </ul>
      <form class="row" data-form="add">
        <input type="text" maxlength="40" placeholder="${esc(t('New option, e.g. 25 jumping jacks'))}" aria-label="${esc(t('New wheel option'))}" ${options.length >= MAX_OPTIONS ? 'disabled' : ''}>
        <button class="btn purple" ${options.length >= MAX_OPTIONS ? 'disabled' : ''}>${t('Add')}</button>
      </form>
      ${ideas.length ? `
        <div>
          <div class="muted small-text" style="margin-bottom:6px">${t('Ideas for your goal ({goal}). Tap to add:', { goal: `${GOALS[goal].icon} ${esc(t(GOALS[goal].label))}` })}</div>
          <div class="chips">
            ${ideas.map((x) => `<button class="chip" data-idea="${esc(x)}" ${full ? 'disabled' : ''}>+ ${esc(tData(x))}</button>`).join('')}
          </div>
        </div>` : ''}
      <button class="btn small ghost" data-act="defaults" style="justify-self:start">${t('Go back to the first options')}</button>
    </div>`;

  const canvas = root.querySelector('canvas');
  draw(canvas, options);
  bindResult(root, canvas);

  root.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.remove);
    update((st) => {
      if (st.wheel.options.length > MIN_OPTIONS) st.wheel.options.splice(i, 1);
    });
  }));
  root.querySelector('[data-form="add"]').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = e.target.querySelector('input').value.trim();
    if (!text) return;
    if (getState().wheel.options.some((o) => sameName(o, text))) { toast(t("That's already on the wheel.")); return; }
    update((st) => { if (st.wheel.options.length < MAX_OPTIONS) st.wheel.options.push(text); });
  });
  root.querySelectorAll('[data-idea]').forEach((b) => b.addEventListener('click', () => {
    const text = b.dataset.idea;
    update((st) => {
      if (st.wheel.options.length < MAX_OPTIONS && !st.wheel.options.some((o) => sameName(o, text))) {
        st.wheel.options.push(text);
      }
    });
    toast(t('Added to the wheel: {name}', { name: tData(text) }));
  }));
  root.querySelector('[data-act="defaults"]').addEventListener('click', async () => {
    if (await confirmBox(t('Go back to the first options?'), t('Your own options will be removed from the wheel.'), t('Yes'), 'purple')) {
      update((st) => { st.wheel.options = [...DEFAULT_WHEEL]; });
    }
  });

  if (pendingUrge) setTimeout(() => spin(root, canvas), 450);
}

function resultHtml(r) {
  return `
    <div class="muted">${t('The wheel says:')}</div>
    <div class="what">${esc(tData(r.text))}</div>
    <div class="actions" style="justify-content:center">
      <button class="btn green" data-act="done">${t('Done it ✓')}</button>
      <button class="btn ghost" data-act="spin">${t('Spin again')}</button>
    </div>`;
}

function bindResult(root, canvas) {
  const box = root.querySelector('[data-result]');
  box.querySelectorAll('[data-act="spin"]').forEach((b) => b.addEventListener('click', () => spin(root, canvas)));
  const done = box.querySelector('[data-act="done"]');
  if (done) done.addEventListener('click', () => {
    const wasUrge = result && result.urge;
    result = null;
    update((st) => {
      st.stats.challengesDone += 1;
      if (wasUrge) st.stats.urgesBeaten += 1;
      markTrained(st);
      // for the week summary: when, and whether it beat an urge
      if (!Array.isArray(st.challengeLog)) st.challengeLog = [];
      st.challengeLog.push({ at: Date.now(), urge: !!wasUrge });
      if (st.challengeLog.length > 400) st.challengeLog = st.challengeLog.slice(-400);
    });
    toast(wasUrge ? t('Urge beaten! 🔥 That made you stronger.') : t('Challenge done! 🎉'));
  });
}

function spin(root, canvas) {
  if (spinning) return;
  const options = getState().wheel.options;
  const n = options.length;
  const seg = (Math.PI * 2) / n;
  const pick = Math.floor(Math.random() * n);
  const urge = pendingUrge || !!(result && result.urge);
  pendingUrge = false;
  result = null;
  // the pointer is at the top (-90°); land in the middle part of the picked slice
  const jitter = (Math.random() - 0.5) * seg * 0.6;
  const target = -Math.PI / 2 - (pick + 0.5) * seg + jitter;
  const TAU = Math.PI * 2;
  const extra = ((target - rotation) % TAU + TAU) % TAU;
  const start = rotation;
  const end = rotation + 5 * TAU + extra;
  const box = root.querySelector('[data-result]');
  box.innerHTML = `<div class="muted">${t('Spinning…')}</div>`;
  spinning = true;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ms = reduce ? 300 : SPIN_MS;
  const t0 = performance.now();
  const frame = (t) => {
    const p = Math.min(1, (t - t0) / ms);
    const eased = 1 - Math.pow(1 - p, 4);
    rotation = start + (end - start) * eased;
    if (canvas.isConnected) draw(canvas, options);
    if (p < 1) { requestAnimationFrame(frame); return; }
    rotation = end % TAU;
    spinning = false;
    result = { text: options[pick], urge };
    if (box.isConnected) {
      box.innerHTML = resultHtml(result);
      bindResult(root, canvas);
    }
    if (navigator.vibrate) navigator.vibrate(30);
  };
  requestAnimationFrame(frame);
}
