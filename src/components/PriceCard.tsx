import { PRICING } from '../config/site';
import { Icon } from './Icon';

/** The complete public pricing statement. Nothing else about pricing is published. */
export function PriceCard() {
  return (
    <div className="price-card glass" data-gloss>
      <span className="price-rate">{PRICING.rate}</span>
      <ul className="tick-list" role="list">
        <li>
          <Icon name="check" /> {PRICING.confirm}
        </li>
        <li>
          <Icon name="check" /> {PRICING.noFee}
        </li>
      </ul>
    </div>
  );
}
