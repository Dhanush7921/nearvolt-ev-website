// Website sign-in: Firebase Authentication holds accounts, passwords and sessions. Nothing here stores or logs a
// password or token. Without a Firebase configuration no request is made and nobody can be signed in.
import { useEffect, useSyncExternalStore } from 'react';
import type { ConfirmationResult, User } from 'firebase/auth';
import { authConfigured, phoneAuthEnabled } from '../config/firebase';
import { site } from '../config/site';
import { track } from './analytics';

export type AuthUser = { uid: string; email: string; phone: string; name: string; emailVerified: boolean; google: boolean };
export type AuthState =
  | { status: 'unconfigured' | 'loading' | 'error'; user: null }
  | { status: 'signed-out'; user: null; justLeft?: boolean }
  | { status: 'signed-in'; user: AuthUser };

let state: AuthState = { status: authConfigured ? 'loading' : 'unconfigured', user: null };
const listeners = new Set<() => void>();
const set = (s: AuthState) => {
  state = s;
  listeners.forEach((l) => l());
};
/** Tells open tabs that have not loaded the Firebase SDK that somebody signed in. Carries no account details. */
const news = typeof BroadcastChannel === 'function' ? new BroadcastChannel('nv-signed-in') : null;
/**
 * Google accounts made while the project kept one account per sign-in method have no address of their own, only the one
 * on their Google entry. Google has already confirmed that address, so it counts as verified. Code.gs applies the same rule.
 * Accounts made with a mobile number have no address at all; `phone` is set only after Firebase checked the SMS code.
 */
const signedIn = (u: User) => {
  const google = u.providerData.find((p) => p.providerId === 'google.com');
  const user = { uid: u.uid, email: u.email || google?.email || '', phone: u.phoneNumber || '', name: u.displayName || google?.displayName || '', emailVerified: u.email ? u.emailVerified : !!google?.email, google: !!google };
  set({ status: 'signed-in', user });
  news?.postMessage(1);
  return user;
};

type Client = typeof import('./firebase-client');
let client: Promise<Client> | null = null;
let leaving = false;

function start() {
  if (!authConfigured || client) return;
  client = import('./firebase-client');
  client.then(
    (c) =>
      c.onUser(
        (u) => {
          if (u) signedIn(u);
          else set({ status: 'signed-out', user: null, justLeft: leaving });
          leaving = false;
        },
        () => set({ status: 'error', user: null }),
      ),
    () => set({ status: 'error', user: null }),
  );
}
const ready = () => {
  start();
  return client ?? Promise.reject(new Error('Firebase is not configured'));
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Account state. The Firebase SDK is downloaded the first time a page uses this. */
export function useAuth(): AuthState {
  useEffect(start, []);
  return useSyncExternalStore(subscribe, () => state);
}

/** Whether Firebase left a session in this browser (IndexedDB, or localStorage as its fallback). Reads key names only. */
async function savedSession(): Promise<boolean> {
  const isUser = (k: unknown) => String(k).startsWith('firebase:authUser:');
  try {
    if (Object.keys(localStorage).some(isUser)) return true;
  } catch {
    /* storage is blocked */
  }
  try {
    if (!indexedDB.databases) return true; // cannot look without creating it: let Firebase answer
    if (!(await indexedDB.databases()).some((d) => d.name === 'firebaseLocalStorageDb')) return false;
    return await new Promise((done) => {
      const open = indexedDB.open('firebaseLocalStorageDb');
      open.onerror = () => done(true);
      open.onsuccess = () => {
        const db = open.result;
        const end = (found: boolean) => (db.close(), done(found));
        try {
          const keys = db.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAllKeys();
          keys.onsuccess = () => end(keys.result.some(isUser));
          keys.onerror = () => end(true);
        } catch {
          end(false); // no store yet, so nothing was saved
        }
      };
    });
  } catch {
    return false;
  }
}

const NOBODY: AuthState = { status: 'signed-out', user: null };
let nobodySaved = false;
/**
 * The same account state for the header, which is on every page. Visitors without a saved session are signed out, so
 * they do not download the Firebase SDK; with one, the shared start() above confirms it.
 */
export function useHeaderAuth(): AuthState {
  useEffect(() => {
    const look = async () => {
      if (!authConfigured || client || document.visibilityState !== 'visible') return;
      if (await savedSession()) return start();
      nobodySaved = true;
      listeners.forEach((l) => l());
    };
    void look();
    document.addEventListener('visibilitychange', look); // signed in in another tab
    news?.addEventListener('message', look); // or in another window, while this one stays in view
    return () => {
      document.removeEventListener('visibilitychange', look);
      news?.removeEventListener('message', look);
    };
  }, []);
  return useSyncExternalStore(subscribe, () => (state.status === 'loading' && nobodySaved ? NOBODY : state));
}
/** May open protected pages: signed in, with a confirmed email address, or with a confirmed mobile number and no address. */
export const isVerified = (s: AuthState): s is Extract<AuthState, { status: 'signed-in' }> => s.status === 'signed-in' && (s.user.email ? s.user.emailVerified : !!s.user.phone);

const returnUrl = () => `${window.location.origin}${site.base}sign-in/`;

export const signInWithGoogle = async () => {
  await (await ready()).google();
  track('login', { method: 'google' });
};
export const signInWithEmail = async (email: string, password: string) => {
  await (await ready()).emailSignIn(email, password);
  track('login', { method: 'email' });
};
export const createAccount = async (email: string, password: string) => {
  const c = await ready();
  await c.emailSignUp(email, password);
  await c.sendVerification(returnUrl());
};
export type SentCode = ConfirmationResult;
export const PHONE_SOON = 'Phone sign-in will be available soon.';
export const sendPhoneCode = async (...args: Parameters<Client['sendCode']>): Promise<SentCode> => {
  if (!phoneAuthEnabled) throw Object.assign(new Error(PHONE_SOON), { code: 'auth/billing-not-enabled' });
  return (await ready()).sendCode(...args);
};
/** Messages for a request that did not send a code. The console's switches and plan decide some of these. */
export const phoneSendMessage = (e: unknown) => {
  const { code = '', message = '' } = (e ?? {}) as { code?: string; message?: string };
  if (code === 'auth/operation-not-allowed' && /region/i.test(message)) return 'SMS codes are not available for this country code. Please use Google or email.';
  if (/operation-not-allowed|billing-not-enabled/.test(code)) return `${PHONE_SOON} Please use Google or email for now.`;
  return code in MESSAGES ? authMessage(e) : 'The SMS code could not be sent. Please try again later, or use Google or email.';
};
export const cancelPhoneCode = () => void client?.then((c) => c.cancelCode(), () => {});
/** Signs the person in. Firebase creates the account the first time a number is confirmed. */
export const confirmPhoneCode = async (sent: SentCode, code: string) => {
  await sent.confirm(code);
  track('login', { method: 'phone' });
};
export const resendVerification = async () => (await ready()).sendVerification(returnUrl());
export const resetPassword = async (email: string) => {
  try {
    await (await ready()).sendReset(email, returnUrl());
  } catch (e) {
    if ((e as { code?: string }).code !== 'auth/user-not-found') throw e; // do not reveal who has an account
  }
};
export const checkVerified = async () => {
  return signedIn(await (await ready()).refresh()).emailVerified;
};
export const leave = async () => {
  const c = await ready();
  leaving = true;
  try {
    await c.endSession();
    if (state.status === 'signed-in') set({ status: 'signed-out', user: null, justLeft: true }); // before the listener reports it
  } catch (e) {
    leaving = false;
    throw e;
  }
};
export const getIdToken = async () => (await ready()).idToken();

const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'That email and password do not match an account. If you joined with Google, use “Continue with Google”.',
  'auth/email-already-in-use': 'An account with this email already exists. Sign in instead, or use “Forgot password?”.',
  'auth/invalid-email': 'Enter an email address like name@example.com.',
  'auth/weak-password': 'Choose a stronger password with at least 8 characters.',
  'auth/password-does-not-meet-requirements': 'Choose a stronger password: mix upper and lower case letters, numbers and symbols.',
  'auth/user-disabled': 'This account has been disabled. Please contact us.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes, then try again.',
  'auth/network-request-failed': 'We could not reach the sign-in service. Check your connection and try again.',
  'auth/popup-closed-by-user': 'The Google window was closed before sign-in finished. You are not signed in.',
  'auth/cancelled-popup-request': 'Another Google window was opened. Please finish signing in there.',
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site and try again.',
  'auth/account-exists-with-different-credential': 'This email already uses another sign-in method. Sign in with your email and password.',
  'auth/user-token-expired': 'Your session has ended. Please sign in again.',
  'auth/no-current-user': 'Your session has ended. Please sign in again.',
  'auth/unauthorized-domain': 'Sign-in is not enabled for this website address yet.',
  'auth/unauthorized-continue-uri': 'Emails cannot be sent from this website address yet.',
  'auth/operation-not-allowed': 'This sign-in method is not enabled yet.',
};
Object.assign(MESSAGES, {
  'auth/invalid-phone-number': 'That mobile number is not valid. Check the country code and the number.',
  'auth/invalid-verification-code': 'That code is not correct. Check the SMS and try again.',
  'auth/code-expired': 'That code has expired. Use “Resend code” to get a new one.',
  'auth/quota-exceeded': 'No more SMS codes can be sent right now. Try again later, or use Google or email.',
  'auth/captcha-check-failed': 'The security check did not pass, so no code was sent. Please try again.',
  'auth/recaptcha-not-loaded': 'The security check did not load, so no code was sent. Check your connection, allow google.com if you block it, then try again.',
  'auth/phone-cancelled': 'Sign-in was cancelled. You are not signed in.',
});
MESSAGES['auth/invalid-verification-id'] = MESSAGES['auth/code-expired'];
MESSAGES['auth/wrong-password'] = MESSAGES['auth/user-not-found'] = MESSAGES['auth/invalid-credential'];

export function authMessage(e: unknown) {
  const code = (e as { code?: string } | null)?.code || '';
  return MESSAGES[code] || `The sign-in service had a problem, so nothing changed. Please try again.${code ? ` (${code.replace('auth/', '')})` : ''}`;
}
