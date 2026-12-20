// Rest timer: a countdown between sets (30, 60 or 90 seconds).
// It shows as a small bar above the bottom menu, so it keeps going when you change screens.
// When the time is up, the phone vibrates and beeps.
import { toast } from './ui.js';
import { t, inSentence } from './i18n.js';

export const REST_CHOICES = [30, 60, 90];
const KEY = 'holdon.rest'; // { end, total, label } so a reload keeps the timer

let timer = null;
let state = null;
let audio = null;
let bar = null;

function fmt(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function save() {
  try {
    if (state) localStorage.setItem(KEY, JSON.stringify(state));
    else localStorage.removeItem(KEY);
  } catch { /* private mode: the timer just isn't kept on reload */ }
}

function getBar() {
  if (bar) return bar;
  bar = document.createElement('div');
  bar.className = 'rest-bar';
  bar.setAttribute('role', 'timer');
  bar.innerHTML = `
    <div class="rest-fill"></div>
    <div class="rest-row">
      <span class="rest-label"></span>
      <b class="rest-time"></b>
      <button class="btn small ghost" data-rest="more" aria-label="${t('Add 15 seconds')}">${t('+15 s')}</button>
      <button class="btn small ghost" data-rest="stop">${t('Skip')}</button>
    </div>`;
  bar.querySelector('[data-rest="more"]').addEventListener('click', () => {
    if (!state) return;
    state.end += 15000;
    state.total += 15;
    save();
    tick();
  });
  bar.querySelector('[data-rest="stop"]').addEventListener('click', () => stopRest());
  document.body.appendChild(bar);
  return bar;
}

/** Make the sound player. Must be called from a tap, or phones won't allow sound. */
function unlockAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audio) audio = new AC();
    if (audio.state === 'suspended') audio.resume();
  } catch { audio = null; }
}

function beep() {
  if (!audio) return;
  try {
    const t0 = audio.currentTime + 0.05;
    [0, 0.25, 0.5].forEach((d, i) => {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = 'sine';
      o.frequency.value = i === 2 ? 1175 : 880;
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + (i === 2 ? 0.4 : 0.18));
      o.connect(g).connect(audio.destination);
      o.start(t0 + d);
      o.stop(t0 + d + 0.45);
    });
  } catch { /* no sound, the vibration and message still come */ }
}

function tick() {
  if (!state) return;
  const left = (state.end - Date.now()) / 1000;
  const b = getBar();
  if (left <= 0) { finish(); return; }
  b.querySelector('.rest-label').textContent = `⏱️ ${t('Rest')}${state.label ? ` · ${state.label}` : ''}`;
  b.querySelector('.rest-time').textContent = fmt(left);
  b.querySelector('.rest-fill').style.transform = `scaleX(${Math.min(1, Math.max(0, 1 - left / state.total))})`;
}

function finish() {
  const label = state?.label;
  clearInterval(timer);
  timer = null;
  state = null;
  save();
  beep();
  try { navigator.vibrate?.([300, 150, 300, 150, 600]); } catch { /* not all devices */ }
  const b = getBar();
  b.classList.add('done');
  b.querySelector('.rest-label').textContent = t('✅ Rest is over');
  b.querySelector('.rest-time').textContent = t('Go! 💪');
  b.querySelector('.rest-fill').style.transform = 'scaleX(1)';
  toast(label ? t('Rest is over! Time for the next set of {name}. 💪', { name: inSentence(label) }) : t('Rest is over! Time for the next set. 💪'));
  setTimeout(() => { if (!state) hide(); }, 4000);
}

function hide() {
  document.body.classList.remove('resting');
  if (bar) bar.classList.remove('show', 'done');
}

/** Start (or restart) a rest. label = the exercise name, shown on the bar. */
export function startRest(seconds, label = '') {
  unlockAudio();
  state = { end: Date.now() + seconds * 1000, total: seconds, label: String(label).slice(0, 30) };
  save();
  run();
}

function run() {
  const b = getBar();
  b.classList.remove('done');
  b.classList.add('show');
  document.body.classList.add('resting');
  clearInterval(timer);
  timer = setInterval(tick, 250);
  tick();
}

export function stopRest() {
  clearInterval(timer);
  timer = null;
  state = null;
  save();
  hide();
}

/** Buttons for an exercise card. */
export function restButtons() {
  return `
    <div class="rest-pick">
      <span class="muted small-text">⏱️ ${t('Rest:')}</span>
      ${REST_CHOICES.map((s) => `<button class="chip" data-rest-start="${s}">${t('{s} s', { s })}</button>`).join('')}
    </div>`;
}

/** Hook up the buttons from restButtons() inside root. */
export function wireRestButtons(root, label) {
  root.querySelectorAll('[data-rest-start]').forEach((b) => b.addEventListener('click', () => {
    startRest(Number(b.dataset.restStart), label);
  }));
}

// Pick up a timer that was running before a reload; catch up when the app comes back.
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (saved && saved.end > Date.now() && saved.total > 0) {
    state = saved;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
    else run();
  } else localStorage.removeItem(KEY);
} catch { /* ignore */ }
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
// a first tap anywhere also wakes the sound player (for a timer kept from before a reload)
document.addEventListener('pointerdown', () => { if (state) unlockAudio(); }, { capture: true });
