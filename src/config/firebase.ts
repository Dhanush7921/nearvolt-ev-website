// Firebase Authentication settings for the website, filled from build-time variables (see .env.example).
// These four values identify the Firebase project. They are public by design and are not credentials.
// Never add a service-account key, private key or OAuth client secret here: this file ends up in the browser.
const env = import.meta.env;

/** An unset value, or a value that still starts with PLACEHOLDER, means "not configured". */
const read = (v?: string) => (v && !/^PLACEHOLDER/i.test(v.trim()) ? v.trim() : '');

export const firebaseConfig = {
  apiKey: read(env.VITE_FIREBASE_API_KEY),
  authDomain: read(env.VITE_FIREBASE_AUTH_DOMAIN),
  projectId: read(env.VITE_FIREBASE_PROJECT_ID),
  appId: read(env.VITE_FIREBASE_APP_ID),
};
export const authConfigured = Object.values(firebaseConfig).every(Boolean);

/** Mobile number sign-in stays off unless this is exactly "true". Read docs/phone-sign-in-setup.md before turning it on. */
export const phoneAuthEnabled = authConfigured && env.VITE_ENABLE_PHONE_AUTH === 'true';

/** Automated tests only: a Firebase Auth emulator on this computer. Any other address is ignored. */
const emulator = (env.VITE_FIREBASE_AUTH_EMULATOR_URL || '').trim();
export const authEmulatorUrl = /^http:\/\/(?:localhost|127\.0\.0\.1):\d+$/.test(emulator) ? emulator : '';
