import Callout from "../ui/Callout";
import { formatLondonDeadline } from "../../lib/pricing";

export interface BasketPriceChangeBannerProps {
  /** What caused the change, e.g. "sale" or "introductory offer" — shown in the sentence. */
  reasonLabel: string;
  /** ISO instant the old price stopped being available. */
  deadlineIso: string;
  oldPricePence: number;
  newPricePence: number;
  className?: string;
}

/** Shown when a basket total moves between add-to-basket and payment (e.g. a sale ended). */
export default function BasketPriceChangeBanner({
  reasonLabel,
  deadlineIso,
  oldPricePence,
  newPricePence,
  className,
}: BasketPriceChangeBannerProps) {
  const gb = (p: number) => `£${(p / 100).toFixed(2)}`;
  return (
    <Callout tone="warning" className={className}>
      <span aria-live="polite">
        Price updated before payment: The {reasonLabel} ended at {formatLondonDeadline(deadlineIso)},
        so your total has updated from {gb(oldPricePence)} to {gb(newPricePence)}. Please review and
        confirm to continue.
      </span>
    </Callout>
  );
}
