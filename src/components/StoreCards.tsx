import { PLAY_STORE_URL, playLive } from '../config/site';
import { Link } from '../lib/router';
import { Icon } from './Icon';

/** Original store glyphs (not the official badges): a play prism and a phone-with-plug mark. */
function PlayGlyph() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="store-glyph">
      <path d="M12 7.5 38.5 22.3a2 2 0 0 1 0 3.4L12 40.5a2 2 0 0 1-3-1.7V9.2a2 2 0 0 1 3-1.7Z" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
      <path d="M9.5 9 27 24 9.5 39" fill="none" stroke="currentColor" strokeWidth="2" opacity=".55" />
    </svg>
  );
}
function PhoneGlyph() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="store-glyph">
      <rect x="13" y="5" width="22" height="38" rx="5.5" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M21 9.5h6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path d="m25.5 17-5 8h4.5l-2 7 5.5-8.5H24l1.5-6.5Z" fill="currentColor" />
    </svg>
  );
}

export function StoreCards() {
  return (
    <div className="store-cards">
      <a className="store-card glass" href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer" aria-label="Google Play: get the NEARVOLT EV Android app (opens in a new tab)" data-gloss data-tilt="6" data-magnetic="0.12">
        <PlayGlyph />
        <span className="store-text">
          <small>{playLive ? 'Get it on' : 'Open the page on'}</small>
          <strong>Google Play</strong>
          <span className="store-meta">{playLive ? 'For Android' : 'Android · listing not public yet'}</span>
        </span>
        <span className="store-state is-live">
          <Icon name="arrow-up-right" />
        </span>
      </a>
      <div className="store-card glass is-soon" data-gloss data-tilt="6" role="group" aria-label="App Store: the iPhone app is planned">
        <PhoneGlyph />
        <span className="store-text">
          <small>Planned for the</small>
          <strong>App Store</strong>
          <span className="store-meta">iPhone</span>
        </span>
        <span className="store-state">Planned</span>
      </div>
      <p className="store-note muted">
        {playLive ? 'Want updates about new areas? ' : 'Google Play shows “not found” until the listing is public. '}
        <Link to="/contact?form=driver" className="text-link">
          Join early access
        </Link>{' '}
        and we will tell you {playLive ? 'when we open near you.' : 'when it opens.'}
      </p>
    </div>
  );
}
