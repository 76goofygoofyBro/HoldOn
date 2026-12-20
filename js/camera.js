// Counts reps with the camera. Uses Google's MediaPipe Pose (in vendor/mediapipe, Apache 2.0 licence).
// Everything runs on the phone: the video is never saved or sent anywhere.
import { esc, modal, toast } from './ui.js';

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

// angle: [a, b, c] = the angle at b. start = the position you start in; one rep = away and back again.
const COUNTERS = {
  pushups: {
    left: [P.lShoulder, P.lElbow, P.lWrist], right: [P.rShoulder, P.rElbow, P.rWrist],
    start: 'high', low: 100, high: 150, parts: 'arms',
    tip: 'Put the phone on the floor, about 2 metres to your side, so it sees your whole body from the side.',
  },
  squats: {
    left: [P.lHip, P.lKnee, P.lAnkle], right: [P.rHip, P.rKnee, P.rAnkle],
    start: 'high', low: 110, high: 160, parts: 'legs',
    tip: 'Stand the phone up about 2–3 metres away, from the side or the front, so it sees you from head to feet.',
  },
  situps: {
    left: [P.lShoulder, P.lHip, P.lKnee], right: [P.rShoulder, P.rHip, P.rKnee],
    start: 'high', low: 75, high: 110, parts: 'body',
    tip: 'Put the phone on the floor about 2 metres to your side, so it sees you from the side.',
  },
  pullups: {
    left: [P.lShoulder, P.lElbow, P.lWrist], right: [P.rShoulder, P.rElbow, P.rWrist],
    start: 'high', low: 90, high: 150, parts: 'arms',
    tip: 'Put the phone 2–3 metres in front of the bar, a bit low, so it sees you and the bar. Start hanging with straight arms.',
  },
  dips: {
    left: [P.lShoulder, P.lElbow, P.lWrist], right: [P.rShoulder, P.rElbow, P.rWrist],
    start: 'high', low: 100, high: 150, parts: 'arms',
    tip: 'Put the phone about 2 metres to your side, so it sees your arms and body from the side.',
  },
  jacks: {
    left: [P.lHip, P.lShoulder, P.lWrist], right: [P.rHip, P.rShoulder, P.rWrist],
    start: 'low', low: 50, high: 130, parts: 'arms',
    tip: 'Stand the phone up about 3 metres in front of you, so it sees you from head to feet.',
  },
};

export function counterFor(name) {
  const n = name.toLowerCase();
  if (/push/.test(n)) return 'pushups';
  if (/squat/.test(n)) return 'squats';
  if (/sit[\s-]?up|crunch/.test(n)) return 'situps';
  if (/pull|chin/.test(n)) return 'pullups';
  if (/\bdips?\b/.test(n)) return 'dips';
  if (/jack/.test(n)) return 'jacks';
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
    title: '📷 Use the camera to count your reps?',
    body: `
      <p>The video stays on your phone. It is never saved or sent anywhere.</p>
      ${firstTime ? '<p class="small-text">The first time, the camera needs to download about 19 MB. Use Wi-Fi if you can.</p>' : ''}
      <div class="menu-list">
        <button class="btn green" data-pick="once">Only this time</button>
        <button class="btn" data-pick="always">Every time (don't ask again)</button>
        <button class="btn" data-pick="never">Don't use the camera</button>
      </div>
      <p class="small-text">You can change this later in the menu: Camera.</p>`,
    buttons: [{ label: 'Cancel', value: null }],
  });
  if (!r || !r.value) return false;
  if (r.value === 'always') setCameraSetting('always');
  if (r.value === 'never') {
    setCameraSetting('never');
    toast('OK, no camera. You can turn it back on in the menu: Camera.', 6000);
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
const seen = (lm, ids) => ids.every((i) => lm[i] && (lm[i].visibility ?? 1) > 0.5);

/** One rep = from the start position to the other position and back. */
export function makeRepCounter(kind) {
  const def = COUNTERS[kind];
  let state = def.start;   // where you are now: 'high' or 'low'
  let away = false;        // have you been to the other position?
  let smooth = null;
  let reps = 0;
  return {
    get reps() { return reps; },
    /** Feed one frame of body points. Returns { counted, angle, missing }. */
    step(lm, w, h) {
      const side = [def.left, def.right]
        .map((ids) => ({ ids, vis: ids.reduce((s, i) => s + (lm[i]?.visibility ?? 0), 0) }))
        .sort((x, y) => y.vis - x.vis)[0].ids;
      if (!seen(lm, side)) return { counted: false, angle: null, missing: def.parts };
      const a = angleAt(lm, side, w, h);
      smooth = smooth == null ? a : smooth * 0.6 + a * 0.4;
      if (smooth >= def.high) state = 'high';
      else if (smooth <= def.low) state = 'low';
      let counted = false;
      if (state !== def.start) away = true;
      else if (away) { away = false; reps++; counted = true; }
      return { counted, angle: smooth, missing: null };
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

  const el = document.createElement('div');
  el.className = 'cam';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', `Camera counting: ${exercise.name}`);
  el.innerHTML = `
    <div class="cam-stage">
      <video playsinline muted></video>
      <canvas></canvas>
      <div class="cam-count" aria-live="polite"><b>0</b><span>${esc(exercise.name.toLowerCase())}</span></div>
      <p class="cam-hint">Loading the camera…</p>
    </div>
    <p class="cam-tip">${esc(def.tip)}</p>
    <div class="cam-buttons">
      <button class="btn ghost" data-act="cancel">Cancel</button>
      <button class="btn ghost" data-act="lines">${lines ? 'Lines: on' : 'Lines: off'}</button>
      <button class="btn ghost" data-act="flip">Flip camera</button>
      <button class="btn green" data-act="save">Stop and save</button>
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
    else if (!stream) openStream().catch(() => hint('The camera could not start again. Press Cancel and try again.'));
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
    else toast('No reps were counted, so nothing was saved.');
  });
  el.querySelector('[data-act="lines"]').addEventListener('click', (e) => {
    lines = !lines;
    localStorage.setItem(LINES_KEY, lines ? 'on' : 'off');
    e.target.textContent = lines ? 'Lines: on' : 'Lines: off';
  });
  el.querySelector('[data-act="flip"]').addEventListener('click', async () => {
    facing = facing === 'user' ? 'environment' : 'user';
    try { await openStream(); } catch { facing = 'user'; }
  });

  // 1. camera
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    hint('This browser cannot use the camera. Open HoldOn in Chrome.');
    return;
  }
  try {
    await openStream();
  } catch (e) {
    if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) {
      hint('');
      el.querySelector('.cam-stage').innerHTML = `
        <div class="cam-help">
          <h3>The camera is blocked</h3>
          <p>Chrome was told not to let HoldOn use the camera. To turn it on:</p>
          <ol>
            <li>In Chrome: tap the icon to the left of the address (🔒 or ⚙︎), then <b>Permissions</b> or <b>Site settings</b>, then <b>Camera</b> → <b>Allow</b>.</li>
            <li>If HoldOn is installed as an app: press and hold the HoldOn icon → <b>App info</b> → <b>Permissions</b> → <b>Camera</b> → <b>Allow</b>.</li>
            <li>Then close this and press the camera button again.</li>
          </ol>
        </div>`;
    } else if (e && e.name === 'NotFoundError') {
      hint('No camera was found on this device.');
    } else {
      hint('The camera could not start. Close other apps that use the camera and try again.');
    }
    return;
  }

  // 2. Google's pose tool
  hint(localStorage.getItem(READY_KEY) ? 'Getting ready…' : 'Downloading the camera tool (first time only, about 19 MB)…');
  let landmarker;
  try {
    landmarker = await loadLandmarker();
  } catch (e) {
    console.warn(e);
    hint('The camera tool could not load. Check your internet and try again.');
    return;
  }
  if (!running) return;
  hint('Get into position. Counting starts when I can see you.');

  // 3. every frame: find the body, count, draw
  const loop = () => {
    if (!running) return;
    if (stream && video.readyState >= 2 && video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      const w = video.videoWidth; const h = video.videoHeight;
      if (canvas.width !== w) { canvas.width = w; canvas.height = h; }
      const res = landmarker.detectForVideo(video, performance.now());
      ctx.clearRect(0, 0, w, h);
      const lm = res.landmarks && res.landmarks[0];
      if (!lm) {
        hint("I can't see you. Move back so your whole body is in the picture.");
      } else {
        const r = counter.step(lm, w, h);
        if (r.missing) hint(`I can't see ${PART_WORDS[r.missing]}. Move the phone back a little.`);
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
