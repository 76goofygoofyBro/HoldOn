// Settings about you: units, age, weight, height, goal (all optional), plus the camera setting.
// Weight and height are always saved in kg and cm; lb and ft/in are only for showing and typing.
import { getState, update } from './store.js';
import { esc, modal, toast } from './ui.js';
import { cameraSetting, setCameraSetting, CAMERA_SETTING_NAMES } from './camera.js';
import {
  reminderOn, reminderSupport, supportText, askNotifications, turnOnReminder, turnOffReminder, testReminder,
  refreshReminderInfo,
} from './reminder.js';
import { t, lang, setLang, LANGS } from './i18n.js';

// labels and texts are in English here and translated where they are shown: t(GOALS[k].label)
export const GOALS = {
  lose: { icon: '🔥', label: 'Lose weight', text: 'More moving: exercises that get your heart going, like jumping jacks and burpees.' },
  fit: { icon: '⚖️', label: 'Stay in shape', text: 'A mix of everything: some strength, some moving.' },
  muscle: { icon: '💪', label: 'Build muscle', text: 'Get stronger (not fatter): strength exercises like push-ups and pull-ups.' },
};

// Exercises (Train screen) that fit each goal
export const GOAL_EXERCISES = {
  lose: ['Burpees', 'Jumping jacks', 'Squats'],
  fit: ['Push-ups', 'Squats', 'Sit-ups', 'Jumping jacks'],
  muscle: ['Push-ups', 'Pull-ups', 'Dips', 'Squats'],
};

// Wheel challenges that fit each goal
export const GOAL_WHEEL = {
  lose: ['25 jumping jacks', '10 burpees', '15 min walk', '30 sec high knees', 'Take the stairs'],
  fit: ['10 push-ups', '20 squats', '30 sec plank', '25 jumping jacks', '10 min walk'],
  muscle: ['15 push-ups', '5 pull-ups', '10 dips', '25 squats', '45 sec plank'],
};

export const LIMITS = { ageMin: 13, ageMax: 100, kgMin: 25, kgMax: 300, cmMin: 100, cmMax: 250 };
const KG_PER_LB = 0.45359237;
const CM_PER_IN = 2.54;

export const kgToLb = (kg) => kg / KG_PER_LB;
export const lbToKg = (lb) => lb * KG_PER_LB;
export function cmToFtIn(cm) {
  let totalIn = Math.round(cm / CM_PER_IN);
  return { ft: Math.floor(totalIn / 12), inch: totalIn % 12 };
}
export const ftInToCm = (ft, inch) => (ft * 12 + inch) * CM_PER_IN;

const round1 = (n) => Math.round(n * 10) / 10;

export function formatWeight(kg, units) {
  if (kg == null) return '';
  return units === 'imperial' ? `${Math.round(kgToLb(kg))} lb` : `${round1(kg)} kg`;
}
export function formatHeight(cm, units) {
  if (cm == null) return '';
  if (units === 'imperial') { const { ft, inch } = cmToFtIn(cm); return `${ft} ft ${inch} in`; }
  return `${Math.round(cm)} cm`;
}

/** A number from a text box: null when empty, NaN when not a number. */
function num(v) {
  const s = String(v ?? '').trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Reads the boxes and checks them. Returns { profile } or { error }.
 * Exported so it can be tested.
 */
export function readProfile(f) {
  const units = f.units === 'imperial' ? 'imperial' : 'metric';
  const age = num(f.age);
  if (age !== null && !(Number.isInteger(age) && age >= LIMITS.ageMin && age <= LIMITS.ageMax)) {
    return { error: t('The age must be a whole number from {a} to {b}.', { a: LIMITS.ageMin, b: LIMITS.ageMax }) };
  }
  let weightKg = num(f.weight);
  if (weightKg !== null) {
    if (Number.isNaN(weightKg)) return { error: t('The weight must be a number.') };
    if (units === 'imperial') weightKg = lbToKg(weightKg);
    if (weightKg < LIMITS.kgMin || weightKg > LIMITS.kgMax) {
      return { error: units === 'imperial' ? t('The weight must be from 55 to 660 lb.') : t('The weight must be from 25 to 300 kg.') };
    }
    weightKg = round1(weightKg);
  }
  let heightCm;
  if (units === 'imperial') {
    const ft = num(f.ft); const inch = num(f.inch);
    if (ft === null && inch === null) heightCm = null;
    else if (Number.isNaN(ft) || Number.isNaN(inch) || (inch !== null && (inch < 0 || inch >= 12))) {
      return { error: t('Height: type feet, and inches from 0 to 11.') };
    } else heightCm = ftInToCm(ft || 0, inch || 0);
  } else {
    heightCm = num(f.cm);
    if (Number.isNaN(heightCm)) return { error: t('The height must be a number.') };
  }
  if (heightCm !== null) {
    if (heightCm < LIMITS.cmMin || heightCm > LIMITS.cmMax) {
      return { error: units === 'imperial' ? t('The height must be from 3 ft 4 in to 8 ft 2 in.') : t('The height must be from 100 to 250 cm.') };
    }
    heightCm = Math.round(heightCm);
  }
  const goal = GOALS[f.goal] ? f.goal : null;
  return { profile: { units, age, weightKg, heightCm, goal } };
}

/**
 * The settings box. first = the screen after the first login (with Skip).
 */
export async function openSettings({ first = false } = {}) {
  const p = getState().profile;
  const form = {
    units: p.units,
    age: p.age ?? '',
    weight: p.weightKg == null ? '' : (p.units === 'imperial' ? Math.round(kgToLb(p.weightKg)) : round1(p.weightKg)),
    cm: p.heightCm ?? '',
    ft: p.heightCm == null ? '' : cmToFtIn(p.heightCm).ft,
    inch: p.heightCm == null ? '' : cmToFtIn(p.heightCm).inch,
    goal: p.goal,
  };
  let language = lang();
  let camera = cameraSetting();
  let graph = !!p.weightGraph;
  let reminder = reminderOn();
  let support = 'checking';

  const pending = modal({
    title: first ? t('👋 A few things about you') : t('⚙️ Settings'),
    body: `
      <div class="settings">
        ${first ? `<p>${t('Everything here is optional. It helps HoldOn suggest exercises that fit you. You can change it later in the menu: Settings.')}</p>` : ''}
        <div class="set-row">
          <span class="set-label">🌐 ${t('Language')}</span>
          <div class="switch small-switch" role="group" aria-label="${t('Language')}">
            ${Object.entries(LANGS).map(([k, name]) => `<button type="button" data-lang="${k}" lang="${k}">${name}</button>`).join('')}
          </div>
        </div>
        <div class="set-row">
          <span class="set-label">${t('Units')}</span>
          <div class="switch small-switch" role="group" aria-label="${t('Units')}">
            <button type="button" data-units="metric">kg · cm</button>
            <button type="button" data-units="imperial">lb · ft/in</button>
          </div>
        </div>
        <label class="set-row"><span class="set-label">${t('Age')}</span>
          <span class="unit-input"><input type="number" name="age" min="13" max="100" step="1" inputmode="numeric" placeholder="13–100"><span>${t('years')}</span></span>
        </label>
        <label class="set-row"><span class="set-label">${t('Weight')}</span>
          <span class="unit-input"><input type="number" name="weight" min="0" step="0.1" inputmode="decimal"><span data-wunit></span></span>
        </label>
        <div class="set-row"><span class="set-label">${t('Height')}</span>
          <span class="unit-input" data-metric><input type="number" name="cm" min="0" step="1" inputmode="numeric" aria-label="${t('Height in centimetres')}"><span>cm</span></span>
          <span class="unit-input two" data-imperial>
            <input type="number" name="ft" min="0" max="8" step="1" inputmode="numeric" aria-label="${t('Height, feet')}"><span>ft</span>
            <input type="number" name="inch" min="0" max="11" step="1" inputmode="numeric" aria-label="${t('Height, inches')}"><span>in</span>
          </span>
        </div>
        <div class="set-block">
          <span class="set-label">${t('Goal')}</span>
          <div class="goal-pick">
            ${Object.entries(GOALS).map(([k, g]) => `<button type="button" data-goal="${k}">${g.icon} ${esc(t(g.label))}</button>`).join('')}
          </div>
          <p class="small-text muted" data-goal-text></p>
        </div>
        ${first ? '' : `
          <div class="set-block">
            <span class="set-label">${t('📷 Camera')}</span>
            <div class="goal-pick">
              ${Object.entries(CAMERA_SETTING_NAMES).map(([k, label]) => `<button type="button" data-cam="${k}">${esc(t(label))}</button>`).join('')}
            </div>
            <p class="small-text muted">${t('The camera can count your reps on the Train screen. The video stays on this device and is never saved or sent. This one setting is for this device only.')}</p>
          </div>
          <div class="set-block">
            <span class="set-label">${t('📈 Weight graph')}</span>
            <div class="goal-pick">
              <button type="button" data-graph="off">${t('Off')}</button>
              <button type="button" data-graph="on">${t('On: show it on Home')}</button>
            </div>
            <p class="small-text muted">${t('Write your weight now and then and see a simple line. Only you see it. Turning it off hides it; the weights you saved stay until you delete them.')}</p>
          </div>
          <div class="set-block">
            <span class="set-label">${t('🔔 Daily reminder')}</span>
            <div class="goal-pick">
              <button type="button" data-rem="off">${t('Off')}</button>
              <button type="button" data-rem="on">${t('On')}</button>
            </div>
            <p class="small-text muted" data-rem-text>${t('Checking this device…')}</p>
            <button type="button" class="btn small ghost" data-rem-test hidden>${t('Send a test reminder')}</button>
            <p class="small-text muted">${t('The reminder is made on this device; nothing is sent anywhere. This one setting is for this device only.')}</p>
          </div>`}
        <p class="small-text muted">${t('Only you can see this. It is saved with your progress, and "Delete my account" deletes it too.')}</p>
        <p class="form-error" data-error role="alert" hidden></p>
      </div>`,
    buttons: [{ label: first ? t('Skip') : t('Cancel'), value: false }, { label: t('Save'), value: true, cls: 'green', save: true }],
  });

  // make the box work while it is open
  const dlg = document.getElementById('modal');
  const $ = (sel) => dlg.querySelector(sel);
  const input = (n) => $(`input[name="${n}"]`);
  const $err = $('[data-error]');
  ['age', 'weight', 'cm', 'ft', 'inch'].forEach((n) => { input(n).value = form[n]; });

  const press = (sel, isOn) => dlg.querySelectorAll(sel).forEach((b) => {
    const on = isOn(b);
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
  });
  function paint() {
    press('[data-lang]', (b) => b.dataset.lang === language);
    press('[data-units]', (b) => b.dataset.units === form.units);
    $('[data-wunit]').textContent = form.units === 'imperial' ? 'lb' : 'kg';
    $('[data-metric]').hidden = form.units === 'imperial';
    $('[data-imperial]').hidden = form.units !== 'imperial';
    press('[data-goal]', (b) => b.dataset.goal === form.goal);
    $('[data-goal-text]').textContent = form.goal ? t(GOALS[form.goal].text) : t('Pick one, or leave it empty.');
    press('[data-cam]', (b) => b.dataset.cam === camera);
    press('[data-graph]', (b) => (b.dataset.graph === 'on') === graph);
    press('[data-rem]', (b) => (b.dataset.rem === 'on') === reminder);
    const remText = $('[data-rem-text]');
    if (remText) remText.textContent = support === 'checking' ? t('Checking this device…') : supportText(support);
    const remTest = $('[data-rem-test]');
    if (remTest) remTest.hidden = !(support === 'ok' || support === 'install');
  }
  const typed = () => ({ units: form.units, age: input('age').value, weight: input('weight').value,
    cm: input('cm').value, ft: input('ft').value, inch: input('inch').value, goal: form.goal });

  dlg.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => { language = b.dataset.lang; paint(); }));

  // the exact metric numbers, so switching kg → lb → kg gives back exactly what you typed
  let exact = { kg: p.weightKg, cm: p.heightCm };
  dlg.querySelectorAll('[data-units]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.units === form.units) return;
    // change what is typed into the other units
    const w = num(input('weight').value);
    if (b.dataset.units === 'imperial') {
      if (w !== null && !Number.isNaN(w)) { exact.kg = w; input('weight').value = Math.round(kgToLb(w)); }
      const cm = num(input('cm').value);
      if (cm !== null && !Number.isNaN(cm)) { exact.cm = cm; const r = cmToFtIn(cm); input('ft').value = r.ft; input('inch').value = r.inch; }
    } else {
      if (w !== null && !Number.isNaN(w)) {
        input('weight').value = exact.kg != null && Math.round(kgToLb(exact.kg)) === w ? exact.kg : round1(lbToKg(w));
      }
      const ft = num(input('ft').value); const inch = num(input('inch').value);
      if ((ft !== null || inch !== null) && !Number.isNaN(ft) && !Number.isNaN(inch)) {
        const same = exact.cm != null && cmToFtIn(exact.cm).ft === (ft || 0) && cmToFtIn(exact.cm).inch === (inch || 0);
        input('cm').value = same ? exact.cm : Math.round(ftInToCm(ft || 0, inch || 0));
      }
    }
    form.units = b.dataset.units;
    paint();
  }));
  dlg.querySelectorAll('[data-goal]').forEach((b) => b.addEventListener('click', () => {
    form.goal = form.goal === b.dataset.goal ? null : b.dataset.goal; // press again to pick none
    paint();
  }));
  dlg.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => { camera = b.dataset.cam; paint(); }));
  dlg.querySelectorAll('[data-graph]').forEach((b) => b.addEventListener('click', () => { graph = b.dataset.graph === 'on'; paint(); }));
  if (!first) {
    reminderSupport().then((x) => { support = x; paint(); });
    dlg.querySelectorAll('[data-rem]').forEach((b) => b.addEventListener('click', async () => {
      if (b.dataset.rem === 'off') { reminder = false; paint(); return; }
      if (support !== 'ok') { reminder = false; paint(); return; } // the text says why
      reminder = await askNotifications(); // asked now, while it is a tap
      if (!reminder) support = 'blocked';
      paint();
    }));
    $('[data-rem-test]').addEventListener('click', async () => {
      const ok = await testReminder();
      if (ok) toast(t('Sent! Look at your notifications.'));
      else { support = Notification.permission === 'denied' ? 'blocked' : support; paint(); toast(t('The test could not be sent.')); }
    });
  }

  // Save: check first; when something is wrong, show it and keep the box open
  const saveBtn = dlg.querySelector('.buttons .btn.green');
  let checked = null;
  saveBtn.addEventListener('click', (e) => {
    const f = typed();
    checked = readProfile(f);
    if (checked.profile && f.units === 'imperial') {
      // unchanged in lb / ft: keep the exact kg / cm (no rounding drift)
      const pr = checked.profile;
      if (exact.kg != null && pr.weightKg != null && Math.round(kgToLb(exact.kg)) === num(f.weight)) pr.weightKg = round1(exact.kg);
      if (exact.cm != null && pr.heightCm != null) {
        const r = cmToFtIn(exact.cm);
        if (r.ft === (num(f.ft) || 0) && r.inch === (num(f.inch) || 0)) pr.heightCm = Math.round(exact.cm);
      }
    }
    if (checked.error) {
      e.preventDefault();
      $err.textContent = checked.error;
      $err.hidden = false;
    }
  });
  paint();

  const r = await pending;
  const saved = !!(r && r.value && checked && checked.profile);
  const langChanged = language !== lang();
  if (saved) {
    if (!first && camera !== cameraSetting()) setCameraSetting(camera); // before update(), so the screen redraws with it
    if (langChanged) setLang(language);
    update((s) => {
      s.profile = { ...s.profile, ...checked.profile, asked: true };
      if (!first) s.profile.weightGraph = graph;
    });
    if (!first && reminder !== reminderOn()) {
      if (reminder) {
        const res = await turnOnReminder();
        if (res !== 'ok') { await turnOffReminder(); toast(`${t('The reminder could not be turned on.')} ${supportText(res)}`, 8000); }
        else toast(t('Daily reminder is on. 🔔'));
      } else {
        await turnOffReminder();
      }
    }
    if (langChanged) {
      await refreshReminderInfo(); // the reminder in the new language too
      location.reload(); // every screen in the new language
      return saved;
    }
    toast(first ? t('Saved! You can change it any time in the menu: Settings.') : t('Settings saved.'));
  } else if (first) {
    if (langChanged) setLang(language); // the language counts even when skipping the rest
    update((s) => { s.profile.asked = true; });
    if (langChanged) { location.reload(); return saved; }
    toast(t('Skipped. You can fill it in later in the menu: Settings.'));
  }
  return saved;
}
