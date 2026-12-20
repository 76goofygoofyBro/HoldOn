// Login. With Firebase filled in: Google login or email + password, and progress is saved online
// (same on phone and PC). Without it: just a name, saved on this device.
import { firebaseConfig } from './firebase-config.js';
import { getState, update, replaceState, resetAll, setCloudSaver } from './store.js';
import { t } from './i18n.js';

const FIREBASE_VERSION = '11.0.2';
export const cloudEnabled = !!(firebaseConfig && firebaseConfig.apiKey);

let fb = null;
let pendingName = null; // the name typed when making a new email account

/** Whether online saving works: state 'idle' | 'ok' | 'error'. Shown in the menu. */
export const cloudStatus = { state: 'idle', at: 0, code: '' };
let problemHandler = null;
export function onCloudProblem(fn) { problemHandler = fn; }
function cloudFailed(e) {
  console.warn('Online saving problem', e);
  cloudStatus.state = 'error';
  cloudStatus.code = (e && e.code) || '';
  if (problemHandler) problemHandler(e);
}
function cloudWorked() {
  cloudStatus.state = 'ok';
  cloudStatus.at = Date.now();
  cloudStatus.code = '';
}

async function loadFirebase() {
  if (fb) return fb;
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/`;
  const [appM, authM, fsM] = await Promise.all([
    import(`${base}firebase-app.js`),
    import(`${base}firebase-auth.js`),
    import(`${base}firebase-firestore.js`),
  ]);
  const app = appM.initializeApp(firebaseConfig);
  const auth = authM.getAuth(app);
  let db;
  try {
    db = fsM.initializeFirestore(app, { localCache: fsM.persistentLocalCache() }); // works offline
  } catch {
    db = fsM.getFirestore(app);
  }
  fb = { authM, fsM, auth, db };
  return fb;
}

/** The online database and who is logged in, or null (not logged in / not loaded). For js/online.js. */
export function cloud() {
  if (!fb || !fb.auth.currentUser) return null;
  return { fsM: fb.fsM, db: fb.db, uid: fb.auth.currentUser.uid };
}

/** Deletes your "who's online" notes (see js/online.js). Best effort: an error here does not stop the rest. */
async function deleteOnlineNotes(fsM, db, uid) {
  const visits = await fsM.getDocs(fsM.query(fsM.collection(db, 'visits'), fsM.where('uid', '==', uid)));
  await Promise.all([
    fsM.deleteDoc(fsM.doc(db, 'presence', uid)),
    ...visits.docs.map((d) => fsM.deleteDoc(d.ref)),
  ]);
}

/** Calls onUser(user or null) now and every time the login changes. */
export async function watchUser(onUser) {
  if (!cloudEnabled) {
    onUser(getState().user);
    return;
  }
  try {
    const { authM, auth } = await loadFirebase();
    authM.onAuthStateChanged(auth, async (u) => {
      if (!u) {
        setCloudSaver(null);
        onUser(null);
        return;
      }
      await connectCloud(u);
      onUser(getState().user);
    });
  } catch (e) {
    // No internet on the very first start, or Firebase could not load
    console.warn('Login service could not load', e);
    onUser(getState().user && getState().user.mode === 'cloud' ? getState().user : null, e);
  }
}

let saveTimer = null; // the next online save (waits 1.2 s so many small changes become one save)

async function connectCloud(u) {
  const { fsM, db } = fb;
  const ref = fsM.doc(db, 'users', u.uid);
  let cloud = null;
  try {
    const snap = await fsM.getDoc(ref);
    if (snap.exists()) cloud = JSON.parse(snap.data().data);
    cloudWorked();
  } catch (e) {
    cloudFailed(e);
  }
  const local = getState();
  const localIsOtherUser = local.user && local.user.mode === 'cloud' && local.user.uid !== u.uid;
  if (localIsOtherUser) resetAll();
  const localNow = getState();
  const localIsMine = localNow.user && localNow.user.uid === u.uid;
  if (cloud && (!localIsMine || (cloud.updatedAt || 0) >= (localNow.updatedAt || 0))) replaceState(cloud);

  const save = (st) => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      fsM.setDoc(ref, { data: JSON.stringify(st), updatedAt: st.updatedAt })
        .then(cloudWorked, cloudFailed);
    }, 1200);
  };
  setCloudSaver(save);
  const provider = u.providerData.some((p) => p.providerId === 'google.com') ? 'google' : 'email';
  const keptName = getState().user && getState().user.uid === u.uid ? getState().user.name : '';
  const name = pendingName || keptName || u.displayName || (u.email || '').split('@')[0] || 'Friend';
  pendingName = null;
  // this also saves (data from before the login moves into the account)
  update((s) => {
    s.user = { name, mode: 'cloud', provider, uid: u.uid, email: u.email || '', photo: u.photoURL || '' };
  });
}

export async function signInWithGoogle() {
  const { authM, auth } = await loadFirebase();
  const provider = new authM.GoogleAuthProvider();
  try {
    await authM.signInWithPopup(auth, provider);
  } catch (e) {
    if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) {
      await authM.signInWithRedirect(auth, provider);
    } else if (e && e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
      throw e;
    }
  }
}

/** Make a new account with email + password. */
export async function signUpWithEmail(name, email, password) {
  const { authM, auth } = await loadFirebase();
  pendingName = name;
  try {
    const cred = await authM.createUserWithEmailAndPassword(auth, email, password);
    authM.updateProfile(cred.user, { displayName: name }).catch(() => {});
  } catch (e) {
    pendingName = null;
    throw e;
  }
}

export async function signInWithEmail(email, password) {
  const { authM, auth } = await loadFirebase();
  await authM.signInWithEmailAndPassword(auth, email, password);
}

/** Sends a "make a new password" email. */
export async function resetPassword(email) {
  const { authM, auth } = await loadFirebase();
  await authM.sendPasswordResetEmail(auth, email);
}

/** Turns Firebase error codes into simple words. */
export function friendlyError(e) {
  const code = (e && e.code) || '';
  const words = {
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/wrong-password': 'Wrong email or password.',
    'auth/user-not-found': 'Wrong email or password.',
    'auth/invalid-email': "That email doesn't look right.",
    'auth/missing-email': 'Type your email first.',
    'auth/missing-password': 'Type your password.',
    'auth/email-already-in-use': 'There is already an account with this email. Log in instead.',
    'auth/weak-password': 'The password must be at least 6 characters.',
    'auth/too-many-requests': 'Too many tries. Wait a little and try again.',
    'auth/network-request-failed': 'No internet. Check your connection and try again.',
    'auth/operation-not-allowed': 'This way of logging in is not switched on yet.',
    'auth/requires-recent-login': 'For safety, log out and log in again, then try once more.',
  };
  return t(words[code] || 'Something went wrong. Please try again.');
}

/**
 * Deletes the account and all its saved progress for good (online and on this device).
 * Google asks for a recent login before an account can be deleted: then this throws
 * an error with code 'auth/requires-recent-login'.
 */
export async function deleteAccount() {
  const { authM, fsM, auth, db } = await loadFirebase();
  const u = auth.currentUser;
  if (!u) throw Object.assign(new Error('Not logged in'), { code: 'auth/no-current-user' });
  setCloudSaver(null); // stop saving while we delete
  clearTimeout(saveTimer); // and drop a save that is still waiting
  try {
    await deleteOnlineNotes(fsM, db, u.uid).catch((e) => console.warn("Could not delete the who's online notes", e && e.code));
    await fsM.deleteDoc(fsM.doc(db, 'users', u.uid));
    await authM.deleteUser(u);
  } catch (e) {
    connectCloud(u); // could not delete: keep saving as before
    throw e;
  }
  resetAll();
}

export function startLocal(name) {
  update((s) => { s.user = { name, mode: 'local' }; });
}

export async function signOut() {
  if (cloudEnabled && fb) {
    setCloudSaver(null);
    await fb.authM.signOut(fb.auth);
  }
  resetAll(); // progress stays safe online; this device starts empty
}
