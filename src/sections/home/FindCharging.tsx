import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { ButtonLink, GetApp } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { BIKE_CONNECTORS, CAR_CONNECTORS, NOT_SURE } from '../../config/connectors';
import { EMERGENCY_DISCLAIMER, FOCUS_AREA, playLive } from '../../config/site';
import { straightLineKm } from '../../lib/area';
import { useReveal } from '../../lib/reveal';

const VEHICLES = ['Electric car', 'Electric scooter or bike'] as const;
type Vehicle = (typeof VEHICLES)[number];
const CONNECTORS: Record<Vehicle, string[]> = {
  'Electric car': [...CAR_CONNECTORS, NOT_SURE],
  'Electric scooter or bike': [...BIKE_CONNECTORS, NOT_SURE],
};
const LOW_BATTERY = 'Low battery';
const CHIPS = ['Open hours', 'Compatible hosts', 'Nearby', LOW_BATTERY] as const;

type Where = { lat: number; lng: number; accuracy: number } | null;
type Result = { status: 'inside'; km: number | null } | { status: 'outside'; km: number } | { status: 'unknown-text'; text: string };

export function FindCharging() {
  const ref = useRef<HTMLElement>(null);
  const uid = useId();
  const [vehicle, setVehicle] = useState<Vehicle>('Electric car');
  const [connector, setConnector] = useState(CAR_CONNECTORS[0]);
  const [battery, setBattery] = useState(35);
  const [emergency, setEmergency] = useState(false);
  const [chips, setChips] = useState<string[]>(['Compatible hosts', 'Nearby']);
  const [text, setText] = useState('');
  const [where, setWhere] = useState<Where>(null);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  useReveal(ref);

  useEffect(() => setConnector(CONNECTORS[vehicle][0]), [vehicle]);
  const isOn = (c: string) => (c === LOW_BATTERY ? emergency : chips.includes(c));
  const toggleChip = (c: string) => {
    if (c === LOW_BATTERY) return setEmergency((e) => !e);
    setChips((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]));
  };

  const locate = () => {
    setLocError('');
    if (!('geolocation' in navigator)) return setLocError('This browser cannot share your location. Type your city instead.');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        setWhere({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
        setText('');
      },
      (e) => {
        setLocating(false);
        setLocError(e.code === e.PERMISSION_DENIED ? 'Location permission was declined. Type your city or locality instead.' : 'We could not get your location. Type your city instead.');
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 },
    );
  };

  // Runs entirely in the browser: the location is compared with the planned focus area and is never sent anywhere.
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const typed = text.trim();
    if (where) {
      const km = straightLineKm(where, FOCUS_AREA.center);
      setResult({ status: km <= FOCUS_AREA.radiusKm ? 'inside' : 'outside', km });
    } else if (typed) {
      setResult(/visakha|vizag/i.test(typed) ? { status: 'inside', km: null } : { status: 'unknown-text', text: typed });
    } else {
      setLocError('Use your location or type a city to check the focus area.');
      return;
    }
    requestAnimationFrame(() => resultRef.current?.focus());
  };

  const low = battery <= 10;

  return (
    <section className="section find" id="find" ref={ref} aria-labelledby={`${uid}-t`}>
      <div className="find-aura" aria-hidden="true" />
      <div className="container find-inner">
        <div className="find-head">
          <span className="eyebrow" data-reveal>
            Planned charging discovery
          </span>
          <h2 className="h1 mask-reveal" id={`${uid}-t`}>
            <span className="mask-line">
              <span>Find your</span>
            </span>
            <span className="mask-line">
              <span className="ink-emerald">next charge.</span>
            </span>
          </h2>
          <p className="lede" data-reveal style={{ '--i': 2 } as CSSProperties}>
            Tell us your vehicle and where you are, and see whether you are inside our planned focus area in {FOCUS_AREA.name}. This check runs in your browser. It does not search live chargers.
          </p>
        </div>

        <form className="composer lg" onSubmit={onSubmit} noValidate data-reveal data-sheen style={{ '--i': 3 } as CSSProperties} aria-describedby={`${uid}-note`}>
          <span className="lg-sheen" aria-hidden="true" />
          <div className="composer-loc">
            <Icon name="map-pin" className="icon composer-pin" />
            <label className="sr-only" htmlFor={`${uid}-loc`}>
              City or locality
            </label>
            <input
              id={`${uid}-loc`}
              className="composer-input"
              list={`${uid}-areas`}
              placeholder={where ? `Current location (±${Math.round(where.accuracy)} m)` : 'Type a city or locality, e.g. Visakhapatnam'}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (where) setWhere(null);
                setLocError('');
              }}
              autoComplete="address-level2"
              maxLength={80}
            />
            <datalist id={`${uid}-areas`}>
              <option value={FOCUS_AREA.name} />
            </datalist>
            <button type="button" className={`composer-gps${where ? ' is-on' : ''}`} onClick={locate} disabled={locating} aria-label="Use my location">
              <Icon name={locating ? 'loader-circle' : 'locate-fixed'} className={`icon${locating ? ' spin' : ''}`} />
              <span>{where ? 'Location set' : 'Use my location'}</span>
            </button>
          </div>
          {locError && (
            <p className="composer-error" role="alert">
              <Icon name="circle-alert" /> {locError}
            </p>
          )}

          <div className="composer-grid">
            <label className="cfield">
              <span>Vehicle</span>
              <select value={vehicle} onChange={(e) => setVehicle(e.target.value as Vehicle)}>
                {VEHICLES.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label className="cfield">
              <span>Connector</span>
              <select value={connector} onChange={(e) => setConnector(e.target.value)}>
                {CONNECTORS[vehicle].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="cfield cfield-range">
              <span>
                Battery <output>{battery}%</output>
              </span>
              <input type="range" aria-label="Battery" min={1} max={100} value={battery} onChange={(e) => setBattery(Number(e.target.value))} aria-valuetext={`${battery} percent, as you see it on your vehicle`} style={{ '--v': `${battery}%` } as CSSProperties} />
            </label>
            <label className="cfield cfield-switch">
              <span>{LOW_BATTERY}</span>
              <button type="button" role="switch" aria-checked={emergency} className="cswitch" onClick={() => setEmergency((v) => !v)}>
                <span aria-hidden="true" />
                {emergency ? 'On' : 'Off'}
              </button>
            </label>
          </div>

          <div className="composer-bar">
            <div className="chips" role="group" aria-label="Preferences">
              {CHIPS.map((c) => (
                <button key={c} type="button" className="chip" aria-pressed={isOn(c)} onClick={() => toggleChip(c)}>
                  {isOn(c) && <Icon name="check" />}
                  {c}
                </button>
              ))}
            </div>
            <button type="submit" className="composer-go" data-magnetic="0.2">
              <span>Find Charging</span>
              <span className="composer-go-ico">
                <Icon name="arrow-right" />
              </span>
            </button>
          </div>
          <p className="composer-note" id={`${uid}-note`}>
            Battery level is what you read on your vehicle; the website does not connect to it. Your location is not sent or stored. Preferences preview the filters planned for the app.
          </p>
        </form>

        <div className="find-result" ref={resultRef} tabIndex={-1} aria-live="polite">
          {result && <ResultCard r={result} low={low || emergency} vehicle={vehicle} connector={connector} />}
        </div>
      </div>
    </section>
  );
}

function ResultCard({ r, low, vehicle, connector }: { r: Result; low: boolean; vehicle: string; connector: string }) {
  const safety = low && (
    <div className="result-safety" role="note">
      <Icon name="triangle-alert" />
      <p>
        {EMERGENCY_DISCLAIMER} If your vehicle cannot move, use your manufacturer’s or insurer’s roadside assistance.
      </p>
    </div>
  );
  if (r.status === 'inside')
    return (
      <div className="result lg is-in">
        <span className="result-badge ok">
          <Icon name="circle-check" /> Inside the planned focus area
        </span>
        <h3 className="h3">{FOCUS_AREA.name} is where we plan to start.</h3>
        <p className="muted">
          {r.km !== null && `You are about ${r.km < 1 ? 'less than 1' : r.km.toFixed(1)} km (straight line) from the centre of the planned ${FOCUS_AREA.radiusKm} km area. `}
          No hosts are listed yet. The app is planned to show options that fit {vehicle === 'Electric car' ? 'an electric car' : 'an electric scooter or bike'}
          {connector === NOT_SURE ? '' : ` with ${connector}`}.
        </p>
        {safety}
        <div className="result-actions">
          <GetApp>{playLive ? 'Continue in the app' : 'Get the App'}</GetApp>
          <ButtonLink to="/contact?form=driver" variant="glass">
            Join early access
          </ButtonLink>
        </div>
      </div>
    );
  return (
    <div className="result lg is-in">
      <span className="result-badge warn">
        <Icon name="map-pinned" /> {r.status === 'outside' ? 'Outside the planned focus area' : 'Not in the planned focus area'}
      </span>
      <h3 className="h3">{r.status === 'outside' ? 'We are not planning to start where you are.' : `We could not match “${r.text}”.`}</h3>
      <p className="muted">
        {r.status === 'outside'
          ? `You are about ${Math.round(r.km)} km (straight line) from ${FOCUS_AREA.name}, our initial focus area.`
          : `Our initial focus area is ${FOCUS_AREA.name}, Andhra Pradesh. If you are nearby, choose “Use my location” for a closer check. The website does not look up typed addresses.`}
      </p>
      {safety}
      <div className="result-actions">
        <ButtonLink to="/contact?form=driver" icon="arrow-right">
          Ask for my city
        </ButtonLink>
      </div>
    </div>
  );
}
