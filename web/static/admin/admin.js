// NEARVOLT EV Admin Control Centre — PRODUCTION authentication entry (Google or email/password + mandatory TOTP + App Check).
// Views live in admin-views.js and only receive this authenticated `api`. The backend independently enforces the admin claim,
// MFA and App Check on every /api/v1/admin/* call. This file has no alternative or bypass sign-in path.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, EmailAuthProvider, signInWithPopup, signInWithEmailAndPassword, sendPasswordResetEmail, sendEmailVerification, reload, signOut, onAuthStateChanged, getMultiFactorResolver, TotpMultiFactorGenerator, multiFactor, reauthenticateWithPopup, reauthenticateWithCredential } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';

import { initializeAppCheck, ReCaptchaEnterpriseProvider, getToken } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app-check.js";

import { startConsole, h, toast, themeToggle, applyTheme } from './admin-views.js';

const CFG = window.NV_ADMIN_CONFIG || {};
applyTheme();
const $app = document.getElementById('app');
const $who = document.getElementById('who');
if (!CFG.apiBase || !CFG.firebase?.apiKey || !CFG.appCheckSiteKey) {
  $app.textContent = 'Admin dashboard is not configured for this deployment.';
  throw new Error('NV_ADMIN_CONFIG missing');
}
const app = initializeApp(CFG.firebase);
const appCheck = initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(CFG.appCheckSiteKey),
    isTokenAutoRefreshEnabled: true
});
const auth = getAuth(app);

async function api(path, { method = 'GET', body, raw } = {}) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error("Sign in required.");
  const { token: appCheckToken } = await getToken(appCheck);
  const r = await fetch(`${CFG.apiBase}/api/v1${path}`, { method, headers: { Authorization: `Bearer ${token}`, "X-Firebase-AppCheck": appCheckToken, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (raw) { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error?.message || `HTTP ${r.status}`);
  return j.data;
}

// ---------- Sign-in (email/password or Google + mandatory TOTP) ----------
function signInView(err, initialEmail = '') {
  const email = h('input', { id: 'admin-email', type: 'email', autocomplete: 'username', required: true, placeholder: 'Your authorized email' });
  email.value = initialEmail;
  const password = h('input', { id: 'admin-password', type: 'password', autocomplete: 'current-password', required: true });
  const submit = h('button', { type: 'submit' }, 'Sign in with email');
  const google = h('button', { type: 'button', class: 'ghost' }, 'Sign in with Google');
  const reset = h('button', { type: 'button', class: 'ghost' }, 'Forgot password?');
  const message = h('p', { role: 'status', class: 'muted' });
  const controls = [submit, google, reset, email, password];
  async function run(action) {
    if (submit.disabled) return;
    controls.forEach(el => el.disabled = true);
    try { await action(); }
    finally { controls.forEach(el => el.disabled = false); }
  }
  const form = h('form', { class: 'admin-login-form', onsubmit: e => {
    e.preventDefault();
    const address = email.value.trim();
    const secret = password.value;
    password.value = '';
    void run(() => doSignIn(() => signInWithEmailAndPassword(auth, address, secret), address));
  } },
    h('label', { for: 'admin-email' }, 'Email address'), email,
    h('label', { for: 'admin-password' }, 'Password'), password,
    submit);
  google.addEventListener('click', () => void run(() => doSignIn(() => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return signInWithPopup(auth, provider);
  }, email.value.trim())));
  reset.addEventListener('click', () => {
    if (!email.reportValidity()) return;
    const address = email.value.trim();
    void run(async () => {
      try { await sendPasswordResetEmail(auth, address); }
      catch (e) {
        if (e.code === 'auth/too-many-requests' || e.code === 'auth/network-request-failed') {
          message.textContent = 'Unable to send a reset email right now. Try again later.';
          return;
        }
      }
      message.textContent = 'If an eligible account exists, a password reset email will be sent.';
    });
  });
  $app.replaceChildren(h('div', { class: 'center card' },
    h('h1', {}, 'Admin sign-in'), h('p', { class: 'muted' }, 'Restricted to NEARVOLT EV staff. Two-step verification is required.'),
    form, h('p', {}, reset), h('p', { class: 'muted' }, 'or'), google, message,
    err ? h('p', { class: 'err', role: 'alert' }, err) : null));
}
async function doSignIn(action, address = '') {
  try { await action(); }
  catch (e) {
    if (e.code === 'auth/multi-factor-auth-required') {
      const resolver = getMultiFactorResolver(auth, e);
      const hint = resolver.hints.find(x => x.factorId === TotpMultiFactorGenerator.FACTOR_ID);
      if (!hint) return signInView('No authenticator-app factor enrolled for this account.', address);
      const code = prompt('Enter the 6-digit code from your authenticator app');
      if (!code || !/^\d{6}$/.test(code.trim())) return signInView('Authenticator verification cancelled or incomplete.', address);
      try { await resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code.trim())); }
      catch { signInView('Authenticator verification failed. Please sign in again.', address); }
    } else if (e.code === 'auth/too-many-requests') {
      signInView('Too many attempts. Try again later.', address);
    } else if (e.code === 'auth/network-request-failed') {
      signInView('Network error. Check your connection and try again.', address);
    } else {
      signInView('Sign-in failed. Check your credentials and try again.', address);
    }
  }
}

// An authenticated email/password user must prove ownership before an owner grants admin.
function emailVerificationView(user) {
  const message = h('p', { role: 'status', class: 'muted' });
  const send = h('button', { type: 'button', onclick: async () => {
    send.disabled = true;
    try { await sendEmailVerification(user); message.textContent = 'Check your inbox, then return here.'; }
    catch { message.textContent = 'Unable to send a verification email. Try again later.'; }
    finally { send.disabled = false; }
  } }, 'Send verification email');
  const check = h('button', { type: 'button', class: 'ghost', onclick: async () => {
    check.disabled = true;
    try {
      await reload(user);
      if (!user.emailVerified) { message.textContent = 'Email verification is still pending.'; return; }
      await signOut(auth);
      signInView('Email verified. Sign in again after the project owner grants admin access.', user.email || '');
    } catch { message.textContent = 'Unable to check verification. Try again.'; }
    finally { check.disabled = false; }
  } }, 'Check verification');
  $app.replaceChildren(h('div', { class: 'center card' }, h('h1', {}, 'Verify your email'),
    h('p', {}, 'Email ownership is required. Verification does not grant admin access.'), send, h('p', {}, check), message));
}

// Password is collected in a masked field, never logged or persisted.
function askAdminPassword() {
  return new Promise(resolve => {
    const d = h('dialog', {});
    const input = h('input', { id: 'admin-reauth-password', type: 'password', autocomplete: 'current-password', required: true });
    let value = null;
    const form = h('form', { class: 'body', onsubmit: e => {
      e.preventDefault();
      value = input.value;
      input.value = '';
      d.close();
    } }, h('h2', {}, 'Confirm your password'), h('label', { for: 'admin-reauth-password' }, 'Password'), input,
      h('p', { class: 'row' }, h('button', { type: 'submit' }, 'Continue'), h('button', { type: 'button', class: 'ghost', onclick: () => d.close() }, 'Cancel')));
    d.append(form);
    d.addEventListener('close', () => { input.value = ''; d.remove(); resolve(value); }, { once: true });
    document.body.append(d);
    d.showModal();
  });
}

async function enrollAdminTotp(user) {
    try {
        const claims = (await user.getIdTokenResult(true)).claims;

        if (claims.admin !== true || !user.emailVerified) {
            throw new Error("Verified admin account required.");
        }

        if (claims.firebase?.sign_in_provider === 'password') {
            if (!user.email) throw new Error('Email is required.');
            const password = await askAdminPassword();
            if (password === null) return;
            await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
        } else if (claims.firebase?.sign_in_provider === 'google.com') {
            await reauthenticateWithPopup(user, new GoogleAuthProvider());
        } else {
            throw new Error('Unsupported administrator sign-in provider.');
        }

        const session = await multiFactor(user).getSession();

        const secret =
            await TotpMultiFactorGenerator.generateSecret(session);

        const code = prompt(
            "Add this private setup key to your authenticator app:\n\n"
            + secret.secretKey +
            "\n\nEnter your generated 6-digit code:"
        );

        if (!code || !/^\d{6}$/.test(code.trim())) {
            return;
        }

        const assertion =
            TotpMultiFactorGenerator.assertionForEnrollment(
                secret,
                code.trim()
            );

        await multiFactor(user).enroll(
            assertion,
            "NEARVOLT EV Admin"
        );

        await signOut(auth);

        signInView(
            "Authenticator enrolled. Sign in again."
        );

    } catch (e) {
        toast(e.code || "Authenticator enrollment failed.");
    }
}

onAuthStateChanged(auth, async (user) => {
  if (!user) { $who.replaceChildren(); return signInView(); }
  const claims = (await user.getIdTokenResult()).claims;
  $who.replaceChildren(user.email || '', themeToggle(), h('button', { class: 'ghost', onclick: () => signOut(auth) }, 'Sign out'));
  if (!user.emailVerified && user.email && claims.firebase?.sign_in_provider === 'password') return emailVerificationView(user);
  if (claims.admin !== true || !user.emailVerified) return $app.replaceChildren(h('div', { class: 'center card' }, h('h1', {}, 'Not authorised'), h('p', {}, 'This account does not have admin access.')));

  const enrolled = multiFactor(user).enrolledFactors.some(
      factor => factor.factorId === TotpMultiFactorGenerator.FACTOR_ID
  );

  if (!enrolled) {
      return $app.replaceChildren(
          h("div", { class: "center card" },
              h("h1", {}, "Secure your admin account"),
              h("p", {}, "Authenticator verification is mandatory."),
              h("button", {
                  onclick: () => enrollAdminTotp(user)
              }, "Set up authenticator")
          )
      );
  }

  if (claims.firebase?.sign_in_second_factor !== "totp") {
      return $app.replaceChildren(
          h("div", { class: "center card" },
              h("h1", {}, "Verification required"),
              h("p", {}, "Sign in again using your authenticator code."),
              h("button", {
                  onclick: () => signOut(auth)
              }, "Sign out")
          )
      );
  }

  startConsole({ api, root: $app, env: 'production' });
});
