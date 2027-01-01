interface ImportMetaEnv {
  readonly BASE_URL: string;
  readonly MODE: string;
  readonly DEV: boolean;
  readonly PROD: boolean;
  readonly GOOGLE_SHEETS_WEB_APP_URL?: string;
  readonly VITE_PLAY_STORE_LIVE?: string;
  readonly VITE_CONTACT_EMAIL?: string;
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_ENABLE_PHONE_AUTH?: string;
  readonly VITE_FIREBASE_AUTH_EMULATOR_URL?: string;
  readonly VITE_GA_MEASUREMENT_ID?: string;
  readonly VITE_BRAND_NAME?: string;
  readonly VITE_ROUTER?: 'hash' | 'history';
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
declare module '*.woff' {
  const src: string;
  export default src;
}
declare module '*.webp' {
  const src: string;
  export default src;
}
declare module '*.png' {
  const src: string;
  export default src;
}
declare module '*.css';

interface Document {
  startViewTransition?: (cb: () => void | Promise<void>) => { finished: Promise<void>; ready: Promise<void> };
}
