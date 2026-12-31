import { useRef } from 'react';
import { ButtonLink } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { EMERGENCY_DISCLAIMER } from '../../config/site';
import { useReveal } from '../../lib/reveal';

export function TrustSection() {
  const ref = useRef<HTMLElement>(null);
  useReveal(ref);
  return (
    <section className="section trust" id="trust" ref={ref} aria-labelledby="trust-title">
      <div className="container">
        <div className="emergency lg" id="emergency" data-reveal>
          <div className="emergency-copy">
            <span className="eyebrow">Safety guidance</span>
            <h2 className="h2" id="trust-title">Charge safely. Plan early.</h2>
            <p>
              Look for charging while your vehicle can still move. A home top-up is slow, so plan for a limited charge, not a full one, and keep your roadside assistance number ready.
            </p>
            <p className="emergency-112">
              <Icon name="phone" /> <span>{EMERGENCY_DISCLAIMER} <a href="tel:112">Call 112</a></span>
            </p>
          </div>
          <div className="emergency-actions">
            <ButtonLink to="/#find" icon="locate-fixed">Check the focus area</ButtonLink>
            <ButtonLink to="/safety" variant="glass">Safety principles</ButtonLink>
          </div>
        </div>
      </div>
    </section>
  );
}
