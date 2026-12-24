import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { GetApp } from '../components/Button';
import { Icon } from '../components/Icon';
import { Logo } from '../components/Logo';
import { ProfileForm } from '../components/ProfileForm';
import { authConfigured } from '../config/firebase';
import { playLive, site } from '../config/site';
import { authMessage, checkVerified, createAccount, isVerified, leave, resendVerification, resetPassword, signInWithEmail, signInWithGoogle, useAuth, type AuthUser } from '../lib/auth';
import { useProfile } from '../lib/profile';
import { Link, useLocation, useNavigate } from '../lib/router';
import { useReveal } from '../lib/reveal';

// Sign in (/sign-in) and create account (/create-account) with Firebase Authentication. The page reports success only
// after Firebase confirms it. Without a Firebase configuration it stays a labelled preview that sends nothing.
// Phone OTP stays disabled until Firebase Phone Authentication or an approved SMS provider is set up.

type Mode = 'signin' | 'create';
type Method = 'email' | 'phone';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const STEPS = ['Create your account', 'Select your role', 'Complete your profile'];

export default function SignIn() {
  const ref = useRef<HTMLDivElement>(null);
  const uid = useId();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const auth = useAuth();
  // Keep the last mode while the page transition to another page plays.
  const [mode, setMode] = useState<Mode>(pathname === '/create-account' ? 'create' : 'signin');
  useEffect(() => {
    if (pathname === '/create-account') setMode('create');
    else if (pathname === '/sign-in') setMode('signin');
  }, [pathname]);
  const [busy, setBusy] = useState<'google' | 'email' | 'reset' | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [roleChosen, setRoleChosen] = useState(false);
  const [method, setMethod] = useState<Method>('email');
  const [show, setShow] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const verified = isVerified(auth);
  const view = auth.status === 'signed-in' ? (!verified ? 'verify' : mode === 'create' ? 'profile' : 'done') : auth.status === 'loading' ? 'loading' : 'form';
  // a new role also changes the classes in the step list, which would drop the reveal class
  useReveal(ref, [view, roleChosen]);

  useEffect(() => {
    setErrors({});
    setNotice(null);
    setFailure(null);
    setInfo(null);
  }, [mode, method]);

  // Signed in: continue to the page that asked for sign-in. Only dashboard addresses are accepted.
  useEffect(() => {
    if (view !== 'done') return;
    const next = new URLSearchParams(search).get('next') || '';
    navigate(/^\/dashboard(?:#[a-z]+)?$/.test(next) ? next : '/dashboard', { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const run = async (what: 'google' | 'email' | 'reset', job: () => Promise<void>, done?: string) => {
    if (busy) return;
    setBusy(what);
    setFailure(null);
    setInfo(null);
    try {
      await job();
      if (done) setInfo(done);
    } catch (e) {
      setFailure(authMessage(e));
    } finally {
      setBusy(null);
    }
  };
  const onGoogle = () => {
    if (!authConfigured) return handoff('Google sign-in');
    void run('google', signInWithGoogle);
  };
  const onReset = () => {
    if (!authConfigured) return handoff('Password reset');
    if (!EMAIL.test(email.trim())) return setErrors({ email: 'Enter your email address first, then press “Forgot password?” again.' });
    setErrors({});
    void run('reset', () => resetPassword(email.trim()), `If ${email.trim()} has an account with a password, a reset link is on its way. Check your spam folder too.`);
  };

  const handoff = (what: string) => {
    setNotice(`${what} on the website is not available yet, so nothing was sent and you are not signed in. ${playLive ? 'Use the NEARVOLT EV Android app instead.' : 'Accounts are planned for the NEARVOLT EV Android app, which is not public on Google Play yet.'}`);
    requestAnimationFrame(() => noticeRef.current?.focus());
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!EMAIL.test(email.trim())) errs.email = 'Enter an email address like name@example.com.';
    if (mode === 'create' ? password.length < 8 : !password) errs.password = mode === 'create' ? 'Use at least 8 characters.' : 'Enter your password.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    if (!authConfigured) return handoff(mode === 'create' ? 'Creating an account' : 'Email sign-in');
    void run('email', () => (mode === 'create' ? createAccount(email.trim(), password) : signInWithEmail(email.trim(), password)));
  };

  const step = view === 'profile' ? (roleChosen ? 2 : 1) : 0;
  const justLeft = auth.status === 'signed-out' && auth.justLeft && !failure && !info && !busy;

  return (
    <div className="page auth" ref={ref}>
      <div className="auth-shell">
        <aside className="auth-cine" aria-label="NEARVOLT EV">
          <picture>
            {/* phones get a 1 px placeholder instead of the 1080p poster (no hidden background download) */}
            <source media="(max-width: 900px)" srcSet="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" />
            <img className="auth-cine-bg" src={`${site.base}media/home-plug-poster-land.jpg`} alt="" loading="eager" decoding="async" />
          </picture>
          <div className="auth-cine-veil" aria-hidden="true" />
          <div className="auth-cine-copy">
            <Link to="/" className="auth-logo" aria-label="NEARVOLT EV home">
              <Logo decorative />
            </Link>
            <h1 className="auth-title mask-reveal">
              <span className="mask-line">
                <span>Your charging journey</span>
              </span>
              <span className="mask-line">
                <span className="ink-emerald">starts here.</span>
              </span>
            </h1>
            <p data-reveal>{authConfigured ? 'One account for EV drivers and charging hosts.' : 'A preview of how joining NEARVOLT EV is planned to look.'}</p>
            <ol className="auth-steps" role="list">
              {STEPS.map((s, i) => (
                <li key={s} className={i === step ? 'is-active' : undefined} aria-current={i === step ? 'step' : undefined} data-reveal style={{ '--i': i + 2 } as CSSProperties}>
                  <span>{String(i + 1).padStart(2, '0')}</span>
                  {s}
                </li>
              ))}
            </ol>
          </div>
        </aside>

        <section className="auth-panel" aria-labelledby={`${uid}-h`}>
          {view === 'loading' || view === 'done' ? (
            <AuthWait label={view === 'done' ? 'Signed in. Opening your dashboard…' : 'Checking your sign-in…'} id={`${uid}-h`} />
          ) : view === 'verify' ? (
            <VerifyEmail user={auth.user as AuthUser} id={`${uid}-h`} />
          ) : view === 'profile' ? (
            <ProfileStep user={auth.user as AuthUser} id={`${uid}-h`} onRole={() => setRoleChosen(true)} />
          ) : (
          <div className="auth-form-wrap" data-reveal>
            {!authConfigured && (
              <p className="auth-preview" role="note">
                <Icon name="info" /> Design preview only. Web sign-in is not available and nothing you type is sent or stored.
              </p>
            )}
            {(auth.status === 'error' || justLeft) && (
              <p className="auth-msg" data-kind={justLeft ? 'ok' : 'error'} role="status">
                <Icon name={justLeft ? 'circle-check' : 'circle-alert'} /> {justLeft ? 'You are signed out.' : 'The sign-in service did not load. Check your connection and reload this page.'}
              </p>
            )}
            <div className="seg" role="tablist" aria-label="Account">
              {(['signin', 'create'] as Mode[]).map((m) => (
                <button key={m} type="button" role="tab" aria-selected={mode === m} className="seg-btn" disabled={!!busy} onClick={() => navigate(`${m === 'create' ? '/create-account' : '/sign-in'}${search}`, { replace: true })}>
                  {m === 'signin' ? 'Sign In' : 'Create Account'}
                </button>
              ))}
            </div>
            <h2 className="h2" id={`${uid}-h`}>
              {mode === 'signin' ? 'Welcome back.' : authConfigured ? 'Create your account.' : 'Create your profile.'}
            </h2>
            <p className="muted">{mode === 'signin' ? authConfigured ? 'Sign in to open your dashboard and profile.' : 'Sign in to see your requests and charging history.' : 'Drivers and hosts use the same account; you choose your role next.'}</p>

            <div className="auth-social">
              <button type="button" className="social-btn" onClick={onGoogle} disabled={!!busy} aria-busy={busy === 'google'}>
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7Z" />
                  <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1 .7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9h-4v3.1A12 12 0 0 0 12 24Z" />
                  <path fill="#FBBC05" d="M5.4 14.4a7.2 7.2 0 0 1 0-4.7V6.6h-4a12 12 0 0 0 0 10.9l4-3.1Z" />
                  <path fill="#EA4335" d="M12 4.8c1.7 0 3.3.6 4.5 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8Z" />
                </svg>
                {busy === 'google' ? 'Waiting for Google…' : 'Continue with Google'}
              </button>
              <button type="button" className="social-btn" disabled={!!busy} aria-pressed={method === 'phone'} onClick={() => setMethod((m) => (m === 'phone' ? 'email' : 'phone'))}>
                <Icon name={method === 'phone' ? 'mail' : 'smartphone'} />
                {method === 'phone' ? 'Use email instead' : 'Use mobile number'}
              </button>
            </div>
            <div className="or" aria-hidden="true">
              <span>or</span>
            </div>

            {method === 'email' ? (
              <form className="auth-form" onSubmit={onSubmit} noValidate>
                <label className="afield">
                  <span>Email</span>
                  <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} aria-describedby={errors.email ? `${uid}-ee` : undefined} placeholder="name@example.com" />
                  {errors.email && (
                    <small id={`${uid}-ee`} className="ferr">
                      {errors.email}
                    </small>
                  )}
                </label>
                <label className="afield" htmlFor={`${uid}-pw`}>
                  <span>
                    Password
                    {mode === 'signin' && (
                      <button type="button" className="text-link" disabled={!!busy} onClick={onReset}>
                        {busy === 'reset' ? 'Sending…' : 'Forgot password?'}
                      </button>
                    )}
                  </span>
                  <span className="pw">
                    <input
                      id={`${uid}-pw`}
                      type={show ? 'text' : 'password'}
                      autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      aria-invalid={!!errors.password}
                      aria-describedby={`${uid}-ph${errors.password ? ` ${uid}-pe` : ''}`}
                    />
                    <button type="button" className="pw-eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}>
                      <Icon name={show ? 'eye-off' : 'eye'} />
                    </button>
                  </span>
                  <small id={`${uid}-ph`} className="fhelp">
                    {mode === 'create' ? 'At least 8 characters. You will verify your email before continuing.' : 'Accounts with an unverified email are asked to verify first.'}
                  </small>
                  {errors.password && (
                    <small id={`${uid}-pe`} className="ferr">
                      {errors.password}
                    </small>
                  )}
                </label>
                {failure && (
                  <p className="auth-msg" data-kind="error" role="alert">
                    <Icon name="circle-alert" /> {failure}
                  </p>
                )}
                {info && (
                  <p className="auth-msg" data-kind="ok" role="status">
                    <Icon name="circle-check" /> {info}
                  </p>
                )}
                <button type="submit" className="auth-submit" disabled={!!busy} aria-busy={busy === 'email'}>
                  {busy === 'email' ? (mode === 'signin' ? 'Signing in…' : 'Creating your account…') : mode === 'signin' ? 'Sign In' : 'Create Account'}
                </button>
              </form>
            ) : (
              <div className="auth-form">
                <label className="afield">
                  <span>Mobile number</span>
                  <span className="tel">
                    <span className="tel-cc" aria-label="Country code India plus 91">
                      IN +91
                    </span>
                    <input type="tel" inputMode="numeric" disabled placeholder="98765 43210" aria-describedby={`${uid}-otp`} />
                  </span>
                </label>
                <div className="otp" aria-label="Six-digit code (disabled preview)">
                  {Array.from({ length: 6 }, (_, i) => (
                    <input key={i} disabled inputMode="numeric" maxLength={1} aria-label={`Digit ${i + 1}`} />
                  ))}
                </div>
                <p className="fhelp" id={`${uid}-otp`}>
                  <Icon name="lock" /> Phone sign-in is not available, so no codes are sent.
                </p>
                <button type="button" className="auth-submit" disabled>
                  Send code
                </button>
              </div>
            )}

            {notice && (
              <div className="auth-notice" ref={noticeRef} tabIndex={-1} role="status">
                <Icon name="smartphone" />
                <div>
                  <p>{notice}</p>
                  <GetApp size="sm" />
                </div>
              </div>
            )}

            <p className="auth-legal">
              By continuing you agree to the <a href={`${site.base}terms.html`}>Terms</a> and <a href={`${site.base}privacy.html`}>Privacy Policy</a>.
            </p>
          </div>
          )}
        </section>
      </div>
    </div>
  );
}

export function AuthWait({ label, id }: { label: string; id?: string }) {
  return (
    <div className="auth-form-wrap auth-wait" role="status">
      <Icon name="loader-circle" />
      <h2 className="h3" id={id}>
        {label}
      </h2>
    </div>
  );
}

/** Email accounts confirm their address before the profile and dashboard open. */
function VerifyEmail({ user, id }: { user: AuthUser; id: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const act = async (job: () => Promise<typeof msg>) => {
    if (busy) return;
    setBusy(true);
    try {
      setMsg(await job());
    } catch (e) {
      setMsg({ kind: 'error', text: authMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  // Coming back from the email link in another tab continues automatically.
  useEffect(() => {
    const onFocus = () => document.visibilityState === 'visible' && void checkVerified().catch(() => {});
    document.addEventListener('visibilitychange', onFocus);
    return () => document.removeEventListener('visibilitychange', onFocus);
  }, []);
  if (!user.email)
    return (
      <div className="auth-form-wrap">
        <h2 className="h2" id={id}>
          No email address found.
        </h2>
        <p className="muted">This account has no email address, so the website cannot open it. Sign out, then use Google or an email address and password.</p>
        {msg && (
          <p className="auth-msg" data-kind={msg.kind} role="status">
            <Icon name="circle-alert" /> {msg.text}
          </p>
        )}
        <button type="button" className="auth-submit" disabled={busy} onClick={() => act(async () => (await leave(), null))}>
          Sign out
        </button>
      </div>
    );
  return (
    <div className="auth-form-wrap" data-reveal>
      <h2 className="h2" id={id}>
        Confirm your email.
      </h2>
      <p className="muted">
        You are signed in as <strong>{user.email}</strong>, but this address is not confirmed yet. Open the link in the email from NEARVOLT EV, then come back here. Check your spam folder too.
      </p>
      {msg && (
        <p className="auth-msg" data-kind={msg.kind} role="status">
          <Icon name={msg.kind === 'ok' ? 'circle-check' : 'circle-alert'} /> {msg.text}
        </p>
      )}
      <button type="button" className="auth-submit" disabled={busy} onClick={() => act(async () => ((await checkVerified()) ? null : { kind: 'error', text: 'Not confirmed yet. Open the link in the email first.' }))}>
        {busy ? 'Checking…' : 'I have confirmed my email'}
      </button>
      <div className="auth-social">
        <button type="button" className="social-btn" disabled={busy} onClick={() => act(async () => (await resendVerification(), { kind: 'ok', text: 'A new link was requested. It can take a few minutes to arrive.' }))}>
          <Icon name="mail" /> Send again
        </button>
        <button type="button" className="social-btn" disabled={busy} onClick={() => act(async () => (await leave(), null))}>
          <Icon name="power" /> Sign out
        </button>
      </div>
    </div>
  );
}

function ProfileStep({ user, id, onRole }: { user: AuthUser; id: string; onRole: () => void }) {
  const { search, pathname } = useLocation();
  const navigate = useNavigate();
  const p = useProfile(user.uid);
  const [saved, setSaved] = useState(false);
  const editing = useRef(new URLSearchParams(search).has('edit'));
  // Someone who already has a profile and only signed in here goes straight to the dashboard.
  const skip = p.status === 'ready' && !!p.profile && !editing.current && !saved;
  useEffect(() => {
    if (skip && pathname === '/create-account') navigate('/dashboard', { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skip]);

  if (saved || skip) return <AuthWait id={id} label={saved ? 'Profile saved. Opening your dashboard…' : 'Signed in. Opening your dashboard…'} />;
  if (p.status === 'loading') return <AuthWait id={id} label="Loading your profile…" />;
  if (p.status === 'error')
    return (
      <div className="auth-form-wrap">
        <h2 className="h2" id={id}>
          Your profile did not load.
        </h2>
        <p className="auth-msg" data-kind="error" role="alert">
          <Icon name="circle-alert" /> {p.message}
        </p>
        <p className="muted">You are signed in as {user.email}. Your account is not affected.</p>
        <button type="button" className="auth-submit" onClick={p.retry}>
          Try again
        </button>
        <Link to="/dashboard" className="text-link">
          Go to the dashboard
        </Link>
      </div>
    );
  return (
    <ProfileForm
      id={id}
      user={user}
      initial={p.profile}
      onRole={onRole}
      onSaved={() => {
        setSaved(true);
        window.setTimeout(() => navigate('/dashboard', { replace: true }), 900);
      }}
    />
  );
}
