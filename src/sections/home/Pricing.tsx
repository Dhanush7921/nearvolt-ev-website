import { PriceCard } from '../../components/PriceCard';
import { PRICING } from '../../config/site';

export function Pricing() {
  return (
    <section className="section" id="pricing" aria-labelledby="pricing-title">
      <div className="container grid-2 price-grid">
        <div className="section-head">
          <span className="kicker">Pricing</span>
          <h2 className="h2" id="pricing-title" data-kinetic>
            {PRICING.title}
          </h2>
        </div>
        <PriceCard />
      </div>
    </section>
  );
}
