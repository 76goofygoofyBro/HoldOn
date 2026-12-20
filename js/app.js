// Starts the app: login screen, the 4 tabs, home screen, badges, menu, install button.
import { getState, subscribe, update, clearProgress } from './store.js';
import { esc, toast, modal, confirmBox, formatDuration, DAY } from './ui.js';
import {
  cloudEnabled, watchUser, signInWithGoogle, signUpWithEmail, signInWithEmail, resetPassword,
  friendlyError, startLocal, signOut, cloudStatus, onCloudProblem, deleteAccount,
} from './auth.js';
import * as habits from './habits.js';
import * as training from './training.js';
import * as wheel from './wheel.js';
import { qrSvg } from './qr.js';
import { cameraSetting, setCameraSetting, CAMERA_SETTING_NAMES } from './camera.js';

const APP_URL = 'https://76goofygoofybro.github.io/HoldOn/';

// Raise this number with every update that goes online, so you can see on a phone which version it has.
const APP_VERSION = '0.3.1 (free)';
const HEALTH = 'HoldOn is not a doctor. For serious addiction, talk to a doctor or an adult you trust.';

const $login = document.getElementById('login');
const $app = document.getElementById('app');
const $view = document.getElementById('view');
const $menuBtn = document.getElementById('menu-btn');

let loggedIn = false;
let currentView = null;
let installPrompt = null;

/* ---------------- Badges ---------------- */

function longestClean(s, now) {
  return s.habits.reduce((m, h) => Math.max(m, h.best || 0, now - h.startedAt), 0);
}

const BADGES = [
  { id: 'start', e: '🌱', name: 'First step', test: (s) => s.habits.length > 0 || s.exercises.length > 0 },
  { id: 'day1', e: '⏳', name: '1 day clean', test: (s, now) => longestClean(s, now) >= DAY },
  { id: 'week1', e: '🔥', name: '1 week clean', test: (s, now) => longestClean(s, now) >= 7 * DAY },
  { id: 'month1', e: '👑', name: '1 month clean', test: (s, now) => longestClean(s, now) >= 30 * DAY },
  { id: 'firstlog', e: '💪', name: 'First workout', test: (s) => s.exercises.some((x) => x.log.length > 0) },
  { id: 'goal', e: '🏆', name: 'Goal reached', test: (s) => s.exercises.some((x) => x.goalReachedAt) },
  { id: 'urge1', e: '🛡️', name: 'Beat an urge', test: (s) => s.stats.urgesBeaten >= 1 },
  { id: 'urge10', e: '⚔️', name: 'Beat 10 urges', test: (s) => s.stats.urgesBeaten >= 10 },
  { id: 'spin10', e: '🎡', name: '10 challenges', test: (s) => s.stats.challengesDone >= 10 },
];

function checkBadges() {
  const s = getState();
  const now = Date.now();
  const fresh = BADGES.filter((b) => !s.badges[b.id] && b.test(s, now));
  if (!fresh.length) return;
  update((st) => { fresh.forEach((b) => { st.badges[b.id] = now; }); });
  fresh.forEach((b, i) => setTimeout(() => toast(`${b.e} New badge: ${b.name}!`), 600 + i * 900));
}

/* ---------------- Home ---------------- */

function renderHome(root) {
  const s = getState();
  const now = Date.now();
  const firstName = (s.user?.name || 'friend').split(' ')[0];
  root.innerHTML = `
    <div class="hello">
      <h2>Hi, ${esc(firstName)} 👋</h2>
      <p>Every minute you hold on makes you stronger.</p>
    </div>
    <button class="urge" data-act="urge">
      <span class="big-emoji">🔥</span>
      <span><b>I want it!</b><span>Got the urge? Spin the wheel and do an exercise instead.</span></span>
    </button>
    <div class="card green">
      <div class="section-head"><h3>⏳ Quit a habit</h3><a href="#quit">See all →</a></div>
      ${s.habits.map((h) => habits.habitMini(h, now)).join('')
        || '<div class="empty">Start a clock for a habit you want to quit.<br><a class="btn small green" href="#quit" style="margin-top:10px">Start a clock</a></div>'}
    </div>
    <div class="card orange">
      <div class="section-head"><h3>💪 Training</h3><a href="#train">See all →</a></div>
      ${s.exercises.map((x) => training.exerciseMini(x)).join('')
        || '<div class="empty">Pick a goal, like 12 pull-ups.<br><a class="btn small orange" href="#train" style="margin-top:10px">Add an exercise</a></div>'}
    </div>
    <div class="card">
      <div class="section-head"><h3>🏅 Badges</h3><span class="muted small-text">${Object.keys(s.badges).length}/${BADGES.length}</span></div>
      <div class="badges">
        ${BADGES.map((b) => `<div class="badge ${s.badges[b.id] ? '' : 'locked'}"><span class="be">${b.e}</span>${esc(b.name)}</div>`).join('')}
      </div>
    </div>
    ${installPrompt ? `
      <div class="card purple">
        <h3>📲 Put HoldOn on this device</h3>
        <p class="muted">It gets its own icon and opens like a normal app.</p>
        <button class="btn purple" data-act="install">Install app</button>
      </div>` : ''}`;
  root.querySelector('[data-act="urge"]').addEventListener('click', () => { location.hash = '#wheel/urge'; });
  const inst = root.querySelector('[data-act="install"]');
  if (inst) inst.addEventListener('click', install);
}

/* ---------------- Tabs ---------------- */

const VIEWS = { home: renderHome, quit: habits.render, train: training.render, wheel: wheel.render };

function parseHash() {
  const [name, sub] = location.hash.replace(/^#/, '').split('/');
  return { name: VIEWS[name] ? name : 'home', sub };
}

function renderView(fromNav = false) {
  if (!loggedIn) return;
  const { name, sub } = parseHash();
  VIEWS[name]($view, sub);
  document.querySelectorAll('.tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === name));
  if (fromNav && name !== currentView) window.scrollTo(0, 0);
  currentView = name;
  updateAvatar();
}

let rerenderWaiting = false;
function rerender() {
  // don't redraw the wheel while it spins
  if (wheel.isSpinning()) {
    if (!rerenderWaiting) {
      rerenderWaiting = true;
      setTimeout(() => { rerenderWaiting = false; rerender(); }, 400);
    }
    return;
  }
  renderView();
}

/* ---------------- Clocks tick every second ---------------- */

function tick() {
  const now = Date.now();
  document.querySelectorAll('[data-since]').forEach((el) => {
    el.textContent = formatDuration(now - Number(el.dataset.since));
  });
}

/* ---------------- Menu ---------------- */

function updateAvatar() {
  const u = getState().user;
  if (!u) return;
  if (u.photo) {
    $menuBtn.style.backgroundImage = `url("${u.photo.replace(/"/g, '')}")`;
    $menuBtn.textContent = '';
  } else {
    $menuBtn.style.backgroundImage = '';
    $menuBtn.textContent = (u.name || '?').trim().charAt(0).toUpperCase();
  }
}

async function openMenu() {
  const u = getState().user || {};
  const cloud = u.mode === 'cloud';
  const how = u.provider === 'google' ? 'Logged in with Google' : `Logged in as ${esc(u.email || 'email')}`;
  const saved = cloudStatus.state === 'ok'
    ? `<p class="small-text green-text">✓ Saved online at ${new Date(cloudStatus.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</p>`
    : cloudStatus.state === 'error'
      ? `<p class="small-text" style="color:var(--red)">✕ Online saving does not work right now${cloudStatus.code === 'permission-denied' ? ' (the safety rule is missing)' : ''}.</p>`
      : '';
  const r = await modal({
    title: esc(u.name || 'Menu'),
    body: `
      <p class="small-text">${cloud ? `${how}. Your progress is saved online.` : 'Your progress is saved on this device.'}</p>
      ${cloud ? saved : ''}
      <div class="menu-list">
        ${installPrompt ? '<button class="btn" data-pick="install">📲 Install app</button>' : ''}
        <button class="btn" data-pick="share">🔗 Share HoldOn (QR code)</button>
        <button class="btn" data-pick="rename">✏️ Change name</button>
        <button class="btn" data-pick="camera">📷 Camera: ${CAMERA_SETTING_NAMES[cameraSetting()]}</button>
        <button class="btn" data-pick="clear">🗑️ Delete all my progress</button>
        ${cloud ? '<button class="btn" data-pick="signout">🚪 Log out</button>' : ''}
        ${cloud ? '<button class="btn danger-text" data-pick="delete">❌ Delete my account</button>' : ''}
      </div>
      <p class="small-text">${HEALTH}</p>
      <p class="small-text"><a href="privacy.html">Privacy</a> · HoldOn ${APP_VERSION}</p>`,
    buttons: [{ label: 'Close', value: null }],
  });
  if (!r || !r.value) return;
  if (r.value === 'install') install();
  if (r.value === 'share') showShare();
  if (r.value === 'camera') {
    const now = cameraSetting();
    const pick = await modal({
      title: '📷 Camera',
      body: `
        <p>The camera can count your reps on the Train screen. The video stays on this phone and is never saved or sent.</p>
        <div class="menu-list">
          ${Object.entries(CAMERA_SETTING_NAMES).map(([k, label]) =>
            `<button class="btn ${k === now ? 'green' : ''}" data-pick="${k}">${k === now ? '✓ ' : ''}${label}</button>`).join('')}
        </div>
        <p class="small-text">This setting is for this device only.</p>`,
      buttons: [{ label: 'Close', value: null }],
    });
    if (pick && pick.value && pick.value !== now) {
      setCameraSetting(pick.value);
      toast(`Camera: ${CAMERA_SETTING_NAMES[pick.value]}`);
      rerender(); // show or hide the camera buttons
    }
  }
  if (r.value === 'rename') {
    const n = await modal({
      title: 'Your name',
      body: `<input type="text" name="name" maxlength="30" value="${esc(u.name || '')}">`,
      buttons: [{ label: 'Cancel', value: false }, { label: 'Save', value: true, cls: 'green' }],
    });
    const name = n && n.value && n.inputs.name.trim();
    if (name) update((s) => { s.user.name = name; });
  }
  if (r.value === 'clear') {
    if (await confirmBox('Delete all your progress?', 'All habits, clocks, training, wheel options and badges are deleted. This cannot be undone.', 'Delete all')) {
      clearProgress();
      toast('Everything is deleted. A fresh start!');
    }
  }
  if (r.value === 'signout') {
    await signOut();
    loggedIn = false;
    showLogin();
  }
  if (r.value === 'delete') {
    const ok = await confirmBox('Delete your account?',
      'Your account and all your saved progress are deleted for good, on every phone and PC. This cannot be undone.',
      'Delete my account');
    if (!ok) return;
    try {
      await deleteAccount();
      loggedIn = false;
      showLogin();
      toast('Your account and all your data are deleted.', 6000);
    } catch (e) {
      console.warn(e);
      toast(friendlyError(e), 8000);
    }
  }
}

/** The QR code for the app, so a friend can scan it. */
async function showShare() {
  const canShare = typeof navigator.share === 'function';
  const r = await modal({
    title: 'Share HoldOn',
    body: `
      <div class="share-qr">${qrSvg(APP_URL, 'QR code for the HoldOn app')}</div>
      <p class="share-text">Let a friend scan this with their phone camera.<br>
        <span class="share-url">${APP_URL.replace('https://', '').replace(/\/$/, '')}</span></p>`,
    buttons: [
      { label: 'Close', value: null },
      ...(canShare ? [{ label: 'Share…', value: 'share', cls: 'green' }] : []),
      { label: 'Copy link', value: 'copy', cls: canShare ? '' : 'green' },
    ],
  });
  if (!r || !r.value) return;
  if (r.value === 'share') {
    try {
      await navigator.share({ title: 'HoldOn', text: 'Quit a habit. Get stronger. Free.', url: APP_URL });
    } catch { /* closed without sharing */ }
  }
  if (r.value === 'copy') {
    try {
      await navigator.clipboard.writeText(APP_URL);
      toast('Link copied! Paste it in a message to a friend.');
    } catch {
      toast(`The link is: ${APP_URL}`, 8000);
    }
  }
}

/* ---------------- Install (PWA) ---------------- */

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  if (currentView === 'home') rerender();
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  toast('HoldOn is installed! 🎉');
  if (currentView === 'home') rerender();
});

async function install() {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  rerender();
}

/* ---------------- Login ---------------- */

const GOOGLE_G = `<svg class="g-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;

function showLogin(error) {
  $app.hidden = true;
  $login.hidden = false;
  const box = document.getElementById('login-actions');
  if (cloudEnabled) {
    renderCloudLogin(box, error);
  } else {
    box.innerHTML = `
      <form data-form="local" style="display:grid;gap:12px">
        <input type="text" maxlength="30" placeholder="Your name" aria-label="Your name" required>
        <button class="btn green wide">Start</button>
      </form>
      <p class="login-note">Free. Your progress is saved on this device.</p>`;
    box.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = e.target.querySelector('input').value.trim();
      if (!name) return;
      startLocal(name);
      showApp();
    });
  }
}

let loginMode = 'signup'; // 'signup' (make an account) or 'login'

const EYE_OPEN = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EYE_CLOSED = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 10c2.5 3.5 6 5.5 10 5.5S19.5 13.5 22 10"/><path d="M5.5 13.6 4 16M9.5 15.2 8.8 18M14.5 15.2l.7 2.8M18.5 13.6 20 16"/></svg>`;

/** Login screen with Google, or email + password. */
function renderCloudLogin(box, error) {
  const signup = loginMode === 'signup';
  box.innerHTML = `
    <button class="btn white wide" data-act="google">${GOOGLE_G} Continue with Google</button>
    <div class="or"><span>or with email</span></div>
    <div class="switch" role="tablist">
      <button type="button" role="tab" class="${signup ? 'on' : ''}" aria-selected="${signup}" data-mode="signup">Make an account</button>
      <button type="button" role="tab" class="${signup ? '' : 'on'}" aria-selected="${!signup}" data-mode="login">Log in</button>
    </div>
    <form data-form="email" class="login-form" novalidate>
      ${signup ? '<input type="text" data-field="name" maxlength="30" placeholder="Your name" aria-label="Your name" autocomplete="nickname">' : ''}
      <input type="email" data-field="email" placeholder="Email" aria-label="Email" autocomplete="email">
      <div class="pw-wrap">
        <input type="password" data-field="password" placeholder="${signup ? 'Password (at least 6 characters)' : 'Password'}"
          aria-label="Password" autocomplete="${signup ? 'new-password' : 'current-password'}">
        <button type="button" class="eye-btn" data-act="eye" aria-label="Show password" aria-pressed="false" title="Show password">${EYE_CLOSED}</button>
      </div>
      <p class="form-error" data-error role="alert" hidden></p>
      <button class="btn green wide">${signup ? 'Make my account' : 'Log in'}</button>
      ${signup ? '' : '<button type="button" class="link-btn" data-act="forgot">Forgot your password?</button>'}
    </form>
    <p class="login-note">${error ? 'Could not reach the login service. Check your internet and try again.'
      : "Free. Your progress is saved to your account, so it's the same on your phone and your PC."}</p>`;

  const $err = box.querySelector('[data-error]');
  const showError = (text) => { $err.textContent = text; $err.hidden = !text; };
  const field = (n) => box.querySelector(`[data-field="${n}"]`);

  box.querySelector('[data-act="google"]').addEventListener('click', async () => {
    try {
      await signInWithGoogle();
    } catch (e) {
      console.warn(e);
      showError(friendlyError(e));
    }
  });

  // the eye: closed = the password is dots, open = you can read it
  const eye = box.querySelector('[data-act="eye"]');
  eye.addEventListener('click', () => {
    const pw = field('password');
    const show = pw.type === 'password';
    pw.type = show ? 'text' : 'password';
    eye.innerHTML = show ? EYE_OPEN : EYE_CLOSED;
    const label = show ? 'Hide password' : 'Show password';
    eye.setAttribute('aria-label', label);
    eye.title = label;
    eye.setAttribute('aria-pressed', String(show));
  });

  box.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
    if (loginMode === b.dataset.mode) return;
    const email = field('email').value;
    loginMode = b.dataset.mode;
    renderCloudLogin(box, error);
    field('email').value = email; // keep what was typed
  }));

  box.querySelector('[data-form="email"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = field('email').value.trim();
    const password = field('password').value;
    const name = signup ? field('name').value.trim() : '';
    if (signup && !name) { showError('Type your name.'); return; }
    if (!email) { showError('Type your email.'); return; }
    if (!password) { showError('Type your password.'); return; }
    if (signup && password.length < 6) { showError('The password must be at least 6 characters.'); return; }
    showError('');
    const btn = e.target.querySelector('.btn');
    btn.disabled = true;
    try {
      if (signup) await signUpWithEmail(name, email, password);
      else await signInWithEmail(email, password);
    } catch (err) {
      console.warn(err);
      showError(friendlyError(err));
      btn.disabled = false;
    }
  });

  const forgot = box.querySelector('[data-act="forgot"]');
  if (forgot) forgot.addEventListener('click', async () => {
    const email = field('email').value.trim();
    if (!email) { showError('Type your email first, then press "Forgot your password?" again.'); return; }
    try {
      await resetPassword(email);
      showError('');
      toast('Check your email: we sent you a link to make a new password.', 6000);
    } catch (err) {
      showError(friendlyError(err));
    }
  });
}

function showApp() {
  loggedIn = true;
  $login.hidden = true;
  $app.hidden = false;
  renderView(true);
  checkBadges();
}

/* ---------------- Start ---------------- */

function start() {
  document.getElementById('app-version').textContent = `Version ${APP_VERSION.split(' ')[0]}`;
  subscribe(() => {
    if (!loggedIn) return;
    rerender();
    setTimeout(checkBadges, 0); // new badges show up right away
  });
  window.addEventListener('hashchange', () => renderView(true));
  $menuBtn.addEventListener('click', openMenu);
  let lastProblemToast = 0;
  onCloudProblem((e) => {
    if (Date.now() - lastProblemToast < 60 * 1000) return; // at most once a minute
    lastProblemToast = Date.now();
    toast(e && e.code === 'permission-denied'
      ? 'Online saving is blocked: the safety rule (plan step 8) is not published yet. Your progress is still saved on this device.'
      : 'Could not save online right now. Your progress is still saved on this device.', 8000);
  });
  setInterval(tick, 1000);
  setInterval(() => {
    if (!loggedIn) return;
    const typing = document.activeElement && document.activeElement.tagName === 'INPUT' && document.activeElement.value;
    if (typing || document.getElementById('modal').open) return; // try again next minute
    checkBadges();
    if (currentView === 'home' || currentView === 'quit') rerender(); // rings move on
  }, 60 * 1000);

  watchUser((user, error) => {
    if (user) {
      if (!loggedIn) showApp();
    } else {
      loggedIn = false;
      showLogin(error);
    }
  });

  if ('serviceWorker' in navigator) startUpdates();
}

/**
 * Offline helper + updates. When a new version is put online, the phone finds it when the app
 * is opened or comes back to the front, and the app reloads itself once to use it.
 */
function startUpdates() {
  const hadHelper = !!navigator.serviceWorker.controller; // false on the very first visit
  let reloading = false;
  let reloadWaiting = false;
  const busy = () => {
    const a = document.activeElement;
    const typing = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && a.value;
    return typing || document.getElementById('modal').open || wheel.isSpinning();
  };
  const reloadNow = () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadHelper) return; // first visit: nothing old to replace
    if (busy()) reloadWaiting = true; // don't lose what the person is typing; reload when they leave
    else reloadNow();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
        else if (reloadWaiting) reloadNow();
      });
    })
    .catch((e) => console.warn('Offline mode not available', e));
}

start();
