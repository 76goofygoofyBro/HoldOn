# HoldOn

A free app to **quit a habit** (like social media) and **get stronger** (like 12 pull-ups).
It's a web app you can install (a "PWA"): it works on **Android phones** and **PCs**, costs **$0**,
and has no "unknown app" warnings.

## What's in it
- **Login screen** the first time: **Try it first** (no account, saved on this device only),
  **Continue with Google**, or **email + password** (make an account / log in / forgot password).
  Progress made while trying it moves into the account when someone makes one or logs in.
- **Quit a habit:** a clock of how long you've held on, "I slipped" button, best record.
- **Training:** a goal (e.g. 12 pull-ups), save your best set, a plan for each week.
- **The wheel:** spin for a random challenge, add or remove your own options.
- **"I want it!" button:** when you get the urge, the wheel gives you an exercise instead.
- **Progress circles**, **badges**, **dark look**, **works offline**.

## Try it on your PC
```powershell
powershell -ExecutionPolicy Bypass -File tools\serve.ps1
```
Then open **http://localhost:8123** in Chrome or Edge. Stop it with Ctrl+C.

## Files
| File | What it does |
|---|---|
| `index.html` | the page |
| `css/style.css` | the look |
| `js/app.js` | start, tabs, home screen, badges, menu, install button |
| `js/habits.js` | quit-a-habit |
| `js/training.js` | training |
| `js/wheel.js` | the wheel |
| `js/auth.js` | login and online saving |
| `js/firebase-config.js` | Firebase settings (empty until set up) |
| `js/store.js` | keeps and saves all data |
| `js/ui.js` | small helpers (rings, pop-ups, messages) |
| `manifest.webmanifest`, `sw.js`, `icons/` | make it installable and work offline |
| `firestore.rules` | online saving rule: each person can only see their own progress |
| `privacy.html` | the privacy page: what is saved, why, and how to delete it |
| `js/profile.js` | settings: units (kg/cm or lb/ft-in), age 13–100, weight, height, goal; first-time screen; goal suggestions |
| `js/week.js` | week summary on Home: last week's training days, clean days, challenges, sets, best sets and urges; shown from Monday until closed with ✕ (not in your first week) |
| `js/online.js` | who's online, for everyone who is logged in: online now, today, in total, and people per day (14 days). Notes with no name or email: `presence/{uid}` (last seen, every 5 min) and `visits/{day}_{uid}`; numbers kept 5 min on the device to save free reads |
| `js/i18n.js` | languages: `t('English text')` gives the text in the chosen language (English, Danish or German, saved on the device); `tData()` shows the ready-made names in Danish |
| `js/i18n-da.js` | the Danish texts (English text → Danish text) |
| `js/i18n-de.js` | the German texts (English text → German text) |
| `js/reminder.js` | daily reminder with no server: Chrome's periodic background sync wakes `sw.js` about once a day (Android, app installed); skipped on days you trained and at night |
| `js/weight.js` | optional weight graph on Home (off until turned on in Settings); no goals, only you see it |
| `js/streak.js` | streak calendar on Home: last 5 weeks, orange = trained, ✓ = no slips, days in a row |
| `js/rest.js` | rest timer between sets (30/60/90 s, +15 s, Skip); vibrates and beeps when the time is up |
| `js/camera.js` | counts reps with the camera (push-ups, squats, sit-ups, pull-ups, dips, jumping jacks); asks first; video stays on the phone |
| `vendor/mediapipe/` | Google's MediaPipe Pose tool + "lite" body model (Apache 2.0, see `LICENSE` and `NOTICE` there), about 19 MB, only downloaded by people who use the camera |
| `tools/serve.ps1` | runs the app on this PC for testing |
| `tools/make-icons.ps1` | draws the app icons |

## Still to do
(The exact steps, who does what, and the rules are in **GUIDE.html** on the owner's PC. It is not put online.)

1. **Switch on login:** an adult (18+) makes a free Firebase project, turns on *Google* and
   *Email/Password* sign-in and Firestore (rules in `firestore.rules`), and the settings go into
   `js/firebase-config.js`. The code for both kinds of login is already in the app.
2. **Put it online** with GitHub Pages and make the **QR code**.
3. After login works: see **how many people are online**.
4. Later: premium version.

Updates reach phones by themselves: when online, the app always loads the newest files.
If you add a new file, add it to the `FILES` list in `sw.js` too, so it also works offline.
