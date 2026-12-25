import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { authMessage, cancelPhoneCode, confirmPhoneCode, sendPhoneCode, type SentCode } from '../lib/auth';
import { DEFAULT_COUNTRY_CODE, readPhone } from '../lib/phone';
import { Icon } from './Icon';

const RESEND_SECONDS = 60;
type Busy = 'loading' | 'check' | 'sending' | 'verifying' | null;

/**
 * Mobile number sign-in: number, reCAPTCHA, SMS code. The number and code stay in this component; only Firebase gets
 * them. When Firebase confirms the code, the sign-in page opens the dashboard.
 */
export function PhoneSignIn() {
  const id = useId();
  const [country, setCountry] = useState(DEFAULT_COUNTRY_CODE);
  const [number, setNumber] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<{ to: string; by: SentCode } | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [bad, setBad] = useState<{ field: 'code' | 'number' | 'otp'; text: string } | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [wait, setWait] = useState(0);
  const captcha = useRef<HTMLDivElement>(null);
  const numberRef = useRef<HTMLInputElement>(null);
  const otpRef = useRef<HTMLInputElement>(null);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    numberRef.current?.focus();
    return () => {
      live.current = false;
      cancelPhoneCode();
    };
  }, []);

  useEffect(() => {
    const tick = () => setWait(Math.max(0, Math.ceil((resendAt - Date.now()) / 1000)));
    tick();
    if (resendAt <= Date.now()) return;
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  useEffect(() => {
    if (sent) otpRef.current?.focus();
  }, [sent]);

  const send = async (to: string) => {
    if (busy || !captcha.current) return;
    setBusy('loading');
    setBad(null);
    setMsg(null);
    try {
      const by = await sendPhoneCode(to, captcha.current, { shown: () => live.current && setBusy('check'), passed: () => live.current && setBusy('sending') });
      if (!live.current) return;
      setMsg({ kind: 'ok', text: sent ? 'A new code was requested. Use the newest SMS.' : 'A code was requested. The SMS can take a minute to arrive.' });
      setCode('');
      setSent({ to, by });
      setResendAt(Date.now() + RESEND_SECONDS * 1000);
    } catch (e) {
      if (!live.current) return;
      const notAllowed = (e as { code?: string }).code === 'auth/operation-not-allowed';
      setMsg({ kind: 'error', text: notAllowed ? 'SMS codes are not enabled for this number yet. Please use Google or email.' : authMessage(e) });
    } finally {
      if (live.current) setBusy(null);
    }
  };

  const onNumber = (e: FormEvent) => {
    e.preventDefault();
    const phone = readPhone(country, number);
    if (phone.ok) return void send(phone.e164);
    setMsg(null);
    setBad({ field: phone.field, text: phone.error });
    if (phone.field === 'number') numberRef.current?.focus();
    else document.getElementById(`${id}-cc`)?.focus();
  };

  const onCode = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !sent) return;
    if (!/^\d{6}$/.test(code)) {
      setBad({ field: 'otp', text: 'Enter the 6-digit code from the SMS.' });
      return otpRef.current?.focus();
    }
    setBusy('verifying');
    setBad(null);
    setMsg(null);
    try {
      await confirmPhoneCode(sent.by, code); // the page then follows the new account state
    } catch (err) {
      if (!live.current) return;
      if (/code-expired|invalid-verification-id/.test((err as { code?: string }).code || '')) setResendAt(0);
      setMsg({ kind: 'error', text: authMessage(err) });
      setBusy(null);
      requestAnimationFrame(() => otpRef.current?.select());
    }
  };

  const change = () => {
    cancelPhoneCode();
    setSent(null);
    setCode('');
    setBad(null);
    setMsg(null);
    setResendAt(0);
    requestAnimationFrame(() => numberRef.current?.focus());
  };

  const sending = busy === 'loading' || busy === 'check' || busy === 'sending';
  const err = (field: NonNullable<typeof bad>['field']) =>
    bad?.field === field && (
      <small id={`${id}-${field}-e`} className="ferr" role="alert">
        {bad.text}
      </small>
    );
  const status = (
    <>
      <p className="fhelp" role="status">
        {busy === 'loading' ? 'Loading the security check…' : busy === 'check' ? 'Complete the security check below. Then we send the code.' : busy === 'sending' ? 'Sending your code…' : ''}
      </p>
      <div className="captcha" ref={captcha} />
      {sending && (
        <button type="button" className="social-btn" onClick={cancelPhoneCode}>
          <Icon name="x" /> Cancel
        </button>
      )}
      {msg && (
        <p className="auth-msg" data-kind={msg.kind} role={msg.kind === 'error' ? 'alert' : 'status'}>
          <Icon name={msg.kind === 'ok' ? 'circle-check' : 'circle-alert'} /> {msg.text}
        </p>
      )}
    </>
  );

  if (!sent)
    return (
      <form key="number" className="auth-form" method="post" onSubmit={onNumber} noValidate aria-label="Mobile number sign-in">
        <div className="tel">
          <label className="afield" htmlFor={`${id}-cc`}>
            <span>Country code</span>
            <input id={`${id}-cc`} type="tel" autoComplete="tel-country-code" maxLength={6} value={country} disabled={!!busy} onChange={(e) => setCountry(e.target.value)} aria-invalid={bad?.field === 'code'} aria-describedby={bad?.field === 'code' ? `${id}-code-e` : undefined} />
          </label>
          <label className="afield" htmlFor={`${id}-nr`}>
            <span>Mobile number</span>
            <input ref={numberRef} id={`${id}-nr`} type="tel" autoComplete="tel-national" maxLength={24} value={number} disabled={!!busy} onChange={(e) => setNumber(e.target.value)} aria-invalid={bad?.field === 'number'} aria-describedby={`${id}-sms${bad?.field === 'number' ? ` ${id}-number-e` : ''}`} />
          </label>
        </div>
        {err('code')}
        {err('number')}
        <p className="fhelp" id={`${id}-sms`}>
          By continuing, you may receive an SMS verification code. Standard messaging rates may apply.
        </p>
        {status}
        <button type="submit" className="auth-submit" disabled={!!busy}>
          {sending ? 'Waiting…' : 'Send code'}
        </button>
      </form>
    );

  return (
    <form key="code" className="auth-form" method="post" onSubmit={onCode} noValidate aria-label="Enter the SMS code">
      <p className="muted">
        Enter the 6-digit code sent to <strong>{sent.to}</strong>.
      </p>
      <label className="afield otp-code" htmlFor={`${id}-otp`}>
        <span>Verification code</span>
        <input ref={otpRef} id={`${id}-otp`} type="text" inputMode="numeric" autoComplete="one-time-code" value={code} disabled={busy === 'verifying'} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} aria-invalid={bad?.field === 'otp'} aria-describedby={bad?.field === 'otp' ? `${id}-otp-e` : undefined} />
        {err('otp')}
      </label>
      <button type="submit" className="auth-submit" disabled={!!busy} aria-busy={busy === 'verifying'}>
        {busy === 'verifying' ? 'Checking the code…' : 'Verify code'}
      </button>
      {status}
      <div className="auth-social">
        <button type="button" className="social-btn" disabled={!!busy || wait > 0} onClick={() => send(sent.to)}>
          <Icon name="rotate-ccw" /> {wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}
        </button>
        <button type="button" className="social-btn" disabled={busy === 'verifying'} onClick={change}>
          <Icon name="smartphone" /> Change phone number
        </button>
      </div>
    </form>
  );
}
