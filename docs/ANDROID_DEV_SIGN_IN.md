# Sign-in on the Android test app (`com.nearvolt.ev.dev`)

The test app shares the live Firebase project `nearvolt-ev`, so accounts created in it are real accounts. It has its own Firebase
app entry, **NEARVOLT EV DEV**, and never uses or changes the production `google-services.json`.

## 1. Firebase file
Firebase console, Project settings, **NEARVOLT EV DEV**, download `google-services.json` to `android/app/src/dev/google-services.json`.
The file is git-ignored; never commit it. Without it `BuildConfig.FIREBASE_CONFIGURED` is false and the app stops at "App not configured".

## 2. Google sign-in: signing key of the PC that built the APK
Every PC has its own debug key. Google refuses an APK whose key is not listed, even when everything else is right.

1. In the app, open **Test build details** and read SHA-1 and SHA-256. (Or run `gradlew.bat signingReport`, variant `devDebug`.)
2. Firebase console, Project settings, NEARVOLT EV DEV, **Add fingerprint**: add both.
3. Google says a new fingerprint can take from five minutes to a few hours to work.

The web client ID (`client_type` 3) comes from the same Firebase file.

## 3. App Check debug token
The live server requires App Check on every account request, and that must stay on. A debug build cannot pass Play Integrity, so each
test phone needs its own debug token.

1. Open **Test build details**. "App Check" shows Firebase's exact answer. Choose **Copy App Check debug token**.
   (It is also in Logcat, tag `DebugAppCheckProvider`.)
2. Firebase console, App Check, Apps, **NEARVOLT EV DEV**, menu, **Manage debug tokens**, Add debug token.
3. Try sign-in again. The token changes if the app is uninstalled or its data is cleared.

Treat the token like a password: do not post or commit it, and delete it when testing ends. Register it only on the DEV app.

## 4. Email and password
A new account must confirm its email before the app opens. With email enumeration protection on (it is, and should stay on), Firebase gives
one answer for a wrong password and an unknown email, so the app names both possibilities.

## 5. Phone sign-in
The button opens only when the server reports `featureFlags.phoneLogin: true` in `/api/v1/public/config`. The server does that only with
approved MSG91 details (`MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`). Otherwise test builds show the button disabled with the reason, and
release builds leave it out.

A mock code provider exists for a **local or staging server only** (`OTP_PROVIDER=mock`; the server refuses to start with it when
`APP_ENV=prod`). Point the test app at such a server with `-PNV_DEV_API_BASE_URL=http://10.0.2.2:8080/`.

## 6. Tests
```
./gradlew testDevDebugUnitTest
firebase emulators:exec --project demo-nearvolt --only auth "./gradlew testDevDebugUnitTest -PNV_UI_TESTS=true"
```
The second command also runs registration, sign-in, wrong password, unknown email and no connection against the local Firebase Auth
emulator. Real-screen tests are always built without the Firebase file, so they cannot reach the live project.
