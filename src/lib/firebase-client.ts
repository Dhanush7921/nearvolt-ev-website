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
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { authEmulatorUrl, firebaseConfig } from '../config/firebase';

// Local persistence keeps the person signed in after a refresh and after closing the browser.
const auth = initializeAuth(initializeApp(firebaseConfig), {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
  popupRedirectResolver: browserPopupRedirectResolver,
});
if (authEmulatorUrl) connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true });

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
export const endSession = () => signOut(auth);
export const idToken = () => current().getIdToken();
/** Reads the account again, for example after the email link was opened. A new token then carries the new state. */
export const refresh = async () => {
  await reload(current());
  await current().getIdToken(true);
  return current();
};
