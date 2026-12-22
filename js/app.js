// Starts the app: login screen, the 4 tabs, home screen, badges, menu, install button.
import { getState, subscribe, update, clearProgress } from './store.js';
import { esc, toast, modal, confirmBox, formatDuration, DAY } from './ui.js';
import {
  cloudEnabled, watchUser, signInWithGoogle, signUpWithEmail, signInWithEmail, resetPassword,
  friendlyError, startLocal, signOut, cloudStatus, onCloudProblem, deleteAccount, guest, onGuestProgress,
} from './auth.js';
import * as habits from './habits.js';
import * as training from './training.js';
import * as wheel from './wheel.js';
import { qrSvg } from './qr.js';
import { openSettings, GOALS } from './profile.js';
import { calendarCard } from './streak.js';
import { weightCard, wireWeightCard } from './weight.js';
import { startReminderInfo, turnOffReminder } from './reminder.js';
import { onlineCard, wireOnlineCard, startOnline } from './online.js';
import { weekCard, wireWeekCard } from './week.js';
import { t, lang, setLang, LANGS, locale, translatePage } from './i18n.js';

const APP_URL = 'https://76goofygoofybro.github.io/HoldOn/';

// Raise this number with every update that goes online, so you can see on a phone which version it has.
const APP_VERSION = '0.13.0 (free)';
const HEALTH = 'HoldOn is not a doctor. For serious addiction, talk to a doctor or an adult you trust.';

const $login = document.getElementById('login');
const $app = document.getElementById('app');
const $view = document.getElementById('view');
const $menuBtn = document.getElementById('menu-btn');

let loggedIn = false;     // the app is open (with an account, or trying it without one)
let shownFor = null;      // who the app is open for: 'cloud' (account) or 'local' (trying it)
let wantsLogin = false;   // someone trying the app opened the login screen
let currentView = null;
let installPrompt = null;

/* ---------------- Badges ---------------- */

function longestClean(s, now) {
  return s.habits.reduce((m, h) => Math.max(m, h.best || 0, now - h.startedAt), 0);
}

// names are in English here and translated where they are shown: t(b.name)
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
  fresh.forEach((b, i) => setTimeout(() => toast(`${b.e} ${t('New badge: {name}!', { name: t(b.name) })}`), 600 + i * 900));
}

/* ---------------- Home ---------------- */

function renderHome(root) {
  const s = getState();
  const now = Date.now();
  const firstName = (s.user?.name || t('friend')).split(' ')[0];
  root.innerHTML = `
    <div class="hello">
      <h2>${t('Hi, {name} 👋', { name: esc(firstName) })}</h2>
      <p>${t('Every minute you hold on makes you stronger.')}</p>
    </div>
    ${weekCard(s, now)}
    <button class="urge" data-act="urge">
      <span class="big-emoji">🔥</span>
      <span><b>${t('I want it!')}</b><span>${t('Got the urge? Spin the wheel and do an exercise instead.')}</span></span>
    </button>
    <div class="card green">
      <div class="section-head"><h3>${t('⏳ Quit a habit')}</h3><a href="#quit">${t('See all →')}</a></div>
      ${s.habits.map((h) => habits.habitMini(h, now)).join('')
        || `<div class="empty">${t('Start a clock for a habit you want to quit.')}<br><a class="btn small green" href="#quit" style="margin-top:10px">${t('Start a clock')}</a></div>`}
    </div>
    <div class="card orange">
      <div class="section-head"><h3>${t('💪 Training')}</h3><a href="#train">${t('See all →')}</a></div>
      ${s.exercises.map((x) => training.exerciseMini(x)).join('')
        || `<div class="empty">${t('Pick a goal, like 12 pull-ups.')}<br><a class="btn small orange" href="#train" style="margin-top:10px">${t('Add an exercise')}</a></div>`}
    </div>
    ${tryingIt() ? `
      <div class="card">
        <h3>${t('💾 Keep your progress')}</h3>
        <p class="muted">${t('You are trying HoldOn without an account, so your progress is only on this device. With a free account you keep it, and it is the same on your phone and your PC.')}</p>
        <button class="btn green" data-act="account">${t('Make an account or log in')}</button>
      </div>` : ''}
    ${calendarCard(s, now)}
    ${s.profile.weightGraph ? weightCard(s) : ''}
    ${onlineCard()}
    <div class="card">
      <div class="section-head"><h3>${t('🏅 Badges')}</h3><span class="muted small-text">${Object.keys(s.badges).length}/${BADGES.length}</span></div>
      <div class="badges">
        ${BADGES.map((b) => `<div class="badge ${s.badges[b.id] ? '' : 'locked'}"><span class="be">${b.e}</span>${esc(t(b.name))}</div>`).join('')}
      </div>
    </div>
    ${installPrompt ? `
      <div class="card purple">
        <h3>${t('📲 Put HoldOn on this device')}</h3>
        <p class="muted">${t('It gets its own icon and opens like a normal app.')}</p>
        <button class="btn purple" data-act="install">${t('Install app')}</button>
      </div>` : ''}`;
  root.querySelector('[data-act="urge"]').addEventListener('click', () => { location.hash = '#wheel/urge'; });
  const acc = root.querySelector('[data-act="account"]');
  if (acc) acc.addEventListener('click', openLogin);
  wireWeightCard(root, s);
  wireOnlineCard(root);
  wireWeekCard(root, s, now);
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
    $menuBtn.textContent = (u.name || '').trim().charAt(0).toUpperCase() || '👤';
  }
}

async function openMenu() {
  const u = getState().user || {};
  const cloud = u.mode === 'cloud';
  const how = u.provider === 'google' ? t('Logged in with Google') : t('Logged in as {email}', { email: esc(u.email || 'email') });
  const time = new Date(cloudStatus.at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  const saved = cloudStatus.state === 'ok'
    ? `<p class="small-text green-text">${t('✓ Saved online at {time}', { time })}</p>`
    : cloudStatus.state === 'error'
      ? `<p class="small-text" style="color:var(--red)">${cloudStatus.code === 'permission-denied'
        ? t('✕ Online saving does not work right now (the safety rule is missing).')
        : t('✕ Online saving does not work right now.')}</p>`
      : '';
  const goal = GOALS[getState().profile.goal];
  const r = await modal({
    title: esc(u.name || t('Menu')),
    body: `
      <p class="small-text">${cloud ? t('{how}. Your progress is saved online.', { how }) : t('Your progress is saved on this device.')}</p>
      ${cloud ? saved : ''}
      ${goal ? `<p class="small-text">${t('Your goal: {goal}', { goal: `${goal.icon} ${esc(t(goal.label))}` })}</p>` : ''}
      <div class="menu-list">
        ${tryingIt() ? `<button class="btn green" data-pick="account">${t('Make an account or log in')}</button>` : ''}
        ${installPrompt ? `<button class="btn" data-pick="install">${t('📲 Install app')}</button>` : ''}
        <button class="btn" data-pick="share">${t('🔗 Share HoldOn (QR code)')}</button>
        <button class="btn" data-pick="settings">${t('⚙️ Settings')}</button>
        <button class="btn" data-pick="rename">${t('✏️ Change name')}</button>
        <button class="btn" data-pick="clear">${t('🗑️ Delete all my progress')}</button>
        ${cloud ? `<button class="btn" data-pick="signout">${t('🚪 Log out')}</button>` : ''}
        ${cloud ? `<button class="btn danger-text" data-pick="delete">${t('❌ Delete my account')}</button>` : ''}
      </div>
      <p class="small-text">${t(HEALTH)}</p>
      <p class="small-text"><a href="privacy.html">${t('Privacy')}</a> · HoldOn ${APP_VERSION.split(' ')[0]} (${t('free')})</p>`,
    buttons: [{ label: t('Close'), value: null }],
  });
  if (!r || !r.value) return;
  if (r.value === 'account') openLogin();
  if (r.value === 'install') install();
  if (r.value === 'share') showShare();
  if (r.value === 'settings') openSettings();
  if (r.value === 'rename') {
    const n = await modal({
      title: t('Your name'),
      body: `<input type="text" name="name" maxlength="30" value="${esc(u.name || '')}">`,
      buttons: [{ label: t('Cancel'), value: false }, { label: t('Save'), value: true, cls: 'green' }],
    });
    const name = n && n.value && n.inputs.name.trim();
    if (name) update((s) => { s.user.name = name; });
  }
  if (r.value === 'clear') {
    if (await confirmBox(t('Delete all your progress?'), t('All habits, clocks, training, wheel options and badges are deleted. This cannot be undone.'), t('Delete all'))) {
      clearProgress();
      toast(t('Everything is deleted. A fresh start!'));
    }
  }
  if (r.value === 'signout') {
    await turnOffReminder(); // the next person on this device should not get your reminders
    await signOut();
    loggedIn = false;
    showLogin();
  }
  if (r.value === 'delete') {
    const ok = await confirmBox(t('Delete your account?'),
      t('Your account and all your saved progress are deleted for good, on every phone and PC. This cannot be undone.'),
      t('Delete my account'));
    if (!ok) return;
    try {
      await deleteAccount();
      await turnOffReminder();
      loggedIn = false;
      showLogin();
      toast(t('Your account and all your data are deleted.'), 6000);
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
    title: t('Share HoldOn'),
    body: `
      <div class="share-qr">${qrSvg(APP_URL, t('QR code for the HoldOn app'))}</div>
      <p class="share-text">${t('Let a friend scan this with their phone camera.')}<br>
        <span class="share-url">${APP_URL.replace('https://', '').replace(/\/$/, '')}</span></p>`,
    buttons: [
      { label: t('Close'), value: null },
      ...(canShare ? [{ label: t('Share…'), value: 'share', cls: 'green' }] : []),
      { label: t('Copy link'), value: 'copy', cls: canShare ? '' : 'green' },
    ],
  });
  if (!r || !r.value) return;
  if (r.value === 'share') {
    try {
      await navigator.share({ title: 'HoldOn', text: t('Quit a habit. Get stronger. Free.'), url: APP_URL });
    } catch { /* closed without sharing */ }
  }
  if (r.value === 'copy') {
    try {
      await navigator.clipboard.writeText(APP_URL);
      toast(t('Link copied! Paste it in a message to a friend.'));
    } catch {
      toast(t('The link is: {url}', { url: APP_URL }), 8000);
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
  toast(t('HoldOn is installed! 🎉'));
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

/** English · Dansk · Deutsch under the login box: changing it reloads the page in that language. */
function renderLangPick() {
  const box = document.getElementById('lang-pick');
  if (!box) return;
  box.innerHTML = Object.entries(LANGS).map(([k, name]) => `<button type="button" class="link-btn ${k === lang() ? 'on' : ''}" data-lang="${k}" lang="${k}" aria-pressed="${k === lang()}">${name}</button>`).join(' · ');
  box.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.lang === lang()) return;
    setLang(b.dataset.lang);
    location.reload();
  }));
}

/** Is someone using the app without an account, while accounts are possible? */
function tryingIt() { return cloudEnabled && !!guest(); }

/** From the app to the login screen, for someone who tried it first. */
function openLogin() {
  wantsLogin = true;
  loginMode = 'signup';
  showLogin();
  window.scrollTo(0, 0);
}

function showLogin(error) {
  loggedIn = false;
  shownFor = null;
  $app.hidden = true;
  $login.hidden = false;
  renderLangPick();
  const box = document.getElementById('login-actions');
  if (cloudEnabled) {
    renderCloudLogin(box, error);
  } else {
    box.innerHTML = `
      <form data-form="local" style="display:grid;gap:12px">
        <input type="text" maxlength="30" placeholder="${esc(t('Your name'))}" aria-label="${esc(t('Your name'))}" required>
        <button class="btn green wide">${t('Start')}</button>
      </form>
      <p class="login-note">${t('Free. Your progress is saved on this device.')}</p>`;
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
  const trying = tryingIt();
  box.innerHTML = `
    ${trying ? `<button class="btn ghost wide" data-act="try">${t('← Back to the app')}</button>`
      : `<button class="btn green wide" data-act="try">${t('▶ Try it first')}</button>
         <p class="login-note">${t('No account needed.')}</p>`}
    <div class="or"><span>${trying ? t('keep your progress with an account') : t('or use an account')}</span></div>
    <button class="btn white wide" data-act="google">${GOOGLE_G} ${t('Continue with Google')}</button>
    <div class="or"><span>${t('or with email')}</span></div>
    <div class="switch" role="tablist">
      <button type="button" role="tab" class="${signup ? 'on' : ''}" aria-selected="${signup}" data-mode="signup">${t('Make an account')}</button>
      <button type="button" role="tab" class="${signup ? '' : 'on'}" aria-selected="${!signup}" data-mode="login">${t('Log in')}</button>
    </div>
    <form data-form="email" class="login-form" novalidate>
      ${signup ? `<input type="text" data-field="name" maxlength="30" placeholder="${esc(t('Your name'))}" aria-label="${esc(t('Your name'))}" autocomplete="nickname">` : ''}
      <input type="email" data-field="email" placeholder="${esc(t('Email'))}" aria-label="${esc(t('Email'))}" autocomplete="email">
      <div class="pw-wrap">
        <input type="password" data-field="password" placeholder="${esc(signup ? t('Password (at least 6 characters)') : t('Password'))}"
          aria-label="${esc(t('Password'))}" autocomplete="${signup ? 'new-password' : 'current-password'}">
        <button type="button" class="eye-btn" data-act="eye" aria-label="${esc(t('Show password'))}" aria-pressed="false" title="${esc(t('Show password'))}">${EYE_CLOSED}</button>
      </div>
      <p class="form-error" data-error role="alert" hidden></p>
      <button class="btn green wide">${signup ? t('Make my account') : t('Log in')}</button>
      ${signup ? '' : `<button type="button" class="link-btn" data-act="forgot">${t('Forgot your password?')}</button>`}
    </form>
    <p class="login-note">${error ? t('Could not reach the login service. Check your internet and try again.')
      : t("Free. Your progress is saved to your account, so it's the same on your phone and your PC.")}</p>`;

  const $err = box.querySelector('[data-error]');
  const showError = (text) => { $err.textContent = text; $err.hidden = !text; };
  const field = (n) => box.querySelector(`[data-field="${n}"]`);

  box.querySelector('[data-act="try"]').addEventListener('click', () => {
    wantsLogin = false;
    if (!guest()) { startLocal(); location.hash = '#home'; }
    showApp();
  });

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
    const label = show ? t('Hide password') : t('Show password');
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
    if (signup && !name) { showError(t('Type your name.')); return; }
    if (!email) { showError(t('Type your email.')); return; }
    if (!password) { showError(t('Type your password.')); return; }
    if (signup && password.length < 6) { showError(t('The password must be at least 6 characters.')); return; }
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
    if (!email) { showError(t('Type your email first, then press "Forgot your password?" again.')); return; }
    try {
      await resetPassword(email);
      showError('');
      toast(t('Check your email: we sent you a link to make a new password.'), 6000);
    } catch (err) {
      showError(friendlyError(err));
    }
  });
}

function showApp() {
  loggedIn = true;
  shownFor = getState().user ? getState().user.mode : null;
  $login.hidden = true;
  $app.hidden = false;
  renderView(true);
  checkBadges();
  if (getState().user && getState().user.mode === 'cloud') startOnline(); // who's online (only when logged in)
  // the first time: ask about you (age, weight, height, goal), with Save or Skip.
  // Not while trying the app: then it is asked after making an account.
  if (!getState().profile.asked && !tryingIt())setTimeout(() => openSettings({ first: true }), 400);
}

/* ---------------- Start ---------------- */

function start() {
  translatePage();
  document.getElementById('app-version').textContent = t('Version {v}', { v: APP_VERSION.split(' ')[0] });
  subscribe(() => {
    if (!loggedIn) return;
    rerender();
    setTimeout(checkBadges, 0); // new badges show up right away
  });
  startReminderInfo();
  window.addEventListener('hashchange', () => renderView(true));
  $menuBtn.addEventListener('click', openMenu);
  let lastProblemToast = 0;
  onCloudProblem((e) => {
    if (Date.now() - lastProblemToast < 60 * 1000) return; // at most once a minute
    lastProblemToast = Date.now();
    toast(e && e.code === 'permission-denied'
      ? t('Online saving is blocked: the safety rule (plan step 8) is not published yet. Your progress is still saved on this device.')
      : t('Could not save online right now. Your progress is still saved on this device.'), 8000);
  });
  setInterval(tick, 1000);
  setInterval(() => {
    if (!loggedIn) return;
    const typing = document.activeElement && document.activeElement.tagName === 'INPUT' && document.activeElement.value;
    if (typing || document.getElementById('modal').open) return; // try again next minute
    checkBadges();
    if (currentView === 'home' || currentView === 'quit') rerender(); // rings move on
  }, 60 * 1000);

  // logging in to an account that already has progress, after trying the app without one
  onGuestProgress(async () => {
    const r = await modal({
      title: t('Keep what you just did?'),
      body: `<p>${t('This account already has progress. Do you want to add what you did on this device before you logged in?')}</p>
        <p class="small-text">${t('Nothing in your account is deleted.')}</p>`,
      buttons: [{ label: t("No, don't add it"), value: 'no' }, { label: t('Yes, add it'), value: 'yes', cls: 'green' }],
    });
    return !(r && r.value === 'no'); // closing the box keeps everything
  });

  if (tryingIt()) showApp(); // no account: no need to wait for the login service
  watchUser((user, error) => {
    if (user && user.mode === 'cloud') {
      wantsLogin = false;
      if (shownFor !== 'cloud') showApp();
    } else if (user) { // trying it, or a version without online accounts
      if (wantsLogin) { if (error) showLogin(error); } else if (!loggedIn) showApp();
    } else {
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
