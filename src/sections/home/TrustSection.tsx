import { useRef, type CSSProperties } from 'react';
import { ButtonLink } from '../../components/Button';
import { Icon, type IconName } from '../../components/Icon';
import { EMERGENCY_DISCLAIMER } from '../../config/site';
import { useReveal } from '../../lib/reveal';

// Status is stated per feature so nothing reads as more finished than it is.
type Status = 'dev' | 'planned';
const STATUS: Record<Status, string> = { dev: 'In development', planned: 'Planned' };

const CARDS: { icon: IconName; title: string; text: string; status: Status; wide?: boolean }[] = [
  { icon: 'user-check', title: 'Host verification', text: 'Before any host is listed, we plan to review identity, property permission and equipment details. No host has been verified yet.', status: 'planned', wide: true },
  { icon: 'zap', title: 'Electrical safety check', text: 'An inspection by a qualified electrician is planned before a host is approved. No inspection has been completed yet.', status: 'planned', wide: true },
  { icon: 'badge-check', title: 'Google or email sign-in', text: 'The app is being built so that NEARVOLT EV never sees your Google password.', status: 'dev' },
  { icon: 'shield-check', title: 'App security checks', text: 'Checks that requests come from a genuine copy of the app are planned before launch.', status: 'planned' },
  { icon: 'eye-off', title: 'Private host locations', text: 'The app is designed to show only an approximate area until a host accepts a request.', status: 'dev' },
  { icon: 'key-round', title: 'Session PIN', text: 'A private PIN, shared by the driver on arrival, is designed to start each session.', status: 'dev' },
  { icon: 'lock', title: 'Booking protection', text: 'Requests are being designed so that one host cannot be booked twice for the same time.', status: 'dev' },
  { icon: 'headset', title: 'Customer support', text: 'Questions go through the contact form on this website. In-app support is planned.', status: 'dev' },
  { icon: 'flag', title: 'Complaint reporting', text: 'Reporting a problem with a session from the app is planned.', status: 'planned' },
  { icon: 'file-check', title: 'Account privacy', text: 'You can ask us to delete your account and form details from this website.', status: 'dev' },
];

const STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'send', title: 'Request', text: 'Pick a compatible host and send a request with your battery level.' },
  { icon: 'circle-check', title: 'Host acceptance', text: 'The host has a few minutes to accept; if not, try the next host.' },
  { icon: 'scan-line', title: 'Arrival verification', text: 'The exact address unlocks. On arrival, you share your private PIN.' },
  { icon: 'battery-charging', title: 'Charging', text: 'A limited top-up on the host’s own, listed equipment.' },
  { icon: 'clipboard-check', title: 'Completion', text: 'The session closes and both sides can rate it.' },
];

export function TrustSection() {
  const ref = useRef<HTMLElement>(null);
  useReveal(ref);
  return (
    <section className="section trust" id="trust" ref={ref} aria-labelledby="trust-title">
      <div className="container">
        <div className="trust-head">
          <span className="eyebrow" data-reveal>
            Security and trust
          </span>
          <h2 className="h1 mask-reveal" id="trust-title">
            <span className="mask-line">
              <span>Trust, designed into</span>
            </span>
            <span className="mask-line">
              <span className="ink-emerald">every session.</span>
            </span>
          </h2>
          <p className="lede" data-reveal>
            Charging at someone’s home only works if both sides feel safe. Each protection below says where it stands today. None is offered as a finished service yet.
          </p>
          <ul className="trust-legend" role="list" data-reveal>
            {(Object.keys(STATUS) as Status[]).map((s) => (
              <li key={s} className={`st st-${s}`}>
                <span aria-hidden="true" /> {STATUS[s]}
              </li>
            ))}
          </ul>
        </div>

        <div className="trust-grid">
          {CARDS.map((c, i) => (
            <article key={c.title} className={`tcard lg${c.wide ? ' is-wide' : ''}`} data-reveal style={{ '--i': i % 4 } as CSSProperties}>
              <div className="tcard-top">
                <span className="tcard-ico">
                  <Icon name={c.icon} />
                </span>
                <span className={`st st-${c.status}`}>
                  <span aria-hidden="true" /> {STATUS[c.status]}
                </span>
              </div>
              <h3 className="h3">{c.title}</h3>
              <p>{c.text}</p>
            </article>
          ))}
        </div>

        <div className="session lg" id="session" data-reveal data-sheen>
          <span className="lg-sheen" aria-hidden="true" />
          <div className="session-head">
            <h3 className="h2">One charging session, five checkpoints.</h3>
            <span className="preview-tag">
              <Icon name="info" /> Planned · illustrative timeline
            </span>
          </div>
          <ol className="timeline" role="list">
            {STEPS.map((s, i) => (
              <li key={s.title} style={{ '--i': i } as CSSProperties}>
                <span className="tl-node">
                  <Icon name={s.icon} />
                </span>
                <span className="tl-no">{String(i + 1).padStart(2, '0')}</span>
                <strong>{s.title}</strong>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </div>

        <div className="emergency lg" id="emergency" data-reveal>
          <div className="emergency-copy">
            <span className="eyebrow">Low battery guidance</span>
            <h3 className="h2">Running low? Act early, stay safe.</h3>
            <p>
              Look for charging while your vehicle can still move. A home top-up is slow, so plan for a limited charge, not a full one, and keep your roadside assistance number ready.
            </p>
            <p className="emergency-112">
              <Icon name="phone" /> <span>{EMERGENCY_DISCLAIMER} <a href="tel:112">Call 112</a></span>
            </p>
          </div>
          <div className="emergency-actions">
            <ButtonLink to="/#find" icon="locate-fixed">
              Check the focus area
            </ButtonLink>
            <ButtonLink to="/safety" variant="glass">
              Safety principles
            </ButtonLink>
          </div>
        </div>
      </div>
    </section>
  );
}
