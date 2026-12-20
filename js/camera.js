// Counts reps with the camera. Uses Google's MediaPipe Pose (in vendor/mediapipe, Apache 2.0 licence).
// Everything runs on the phone: the video is never saved or sent anywhere.
import { esc, modal, toast } from './ui.js';
import { t, tData, inSentence } from './i18n.js';

const VENDOR = new URL('../vendor/mediapipe/', import.meta.url).href;
const SETTING_KEY = 'holdon.camera';       // 'ask' | 'always' | 'never' (per device)
const READY_KEY = 'holdon.camera.ready';   // set after the camera tool was downloaded once
const LINES_KEY = 'holdon.camera.lines';   // 'on' | 'off'

/* ---------------- Setting: ask / always / never ---------------- */

export function cameraSetting() {
  const v = localStorage.getItem(SETTING_KEY);
  return v === 'always' || v === 'never' ? v : 'ask';
}
export function setCameraSetting(v) { localStorage.setItem(SETTING_KEY, v); }
export const CAMERA_SETTING_NAMES = { ask: 'Ask every time', always: 'Always allow', never: "Don't use the camera" };

/* ---------------- Which exercises the camera can count ---------------- */

// Body points (MediaPipe numbering)
const P = { nose: 0, lShoulder: 11, rShoulder: 12, lElbow: 13, rElbow: 14, lWrist: 15, rWrist: 16,
  lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28 };

// left/right: [a, b, c] = the angle at b. start = the position you start in; one rep = away and back again.
// posture: ['flat', max°] = body must lie within max° of flat; ['upright', max°] = within max° of standing.
// anchor: the body part that stays in place during the exercise (hands for push-ups, feet for squats…).
//   If it moves a lot (walking, moving around), the rep does not count.
const COUNTERS = {
  pushups: {
    left: [P.lShoulder, P.lElbow, P.lWrist], right: [P.rShoulder, P.rElbow, P.rWrist],
    start: 'high', low: 110, high: 145, parts: 'arms',
    posture: ['flat', 40], anchor: [P.lWrist, P.rWrist],
    pos: 'Get into the push-up position: body straight, hands on the floor.',
    tip: 'Put the phone on the floor, about 2 metres to your side, so it sees your whole body from the side.',
  },
  squats: {
    left: [P.lHip, P.lKnee, P.lAnkle], right: [P.rHip, P.rKnee, P.rAnkle],
    start: 'high', low: 120, high: 155, parts: 'legs',
    posture: ['upright', 60], anchor: [P.lAnkle, P.rAnkle],
    pos: 'Stand still with your feet apart to start.',
    tip: 'Stand the phone up about 2–3 metres away, best from the side, so it sees you from head to feet.',
  },
  situps: {
    left: [P.lShoulder, P.lHip, P.lKnee], right: [P.rShoulder, P.rHip, P.rKnee],
    start: 'high', low: 80, high: 110, parts: 'body',
    posture: null, anchor: [P.lHip, P.rHip],
    pos: '',
    tip: 'Put the phone on the floor about 2 metres to your side, so it sees you from the side.',
  },
  pullups: {
    left: [P.lShoulder, P.lElbow, P.lWrist], right: [P.rShoulder, P.rElbow, P.rWrist],
    start: 'high', low: 100, high: 145, parts: 'arms',
    posture: ['upright', 40], anchor: [P.lWrist, P.rWrist],
    pos: 'Hang from the bar with straight arms to start.',
    tip: 'Put the phone 2–3 metres in front of the bar, a bit low, so it sees you and the bar. Start hanging with straight arms.',
  },
  dips: {
    left: [P.lShoulder, P.lElbow, P.lWrist], right: [P.rShoulder, P.rElbow, P.rWrist],
    start: 'high', low: 110, high: 145, parts: 'arms',
    posture: ['upright', 45], anchor: [P.lWrist, P.rWrist],
    pos: 'Hold yourself up with straight arms to start.',
    tip: 'Put the phone about 2 metres to your side, so it sees your arms and body from the side.',
  },
  jacks: {
    left: [P.lHip, P.lShoulder, P.lWrist], right: [P.rHip, P.rShoulder, P.rWrist],
    start: 'low', low: 50, high: 130, parts: 'arms',
    posture: ['upright', 30], anchor: 'hips-x',
    pos: 'Stand up straight with your arms down to start.',
    tip: 'Stand the phone up about 3 metres in front of you, so it sees you from head to feet.',
  },
};

// English, Danish and German names (Liegestütze = push-ups, Kniebeugen = squats, Klimmzüge = pull-ups, Hampelmänner = jumping jacks;
// armbøjninger = push-ups, knæbøjninger = squats, mavebøjninger = sit-ups,
// armhævninger = pull-ups, sprællemænd = jumping jacks)
export function counterFor(name) {
  const n = name.toLowerCase();
  if (/push|armbøj|liegestütz/.test(n)) return 'pushups';
  if (/squat|knæbøj|kniebeug/.test(n)) return 'squats';
  if (/sit[\s-]?up|crunch|mavebøj/.test(n)) return 'situps';
  if (/pull|chin|armhæv|klimmz/.test(n)) return 'pullups';
  if (/\bdips?\b/.test(n)) return 'dips';
  if (/jack|sprællem|hampelm/.test(n)) return 'jacks';
  return null;
}

/* ---------------- The question before the camera starts ---------------- */

/** Returns true if the camera may start now. */
async function askFirst() {
  const setting = cameraSetting();
  if (setting === 'never') return false;
  if (setting === 'always') return true;
  const firstTime = !localStorage.getItem(READY_KEY);
  const r = await modal({
    title: t('📷 Use the camera to count your reps?'),
    body: `
      <p>${t('The video stays on your phone. It is never saved or sent anywhere.')}</p>
      ${firstTime ? `<p class="small-text">${t('The first time, the camera needs to download about 19 MB. Use Wi-Fi if you can.')}</p>` : ''}
      <div class="menu-list">
        <button class="btn green" data-pick="once">${t('Only this time')}</button>
        <button class="btn" data-pick="always">${t("Every time (don't ask again)")}</button>
        <button class="btn" data-pick="never">${t("Don't use the camera")}</button>
      </div>
      <p class="small-text">${t('You can change this later in the menu: Settings.')}</p>`,
    buttons: [{ label: t('Cancel'), value: null }],
  });
  if (!r || !r.value) return false;
  if (r.value === 'always') setCameraSetting('always');
  if (r.value === 'never') {
    setCameraSetting('never');
    toast(t('OK, no camera. You can turn it back on in the menu: Settings.'), 6000);
    return false;
  }
  return true;
}

/* ---------------- Loading Google's pose tool (once) ---------------- */

let landmarkerPromise = null;
function loadLandmarker() {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const { FilesetResolver, PoseLandmarker } = await import(`${VENDOR}vision_bundle.mjs`);
      const fileset = await FilesetResolver.forVisionTasks(`${VENDOR}wasm`);
      const make = (delegate) => PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${VENDOR}pose_landmarker_lite.task`, delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        // a bit lower than Google's 0.5, so it keeps following you at the bottom of a rep
        minPoseDetectionConfidence: 0.4,
        minPosePresenceConfidence: 0.4,
        minTrackingConfidence: 0.4,
      });
      let lm;
      try { lm = await make('GPU'); } catch { lm = await make('CPU'); }
      localStorage.setItem(READY_KEY, '1');
      return lm;
    })();
    landmarkerPromise.catch(() => { landmarkerPromise = null; }); // try again next time
  }
  return landmarkerPromise;
}

/* ---------------- Counting ---------------- */

function angleAt(lm, [a, b, c], w, h) {
  const ax = lm[a].x * w - lm[b].x * w; const ay = lm[a].y * h - lm[b].y * h;
  const cx = lm[c].x * w - lm[b].x * w; const cy = lm[c].y * h - lm[b].y * h;
  const d = Math.atan2(ay, ax) - Math.atan2(cy, cx);
  let deg = Math.abs((d * 180) / Math.PI);
  if (deg > 180) deg = 360 - deg;
  return deg;
}
const vis = (lm, i) => (lm[i] ? (lm[i].visibility ?? 1) : 0);
const median3 = (a, b, c) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));

/**
 * One rep = from the start position, at least all the way to the other position, and back.
 * A rep does NOT count when:
 *  - the body is in the wrong position (for example standing up during "push-ups"),
 *  - the part that should stay still moved a lot (walking, moving around),
 *  - it was too fast to be a real rep (a jump in the tracking).
 * A rep still counts when the tracking was lost for a moment at the bottom,
 * if you had already gone at least halfway down before it was lost.
 */
export function makeRepCounter(kind) {
  const def = COUNTERS[kind];
  const range = def.high - def.low;
  let reps = 0;
  let side = -1;            // 0 = left side of the body, 1 = right side
  let raw = [];             // the last 3 angles, to remove single jumps
  let smooth = null;
  let mode = 'start';       // 'start' = in the start position, 'away' = in the middle of a rep
  let ready = false;        // true after holding the start position for a moment
  let startSince = null;
  let anchor0 = null;       // where the "still" body part was when the rep began
  let stillAt = null;       // where it was when you started holding still
  let repT = 0; let maxP = 0; let bad = false; let lostDuring = false;
  let lastSeen = 0;

  function lost(t) {
    if (mode === 'away') {
      lostDuring = true;
      if (t - lastSeen > 3000) mode = 'start'; // gone for 3 seconds: forget this rep
    }
    startSince = null;
    raw = [];
  }

  return {
    get reps() { return reps; },
    get ready() { return ready; },
    /** No body found in this frame. */
    lost(t = performance.now()) { lost(t); },
    /** Feed one frame of body points. Returns { counted, missing, posture, ready }. */
    step(lm, w, h, t = performance.now()) {
      // which side of the body to follow: the one the camera sees best (and don't switch too easily)
      const v0 = def.left.reduce((s, i) => s + vis(lm, i), 0);
      const v1 = def.right.reduce((s, i) => s + vis(lm, i), 0);
      if (side < 0) side = v1 > v0 ? 1 : 0;
      else if (side === 0 && v1 > v0 + 0.3) side = 1;
      else if (side === 1 && v0 > v1 + 0.3) side = 0;
      const ids = side ? def.right : def.left;
      // in the middle of a rep, accept a less clear picture (that is where tracking gets hard)
      const need = mode === 'away' ? 0.25 : 0.5;
      if (!ids.every((i) => vis(lm, i) >= need)) { lost(t); return { counted: false, missing: def.parts }; }
      lastSeen = t;

      // the angle, without single jumps, smoothed
      raw.push(angleAt(lm, ids, w, h));
      if (raw.length > 3) raw.shift();
      const a = raw.length === 3 ? median3(raw[0], raw[1], raw[2]) : raw[raw.length - 1];
      smooth = smooth == null ? a : smooth * 0.5 + a * 0.5;
      // p: 0 = start position, 1 = all the way
      const p = def.start === 'high' ? (def.high - smooth) / range : (smooth - def.low) / range;

      // body position (lying flat or standing up)
      const px = (i) => ({ x: lm[i].x * w, y: lm[i].y * h });
      const S = px(side ? P.rShoulder : P.lShoulder);
      const H = px(side ? P.rHip : P.lHip);
      const torso = Math.hypot(S.x - H.x, S.y - H.y) || 1;
      let posture = true;
      if (def.posture) {
        const deg = Math.abs((Math.atan2(S.y - H.y, S.x - H.x) * 180) / Math.PI); // 0..180
        const fromFlat = Math.min(deg, 180 - deg);                                // 0 = lying, 90 = standing
        posture = def.posture[0] === 'flat' ? fromFlat <= def.posture[1] : 90 - fromFlat <= def.posture[1];
      }

      // the part that should stay still
      let A = null;
      if (def.anchor === 'hips-x') A = { x: (px(P.lHip).x + px(P.rHip).x) / 2, y: 0 };
      else if (vis(lm, def.anchor[side]) >= 0.3) A = px(def.anchor[side]);

      let counted = false;
      const moved = (from) => (from && A ? Math.hypot(A.x - from.x, A.y - from.y) / torso : 0);
      if (mode === 'start') {
        if (p <= 0.1 && posture) {
          // you must hold still in the start position for a moment (not walking)
          if (startSince == null) { startSince = t; stillAt = A; }
          else if (moved(stillAt) > 0.25) { startSince = t; stillAt = A; ready = false; }
          if (t - startSince >= 300) ready = true;
          anchor0 = A;
        } else if (!posture) {
          startSince = null;
        }
        if (ready && posture && p >= 0.3) {
          mode = 'away'; repT = t; maxP = p; bad = false; lostDuring = false;
        }
      } else {
        maxP = Math.max(maxP, p);
        if (!posture) bad = true;
        if (moved(anchor0) > 0.3) bad = true;
        if (p <= 0.1) {
          const deepEnough = maxP >= 1 || (maxP >= 0.5 && lostDuring);
          if (!bad && deepEnough && t - repT >= 350) { reps++; counted = true; }
          mode = 'start'; startSince = t; anchor0 = A; stillAt = A;
        }
      }
      return { counted, missing: null, posture, ready };
    },
  };
}

/* ---------------- The camera screen ---------------- */

const LINES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28]];
const PART_WORDS = { arms: 'your arms', legs: 'your legs and feet', body: 'your shoulders, hips and knees' };

/**
 * Opens the camera and counts. Calls onSave(reps) when the person presses "Stop and save".
 */
export async function startCamera(exercise, onSave) {
  const kind = counterFor(exercise.name);
  if (!kind) return;
  if (!(await askFirst())) return;
  const def = COUNTERS[kind];
  const counter = makeRepCounter(kind);
  let lines = localStorage.getItem(LINES_KEY) !== 'off';
  let facing = 'user';
  let stream = null;
  let running = true;
  let lastTime = -1;
  let lastSeenAt = 0;

  const el = document.createElement('div');
  el.className = 'cam';
  el.setAttribute('role', 'dialog');
  const exName = tData(exercise.name);
  el.setAttribute('aria-label', t('Camera counting: {name}', { name: exName }));
  el.innerHTML = `
    <div class="cam-stage">
      <video playsinline muted></video>
      <canvas></canvas>
      <div class="cam-count" aria-live="polite"><b>0</b><span>${esc(inSentence(exName))}</span></div>
      <p class="cam-hint">${t('Loading the camera…')}</p>
    </div>
    <p class="cam-tip">${esc(t(def.tip))}</p>
    <div class="cam-buttons">
      <button class="btn ghost" data-act="cancel">${t('Cancel')}</button>
      <button class="btn ghost" data-act="lines">${lines ? t('Lines: on') : t('Lines: off')}</button>
      <button class="btn ghost" data-act="flip">${t('Flip camera')}</button>
      <button class="btn green" data-act="save">${t('Stop and save')}</button>
    </div>`;
  document.body.appendChild(el);
  document.body.classList.add('cam-open');
  const video = el.querySelector('video');
  const canvas = el.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const $count = el.querySelector('.cam-count b');
  const $hint = el.querySelector('.cam-hint');
  const hint = (t) => { $hint.textContent = t || ''; $hint.hidden = !t; };

  const stopStream = () => { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; };
  const close = () => {
    running = false;
    stopStream();
    el.remove();
    document.body.classList.remove('cam-open');
    document.removeEventListener('visibilitychange', onHide);
  };
  // the camera turns off while the app is in the background, and back on when you return
  const onHide = () => {
    if (!running) return;
    if (document.visibilityState === 'hidden') stopStream();
    else if (!stream) openStream().catch(() => hint(t('The camera could not start again. Press Cancel and try again.')));
  };
  document.addEventListener('visibilitychange', onHide);

  async function openStream() {
    stopStream();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } },
    });
    video.srcObject = stream;
    video.classList.toggle('mirror', facing === 'user');
    canvas.classList.toggle('mirror', facing === 'user');
    await video.play();
  }

  el.querySelector('[data-act="cancel"]').addEventListener('click', close);
  el.querySelector('[data-act="save"]').addEventListener('click', () => {
    const reps = counter.reps;
    close();
    if (reps > 0) onSave(reps);
    else toast(t('No reps were counted, so nothing was saved.'));
  });
  el.querySelector('[data-act="lines"]').addEventListener('click', (e) => {
    lines = !lines;
    localStorage.setItem(LINES_KEY, lines ? 'on' : 'off');
    e.target.textContent = lines ? t('Lines: on') : t('Lines: off');
  });
  el.querySelector('[data-act="flip"]').addEventListener('click', async () => {
    facing = facing === 'user' ? 'environment' : 'user';
    try { await openStream(); } catch { facing = 'user'; }
  });

  // 1. camera
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    hint(t('This browser cannot use the camera. Open HoldOn in Chrome.'));
    return;
  }
  try {
    await openStream();
  } catch (e) {
    if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) {
      hint('');
      el.querySelector('.cam-stage').innerHTML = `
        <div class="cam-help">
          <h3>${t('The camera is blocked')}</h3>
          <p>${t('Chrome was told not to let HoldOn use the camera. To turn it on:')}</p>
          <ol>
            <li>${t('In Chrome: tap the icon to the left of the address (🔒 or ⚙︎), then <b>Permissions</b> or <b>Site settings</b>, then <b>Camera</b> → <b>Allow</b>.')}</li>
            <li>${t('If HoldOn is installed as an app: press and hold the HoldOn icon → <b>App info</b> → <b>Permissions</b> → <b>Camera</b> → <b>Allow</b>.')}</li>
            <li>${t('Then close this and press the camera button again.')}</li>
          </ol>
        </div>`;
    } else if (e && e.name === 'NotFoundError') {
      hint(t('No camera was found on this device.'));
    } else {
      hint(t('The camera could not start. Close other apps that use the camera and try again.'));
    }
    return;
  }

  // 2. Google's pose tool
  hint(localStorage.getItem(READY_KEY) ? t('Getting ready…') : t('Downloading the camera tool (first time only, about 19 MB)…'));
  let landmarker;
  try {
    landmarker = await loadLandmarker();
  } catch (e) {
    console.warn(e);
    hint(t('The camera tool could not load. Check your internet and try again.'));
    return;
  }
  if (!running) return;
  hint(t('Get into position. Counting starts when I can see you.'));

  // 3. every frame: find the body, count, draw
  const loop = () => {
    if (!running) return;
    if (stream && video.readyState >= 2 && video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      const w = video.videoWidth; const h = video.videoHeight;
      if (canvas.width !== w) { canvas.width = w; canvas.height = h; }
      const now = performance.now();
      const res = landmarker.detectForVideo(video, now);
      ctx.clearRect(0, 0, w, h);
      const lm = res.landmarks && res.landmarks[0];
      if (!lm) {
        counter.lost(now);
        if (now - lastSeenAt > 700) hint(t("I can't see you. Move back so your whole body is in the picture."));
      } else {
        const r = counter.step(lm, w, h, now);
        if (!r.missing) lastSeenAt = now;
        if (r.missing) { if (now - lastSeenAt > 700) hint(t("I can't see {part}. Move the phone back a little.", { part: t(PART_WORDS[r.missing]) })); }
        else if (!r.posture && def.pos) hint(t(def.pos));
        else if (!r.ready) hint(t('Hold still in the start position…'));
        else hint('');
        if (r.counted) {
          $count.textContent = counter.reps;
          $count.parentElement.classList.remove('pop');
          void $count.offsetWidth; // restart the little "pop" animation
          $count.parentElement.classList.add('pop');
          if (navigator.vibrate) navigator.vibrate(60);
        }
        if (lines) {
          ctx.lineWidth = Math.max(3, w / 160);
          ctx.strokeStyle = 'rgba(61, 220, 132, .9)';
          LINES.forEach(([a, b]) => {
            if ((lm[a].visibility ?? 1) < 0.5 || (lm[b].visibility ?? 1) < 0.5) return;
            ctx.beginPath();
            ctx.moveTo(lm[a].x * w, lm[a].y * h);
            ctx.lineTo(lm[b].x * w, lm[b].y * h);
            ctx.stroke();
          });
        }
      }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
