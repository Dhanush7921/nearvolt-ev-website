// The only file that imports the Firebase SDK. It is loaded by the account pages, and by the header
// when this browser has a saved session, so other visits stay light.
import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  RecaptchaVerifier,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import { authEmulatorUrl, firebaseConfig } from '../config/firebase';

// Local persistence keeps the person signed in after a refresh and after closing the browser.
const auth = initializeAuth(initializeApp(firebaseConfig), {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
  popupRedirectResolver: browserPopupRedirectResolver,
});
if (authEmulatorUrl) {
  connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true });
  auth.settings.appVerificationDisabledForTesting = false; // the SDK turns reCAPTCHA off for emulators; keep it on, as in production
}

const current = () => {
  if (!auth.currentUser) throw Object.assign(new Error('Not signed in'), { code: 'auth/no-current-user' });
  return auth.currentUser;
};

export const onUser = (cb: (u: User | null) => void, onError: (e: Error) => void) => onAuthStateChanged(auth, cb, onError);
export const google = () => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, provider);
};
export const emailSignIn = (email: string, password: string) => signInWithEmailAndPassword(auth, email, password);
export const emailSignUp = (email: string, password: string) => createUserWithEmailAndPassword(auth, email, password);
export const sendVerification = (returnUrl: string) => sendEmailVerification(current(), { url: returnUrl });
export const sendReset = (email: string, returnUrl: string) => sendPasswordResetEmail(auth, email, { url: returnUrl });

const coded = (code: string) => Object.assign(new Error(code), { code });
let stopSending: ((e: Error) => void) | null = null;
/** Ends a security check or request that is still open. The waiting sendCode call then fails with auth/phone-cancelled. */
export const cancelCode = () => stopSending?.(coded('auth/phone-cancelled'));

/**
 * Shows Firebase's reCAPTCHA in `box`, waits for the person to pass it, then asks Firebase to text a code.
 * Each request gets a new reCAPTCHA, because an answer works only once.
 */
export async function sendCode(phone: string, box: HTMLElement, on: { shown: () => void; passed: () => void }): Promise<ConfirmationResult> {
  cancelCode();
  const holder = box.appendChild(document.createElement('div'));
  const stopped = new Promise<never>((_, reject) => (stopSending = reject));
  const mine = stopSending;
  const verifier = new RecaptchaVerifier(auth, holder, {
    size: box.clientWidth < 304 ? 'compact' : 'normal',
    theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    callback: on.passed,
    'error-callback': () => mine?.(coded('auth/captcha-check-failed')),
  });
  const send = async () => {
    await verifier.render().catch((e) => {
      throw e?.code === 'auth/internal-error' || e?.code === 'auth/network-request-failed' ? coded('auth/recaptcha-not-loaded') : e;
    });
    on.shown();
    return signInWithPhoneNumber(auth, phone, verifier);
  };
  const sending = send();
  sending.catch(() => {}); // after a cancel nobody waits for it any more
  try {
    return await Promise.race([sending, stopped]);
  } finally {
    if (stopSending === mine) stopSending = null;
    try {
      verifier.clear();
    } catch {
      /* it never finished loading */
    }
    holder.remove();
  }
}

export const endSession = () => signOut(auth);
export const idToken = () => current().getIdToken();
/** Reads the account again, for example after the email link was opened. A new token then carries the new state. */
export const refresh = async () => {
  await reload(current());
  await current().getIdToken(true);
  return current();
};
