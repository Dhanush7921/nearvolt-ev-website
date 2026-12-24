import { playLive } from '../../config/site';
import { StoreCards } from '../../components/StoreCards';

export function StoreSection() {
  return (
    <section className="section store-section" id="download" aria-labelledby="store-title">
      <div className="store-glow" data-depth="0.2" aria-hidden="true" />
      <div className="container store-inner">
        <div className="section-head">
          <span className="kicker">Download</span>
          <h2 className="h1" id="store-title" data-kinetic>
            {playLive ? 'NEARVOLT EV on your phone.' : 'On your phone, when it is ready.'}
          </h2>
          <p className="lede" data-scan>
            {playLive ? 'The Android app is on Google Play. An iPhone app is planned.' : 'The Android app comes first, on Google Play. An iPhone app is planned.'}
          </p>
        </div>
        <StoreCards />
      </div>
    </section>
  );
}
