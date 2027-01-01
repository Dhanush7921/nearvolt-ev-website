import { useRef, useState, type FormEvent } from 'react';
import { site } from '../config/site';
import { track } from '../lib/analytics';
import type { AuthUser } from '../lib/auth';
import { looksSensitive, SENSITIVE_MESSAGE } from '../lib/leads';
import { useReveal } from '../lib/reveal';
import { ROLES, saveProfile, type Profile, type ProfileInput } from '../lib/profile';
import { Icon } from './Icon';
import { AP_CITIES, CONNECTOR_OPTIONS, PHONE, VEHICLE_TYPES } from './LeadForm';

type Key = keyof ProfileInput;

/** Role and profile details of the signed-in person. The email comes from Firebase and cannot be edited here. */
export function ProfileForm({ id, user, initial, onRole, onSaved }: { id: string; user: AuthUser; initial: Profile | null; onRole: () => void; onSaved: () => void }) {
  const form = useRef<HTMLFormElement>(null);
  // This form mounts after the page's own reveal has run, so it needs its own.
  const wrap = useRef<HTMLDivElement>(null);
  useReveal(wrap);
  const [v, setV] = useState<ProfileInput>(() => ({
    name: initial?.name || user.name,
    phone: initial?.phone || '',
    city: initial?.city || '',
    vehicleType: initial?.vehicleType || '',
    vehicleModel: initial?.vehicleModel || '',
    connector: initial?.connector || '',
    role: initial?.role || '',
  }));
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Key | 'consent', string>>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const drives = v.role !== 'Host';
  const hosts = v.role === 'Host' || v.role === 'Driver and host';

  const set = (k: Key, value: string) => {
    setV((s) => ({ ...s, [k]: value }));
    setErrors((e) => ({ ...e, [k]: undefined }));
    if (k === 'role') onRole();
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const out = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim().replace(/\s+/g, ' ')])) as ProfileInput;
    if (!drives) out.vehicleType = out.vehicleModel = out.connector = '';
    const errs: typeof errors = {};
    if (!out.role) errs.role = 'Choose how you will use NEARVOLT EV.';
    if (!out.name) errs.name = 'Enter your name.';
    if (!out.phone && hosts) errs.phone = 'Hosts need a phone number.';
    else if (out.phone && !PHONE.test(out.phone)) errs.phone = 'Enter a 10-digit Indian mobile number, optionally with +91.';
    if (!out.city) errs.city = 'Choose your city.';
    if (drives && !out.vehicleType) errs.vehicleType = 'Choose your vehicle type.';
    for (const k of ['name', 'vehicleModel'] as Key[]) if (looksSensitive(out[k])) errs[k] = SENSITIVE_MESSAGE;
    if (!consent) errs.consent = 'Please confirm you are happy for us to store these details.';
    setErrors(errs);
    const first = Object.keys(errs)[0];
    if (first) return form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    setBusy(true);
    setFailure(null);
    try {
      await saveProfile(user.uid, out);
      if (!initial) track('sign_up', { role: out.role === 'Host' ? 'host' : out.role === 'Driver' ? 'driver' : 'driver_and_host' });
      onSaved();
    } catch (err) {
      setFailure((err as Error).message);
      setBusy(false);
    }
  };

  const err = (k: Key | 'consent') =>
    errors[k] && (
      <small className="ferr" id={`pf-${k}-err`}>
        {errors[k]}
      </small>
    );
  const attrs = (k: Key) => ({ name: k, value: v[k], 'aria-invalid': !!errors[k], 'aria-describedby': errors[k] ? `pf-${k}-err` : undefined, disabled: busy });
  const text = (k: Key, label: string, optional: boolean, more: object) => (
    <label className="afield">
      <span>
        {label} {optional && <span className="opt">Optional</span>}
      </span>
      <input {...attrs(k)} {...more} onChange={(e) => set(k, e.target.value)} />
      {err(k)}
    </label>
  );
  const select = (k: Key, label: string, optional: boolean, options: string[]) => (
    <label className="afield">
      <span>
        {label} {optional && <span className="opt">Optional</span>}
      </span>
      <select {...attrs(k)} onChange={(e) => set(k, e.target.value)}>
        <option value="">Choose…</option>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
      {err(k)}
    </label>
  );

  return (
    <div className="auth-form-wrap" ref={wrap} data-reveal>
      <h2 className="h2" id={id}>
        {initial ? 'Edit your profile.' : 'Complete your profile.'}
      </h2>
      <p className="muted">
        Signed in as <strong>{user.email}</strong>.
      </p>
      <form className="auth-form" method="post" ref={form} onSubmit={onSubmit} noValidate data-testid="profile-form">
        <fieldset className="arole" aria-describedby={errors.role ? 'pf-role-err' : undefined}>
          <legend>Your role</legend>
          <div className="choice-group">
            {ROLES.map((r) => (
              <label className="choice" key={r}>
                <input type="radio" name="role" value={r} checked={v.role === r} disabled={busy} onChange={() => set('role', r)} />
                <span>{r}</span>
              </label>
            ))}
          </div>
          {err('role')}
        </fieldset>
        <div className="arow">
          {text('name', 'Name', false, { autoComplete: 'name', maxLength: 80 })}
          {text('phone', 'Phone number', !hosts, { type: 'tel', autoComplete: 'tel', maxLength: 20, placeholder: '+91 98765 43210' })}
        </div>
        {select('city', 'City', false, AP_CITIES)}
        {drives && (
          <>
            <div className="arow">
              {select('vehicleType', 'Vehicle type', false, VEHICLE_TYPES)}
              {text('vehicleModel', 'Vehicle model', true, { maxLength: 80 })}
            </div>
            {select('connector', 'Connector', true, CONNECTOR_OPTIONS)}
          </>
        )}
        <div>
          <label className="check">
            <input
              type="checkbox"
              name="consent"
              checked={consent}
              disabled={busy}
              aria-describedby={errors.consent ? 'pf-consent-err' : undefined}
              onChange={(e) => {
                setConsent(e.target.checked);
                setErrors((x) => ({ ...x, consent: undefined }));
              }}
            />
            <span>
              I agree that {site.name} may store these profile details in a private Google Sheet to run my account. I can ask for them to be deleted at any time.{' '}
              <a className="text-link" href={`${site.base}privacy.html`}>
                Privacy Policy
              </a>
            </span>
          </label>
          {err('consent')}
        </div>
        {failure && (
          <p className="auth-msg" data-kind="error" role="alert">
            <Icon name="circle-alert" /> {failure}
          </p>
        )}
        <button type="submit" className="auth-submit" disabled={busy} aria-busy={busy}>
          {busy ? 'Saving…' : 'Save profile'}
        </button>
      </form>
    </div>
  );
}
