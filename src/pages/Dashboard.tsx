import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { AreaSelect } from '../components/AreaSelect';
import { Button, ButtonLink, GetApp } from '../components/Button';
import { DestinationSearch } from '../components/DestinationSearch';
import { Icon, type IconName } from '../components/Icon';
import { FOCUS_AREA } from '../config/site';
import { authMessage, isVerified, leave, useAuth, type AuthUser } from '../lib/auth';
import type { PlannedArea } from '../lib/locations';
import { useProfile } from '../lib/profile';
import { Link, useLocation, useNavigate } from '../lib/router';
import { useReveal } from '../lib/reveal';
import { useTheme } from '../lib/theme';
import { AuthWait } from './SignIn';

// The signed-in dashboard. Account and vehicle details are real. Charging features do not exist yet, so those
// sections stay empty states or clearly labelled illustrations.

const TABS: { id: string; label: string; icon: IconName }[] = [
  { id: 'overview', label: 'Overview', icon: 'layers' },
  { id: 'find', label: 'Find Charging', icon: 'search' },
  { id: 'maps', label: 'Maps', icon: 'map' },
  { id: 'activity', label: 'Activity', icon: 'activity' },
  { id: 'notifications', label: 'Notifications', icon: 'bell' },
  { id: 'safety', label: 'Safety', icon: 'shield-check' },
  { id: 'settings', label: 'Settings', icon: 'sliders-horizontal' },
  { id: 'account', label: 'Account', icon: 'user-check' },
];
const SAMPLE_STEPS = ['Request sent', 'Host accepted', 'Arrival verified', 'Charging', 'Completed'];

/** Only for signed-in people with a confirmed email address or mobile number. Everyone else is sent to the sign-in page. */
export default function Dashboard() {
  const auth = useAuth();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const open = isVerified(auth);
  const refuse = !open && auth.status !== 'loading';
  useEffect(() => {
    if (refuse) navigate(`/sign-in?next=${encodeURIComponent(`/dashboard${hash}`)}`, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refuse]);
  if (!open)
    return (
      <div className="page auth dash-wait">
        <h1 className="sr-only">Dashboard</h1>
        <AuthWait label={refuse ? 'Opening the sign-in page…' : 'Checking your sign-in…'} />
      </div>
    );
  return <DashboardView user={auth.user} />;
}

function DashboardView({ user }: { user: AuthUser }) {
  const ref = useRef<HTMLDivElement>(null);
  const { hash } = useLocation();
  const [tab, setTab] = useState(() => (TABS.some((t) => `#${t.id}` === hash) ? hash.slice(1) : 'overview'));
  const [battery, setBattery] = useState(40);
  const { theme, toggle } = useTheme();
  const p = useProfile(user.email ? user.uid : null);
  const profile = p.status === 'ready' ? p.profile : null;
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [area, setArea] = useState<PlannedArea | null>(null);
  const [searching, setSearching] = useState(false);
  const uid = useId();
  useReveal(ref, [tab, p.status]);

  const onLeave = async () => {
    if (leaving) return;
    setLeaving(true);
    setLeaveError(null);
    try {
      await leave(); // the page above then opens the sign-in page
    } catch (e) {
      setLeaveError(authMessage(e));
      setLeaving(false);
    }
  };

  useEffect(() => {
    if (TABS.some((t) => `#${t.id}` === hash)) setTab(hash.slice(1));
  }, [hash]);

  return (
    <div className="page dash" ref={ref}>
      <div className="dash-shell">
        <nav className="dash-side lg" aria-label="Dashboard sections">
          <span className="dash-mark" aria-hidden="true">
            <Icon name="zap" />
          </span>
          <ul role="tablist" aria-orientation="vertical">
            {TABS.map((t) => (
              <li key={t.id}>
                <button type="button" role="tab" aria-selected={tab === t.id} aria-controls="dash-main" className="dash-tab" onClick={() => setTab(t.id)} title={t.label}>
                  <Icon name={t.icon} />
                  <span>{t.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <header className="dash-head">
          <div>
            <p className="dash-hello">Welcome{(profile?.name || user.name) && `, ${profile?.name || user.name}`}</p>
            <h1 className="dash-who">Dashboard</h1>
          </div>
          <div className="dash-tools">
            <span className="dash-loc">
              <Icon name="map-pin" />
              {area?.area ?? FOCUS_AREA.name} · planned focus area
            </span>
            <button type="button" className="dash-tool" aria-label="Search a destination" title="Search a destination" aria-haspopup="dialog" aria-expanded={searching} onClick={() => setSearching(true)}>
              <Icon name="search" />
            </button>
            <button type="button" className="dash-tool" aria-label="Notifications" onClick={() => setTab('notifications')}>
              <Icon name="bell" />
            </button>
            <button type="button" className="dash-tool" aria-label="Your account" onClick={() => setTab('account')}>
              <Icon name="user-check" />
            </button>
            <button type="button" className="dash-tool" aria-label={leaving ? 'Signing out' : 'Sign out'} title="Sign out" disabled={leaving} onClick={onLeave}>
              <Icon name="power" />
            </button>
          </div>
        </header>

        <div className="dash-main" id="dash-main" role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label}>
          {leaveError && (
            <p className="auth-msg dash-wide" data-kind="error" role="alert">
              <Icon name="circle-alert" /> {leaveError}
            </p>
          )}
          {tab !== 'account' && p.status === 'ready' && !profile && (
            <section className="dash-card dash-wide lg" data-reveal>
              <h2 className="h3">Complete your profile</h2>
              <p className="muted">Add your role, city and vehicle. It takes about a minute.</p>
              <div className="dash-actions">
                <ButtonLink to="/create-account" icon="arrow-right" size="sm">
                  Complete profile
                </ButtonLink>
              </div>
            </section>
          )}
          {tab === 'overview' || tab === 'find' || tab === 'maps' ? (
            <>
              <section className="dash-map lg" data-reveal data-sheen aria-label="Planned focus area, illustration">
                <span className="lg-sheen" aria-hidden="true" />
                <FocusAreaSchematic area={area} />
              </section>
              <AreaSelect selected={area} onSelect={setArea} />
              <section className="dash-card lg" data-reveal style={{ '--i': 1 } as CSSProperties}>
                <h2 className="h3">Charging discovery</h2>
                <p className="muted">The app is planned to show compatible hosts. No hosts are listed today. This website only checks whether you are inside the planned focus area.</p>
                <div className="dash-actions">
                  <ButtonLink to="/#emergency" variant="glass" size="sm" iconStart="life-buoy">
                    Low battery guidance
                  </ButtonLink>
                </div>
              </section>
              <section className="dash-card lg" data-reveal style={{ '--i': 2 } as CSSProperties} aria-label="Sample request timeline">
                <div className="dash-card-head">
                  <h2 className="h3">Active request</h2>
                  <span className="preview-tag">Illustration</span>
                </div>
                <ol className="dash-tl" role="list">
                  {SAMPLE_STEPS.map((s, i) => (
                    <li key={s} className={i < 3 ? 'done' : i === 3 ? 'now' : undefined}>
                      <span aria-hidden="true" />
                      {s}
                    </li>
                  ))}
                </ol>
                <p className="muted small">How a request is planned to look in the app. You have no active request on this website.</p>
              </section>
            </>
          ) : tab === 'activity' ? (
            <Empty icon="activity" title="Charging history is planned for the app" text="Completed sessions and ratings are planned for the Activity tab of the NEARVOLT EV app." />
          ) : tab === 'notifications' ? (
            <Empty icon="bell" title="No notifications" text="Request updates (accepted, arriving, completed) are planned as app notifications." />
          ) : tab === 'safety' ? (
            <Empty icon="shield-check" title="Safety and trust" text="Host verification, a private session PIN and private host locations are planned or in development." link={{ to: '/#trust', label: 'See the status of each protection' }} />
          ) : tab === 'settings' ? (
            <section className="dash-card lg" data-reveal>
              <h2 className="h3">Display</h2>
              <button type="button" className="setting" role="switch" aria-checked={theme === 'dark'} onClick={() => toggle()}>
                <span className="switch" aria-hidden="true" /> Dark theme
              </button>
              <p className="muted small">The site also follows your system theme until you choose.</p>
            </section>
          ) : (
            <section className="dash-card dash-wide lg" data-reveal aria-labelledby={uid}>
              <h2 className="h3" id={uid}>
                Your account
              </h2>
              <dl className="dash-dl">
                {user.email ? <Row k="Email" v={user.email} /> : <Row k="Mobile number" v={user.phone} />}
                <Row k="Sign-in" v={user.google ? 'Google' : user.email ? 'Email and password' : 'Mobile number'} />
                {profile && (
                  <>
                    <Row k="Name" v={profile.name} />
                    <Row k="Phone number" v={profile.phone} />
                    <Row k="City" v={profile.city} />
                    <Row k="Account role" v={profile.role} />
                    <Row k="Account status" v={profile.status} />
                  </>
                )}
              </dl>
              <ProfileStatus p={p} />
              <div className="dash-actions">
                {p.status === 'ready' && (
                  <ButtonLink to={profile ? '/create-account?edit=1' : '/create-account'} size="sm" icon="arrow-right">
                    {profile ? 'Edit profile' : 'Complete profile'}
                  </ButtonLink>
                )}
                <Button type="button" variant="glass" size="sm" iconStart="power" disabled={leaving} onClick={onLeave}>
                  {leaving ? 'Signing out…' : 'Sign out'}
                </Button>
              </div>
            </section>
          )}
        </div>

        <aside className="dash-rail" aria-label="Vehicle and request">
          <section className="dash-card lg" data-reveal>
            <div className="dash-card-head">
              <h2 className="h3">Your vehicle</h2>
            </div>
            {profile?.vehicleType ? (
              <dl className="dash-dl">
                <Row k="Vehicle" v={profile.vehicleType} />
                <Row k="Model" v={profile.vehicleModel} />
                <Row k="Connector" v={profile.connector} />
              </dl>
            ) : p.status === 'ready' ? (
              <p className="muted small">No vehicle added yet.</p>
            ) : (
              <ProfileStatus p={p} />
            )}
          </section>
          <section className="dash-card lg" data-reveal style={{ '--i': 1 } as CSSProperties}>
            <h2 className="h3">Battery (you confirm)</h2>
            <label className="dash-batt">
              <span className="dash-batt-v">{battery}%</span>
              <input type="range" min={1} max={100} value={battery} onChange={(e) => setBattery(Number(e.target.value))} aria-label="Battery percentage as shown on your vehicle" />
            </label>
            <p className="muted small">Set by you. NEARVOLT EV does not read vehicle telemetry.</p>
          </section>
          <section className="dash-card lg" data-reveal style={{ '--i': 2 } as CSSProperties}>
            <h2 className="h3">Nearby hosts</h2>
            <p className="dash-big" aria-label="No hosts listed">
              —
            </p>
            <p className="muted small">No hosts are listed yet, so no number is shown.</p>
          </section>
          <section className="dash-card lg" data-reveal style={{ '--i': 3 } as CSSProperties}>
            <h2 className="h3">Request status</h2>
            <p className="dash-status">
              <span aria-hidden="true" /> No active request
            </p>
          </section>
        </aside>
      </div>
      <DestinationSearch open={searching} onClose={() => setSearching(false)} />
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt>{k}</dt>
      <dd>{v || 'Not added'}</dd>
    </div>
  );
}

function ProfileStatus({ p }: { p: ReturnType<typeof useProfile> }) {
  if (p.status === 'unavailable') return <p className="muted small">Saving a profile or vehicle needs an account with an email address. To add them, sign in with Google or email.</p>;
  if (p.status === 'loading')
    return (
      <p className="muted small" role="status">
        Loading your profile…
      </p>
    );
  if (p.status === 'error')
    return (
      <p className="muted small" role="alert">
        Your profile did not load. {p.message}{' '}
        <button type="button" className="text-link" onClick={p.retry}>
          Try again
        </button>
      </p>
    );
  return null;
}

function Empty({ icon, title, text, link }: { icon: IconName; title: string; text: string; link?: { to: string; label: string } }) {
  return (
    <section className="dash-empty lg" data-reveal>
      <span className="tcard-ico">
        <Icon name={icon} />
      </span>
      <h2 className="h3">{title}</h2>
      <p className="muted">{text}</p>
      {link ? (
        <Link to={link.to} className="text-link">
          {link.label}
        </Link>
      ) : (
        <GetApp size="sm" />
      )}
    </section>
  );
}

/** Illustration only (not a map): a ring for the planned focus area. */
function FocusAreaSchematic({ area }: { area: PlannedArea | null }) {
  return (
    <div className="schem">
      <svg viewBox="0 0 640 360" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id="schem-g" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#05905a" stopOpacity=".32" />
            <stop offset="1" stopColor="#05905a" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="640" height="360" className="schem-bg" />
        <path d="M640 40 C 560 120, 540 220, 470 360 L640 360 Z" className="schem-sea" />
        {Array.from({ length: 9 }, (_, i) => (
          <path key={i} d={`M0 ${30 + i * 40} C 200 ${20 + i * 40}, 380 ${50 + i * 40}, 640 ${26 + i * 40}`} className="schem-road" />
        ))}
        {Array.from({ length: 8 }, (_, i) => (
          <path key={`v${i}`} d={`M${40 + i * 80} 0 L${20 + i * 80} 360`} className="schem-road" />
        ))}
        <circle cx="320" cy="180" r="150" fill="url(#schem-g)" />
        <circle cx="320" cy="180" r="130" className="schem-ring" />
        <circle cx="320" cy="180" r="6" className="schem-centre" />
      </svg>
      <div className="schem-label">
        <strong>{area ? `${area.area} · planned focus area` : `${FOCUS_AREA.name} · ${FOCUS_AREA.radiusKm} km planned radius`}</strong>
        {area && (
          <span>
            Planned radius: {FOCUS_AREA.radiusKm} km around central {FOCUS_AREA.name}
          </span>
        )}
        <span>Illustration, not to scale and not live</span>
      </div>
    </div>
  );
}
