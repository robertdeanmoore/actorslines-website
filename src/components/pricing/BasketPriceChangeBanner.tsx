import Callout from "../ui/Callout";
import { formatPence } from "../../lib/entitlements";
import { formatLondonDeadline } from "../../lib/pricing";

export interface BasketPriceChangeBannerProps {
  /** What caused the change, e.g. "sale" or "early-renewal window" — shown in the sentence. */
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
  const hasDeadline = Boolean(deadlineIso) && Number.isFinite(Date.parse(deadlineIso));
  return (
    <Callout tone="warning" className={className}>
      <span aria-live="polite">
        {hasDeadline ? (
          <>
            Price updated before payment: The {reasonLabel} ended at{" "}
            {formatLondonDeadline(deadlineIso)}, so your total has updated from{" "}
            {formatPence(oldPricePence)} to {formatPence(newPricePence)}. Please review and confirm
            to continue.
          </>
        ) : (
          <>
            Price updated before payment: The {reasonLabel} changed, so your total has updated from{" "}
            {formatPence(oldPricePence)} to {formatPence(newPricePence)}. Please review and confirm
            to continue.
          </>
        )}
      </span>
    </Callout>
  );
}
