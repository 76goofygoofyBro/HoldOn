// Daily reminder, with no server (free): Chrome's "periodic background sync".
// Android wakes the app's offline helper (sw.js) about once a day, at a time Android picks,
// and the helper shows a notification. It only works in Chrome with HoldOn installed.
// Nothing is sent anywhere: the reminder is made on this device.
import { getState, subscribe } from './store.js';
import { dayKey } from './streak.js';
import { t, tData, lang } from './i18n.js';

const SETTING = 'holdon.reminder';         // 'on' | 'off' (this device only)
const CACHE = 'holdon-reminder';           // what the helper needs to write the reminder
const TAG = 'holdon-reminder';
const HOURS_12 = 12 * 60 * 60 * 1000;

export const reminderOn = () => {
  try { return localStorage.getItem(SETTING) === 'on'; } catch { return false; }
};

const infoUrl = () => new URL('./reminder-info', document.baseURI).href;

async function registration() {
  if (!('serviceWorker' in navigator)) return null;
  try { return (await navigator.serviceWorker.getRegistration()) || null; } catch { return null; }
}

/**
 * Can this device do it?
 * 'ok' | 'install' (Chrome can, but HoldOn must be installed first) | 'blocked' (notifications blocked) | 'no'
 */
export async function reminderSupport() {
  if (!('Notification' in window)) return 'no';
  const reg = await registration();
  if (!reg || !('periodicSync' in reg)) return 'no';
  if (Notification.permission === 'denied') return 'blocked';
  try {
    const p = await navigator.permissions.query({ name: 'periodic-background-sync' });
    return p.state === 'granted' ? 'ok' : 'install';
  } catch {
    return 'no';
  }
}

const SUPPORT_EN = {
  ok: "Android picks the time, about once a day, between 9:00 and 21:00. It only reminds you on days you haven't trained yet.",
  install: "First install HoldOn on this phone (menu: Install app, or Chrome's menu: Add to Home screen). Then turn this on.",
  blocked: "Notifications are blocked for HoldOn. To allow them: Chrome's menu ⋮ → Settings → Site settings → Notifications → find HoldOn → Allow.",
  no: "This device or browser can't send reminders by itself. It works in Chrome on Android, with HoldOn installed.",
};
export const supportText = (k) => t(SUPPORT_EN[k] || SUPPORT_EN.no);

/** Ask for notifications (must be called from a tap). Returns true when allowed. */
export async function askNotifications() {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try { return (await Notification.requestPermission()) === 'granted'; } catch { return false; }
}

/** What the helper needs: your habits' start times and the last day you trained. Kept on this device only. */
async function writeInfo() {
  if (!('caches' in window)) return;
  const s = getState();
  let lastTrained = '';
  const days = [...(s.activeDays || [])];
  s.exercises.forEach((x) => x.log.forEach((l) => days.push(dayKey(l.at))));
  days.forEach((d) => { if (d > lastTrained) lastTrained = d; });
  try {
    const c = await caches.open(CACHE);
    const old = await c.match(infoUrl()).then((r) => (r ? r.json() : {})).catch(() => ({}));
    const info = {
      on: reminderOn(),
      lang: lang(),
      lastShown: old.lastShown || '',
      lastTrained,
      habits: reminderOn() ? s.habits.map((h) => ({ name: tData(h.name), startedAt: h.startedAt })) : [],
    };
    await c.put(infoUrl(), new Response(JSON.stringify(info), { headers: { 'Content-Type': 'application/json' } }));
  } catch { /* the reminder then just uses what it had */ }
}

export async function turnOnReminder() {
  const support = await reminderSupport();
  if (support !== 'ok') return support;
  if (!(await askNotifications())) return 'blocked';
  const reg = await registration();
  try {
    await reg.periodicSync.register(TAG, { minInterval: HOURS_12 });
  } catch {
    return 'install';
  }
  localStorage.setItem(SETTING, 'on');
  await writeInfo();
  return 'ok';
}

export async function turnOffReminder() {
  try { localStorage.setItem(SETTING, 'off'); } catch { /* ignore */ }
  const reg = await registration();
  try { if (reg && 'periodicSync' in reg) await reg.periodicSync.unregister(TAG); } catch { /* ignore */ }
  try { if ('caches' in window) await caches.delete(CACHE); } catch { /* ignore */ }
}

/** Show one reminder right now, so you can see what it looks like. */
export async function testReminder() {
  if (!(await askNotifications())) return false;
  const reg = await registration();
  if (!reg) return false;
  await reg.showNotification('HoldOn', {
    body: t('This is how your daily reminder will look. 🔔'),
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    tag: 'holdon-test',
  });
  return true;
}

let timer = null;
/** Write the helper's info again now (for example after the language changed). */
export function refreshReminderInfo() { if (reminderOn()) return writeInfo(); return Promise.resolve(); }

/** Keep the helper's info fresh while the reminder is on. */
export function startReminderInfo() {
  if (reminderOn()) writeInfo();
  subscribe(() => {
    if (!reminderOn()) return;
    clearTimeout(timer);
    timer = setTimeout(writeInfo, 1500);
  });
}
