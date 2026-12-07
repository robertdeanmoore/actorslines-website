import type { ReactNode } from "react";
import { Badge } from "./Badge";
import Button from "./Button";
import { formatLondonDeadline } from "../../lib/pricing";
import LinkButton from "./LinkButton";

export interface PricingProduct {
  name: string;
  price?: ReactNode;
  period?: string;
  included: string[];
  cta: {
    label: string;
    to?: string;
    href?: string;
    onClick?: () => void;
    busy?: boolean;
    disabled?: boolean;
  };
  smallPrint?: ReactNode;
  /** Shows a "Best value" badge above the name. */
  bestValue?: boolean;
  /** Discount line under the price, e.g. "Returning customers: £1 off". Text comes from the caller; no prices live here. */
  discountLine?: ReactNode;
  /** Full RRP in pence; shown struck through when a cheaper sale price is present. */
  rrpPence?: number;
  /** Current sale price in pence; null/undefined means no sale. */
  salePricePence?: number | null;
  /** Whole-percent saving to display on the sale badge (caller computes; from public_pricing_offers). */
  discountPct?: number;
  /** ISO deadline shown under the price when a sale is running. */
  saleEndsAt?: string | null;
  /** Shows the "Manual renewal — never auto-renews" info badge. */
  manualRenewal?: boolean;
  /** Eligibility note badge (e.g. personal price-lock), rendered in the discount row. */
  eligibleBadge?: string | null;
  /** One-line best-price explanation under the price. */
  bestPriceNote?: string | null;
}

export interface PricingCardProps {
  product: PricingProduct;
  headingLevel?: 2 | 3 | 4;
  className?: string;
}

function CheckIcon() {
  return (
    <svg
      className="al-pricing__check"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 10.5l4 4 8-9" />
    </svg>
  );
}

export default function PricingCard({ product, headingLevel = 3, className }: PricingCardProps) {
  const Heading = `h${headingLevel}` as "h2" | "h3" | "h4";

  const onSale =
    product.salePricePence != null &&
    product.rrpPence != null &&
    product.salePricePence < product.rrpPence;

  return (
    <div className={className ? `al-pricing ${className}` : "al-pricing"}>
      {product.bestValue ? <p className="al-pricing__badge">Best value</p> : null}
      <Heading className="al-pricing__name">{product.name}</Heading>
      {onSale ? (
        <p className="al-pricing__price">
          <s
            className="al-pricing__rrp"
            aria-label={`Was £${(product.rrpPence! / 100).toFixed(2)}`}
          >
            £{(product.rrpPence! / 100).toFixed(2)}
          </s>{" "}
          <span className="al-sr-only">
            Was £{(product.rrpPence! / 100).toFixed(2)}, now £{(product.salePricePence! / 100).toFixed(2)}
          </span>
          £{(product.salePricePence! / 100).toFixed(2)}
        </p>
      ) : product.price !== undefined ? (
        <p className="al-pricing__price">{product.price}</p>
      ) : (
        <p className="al-pricing__price-tba">Price to be announced</p>
      )}
      {onSale && product.discountPct ? (
        <div className="al-pricing__badges">
          <Badge tone="ok">{product.discountPct}% off</Badge>
        </div>
      ) : null}
      {product.period ? <p className="al-pricing__period">{product.period}</p> : null}
      {onSale && product.saleEndsAt ? (
        <p className="al-pricing__deadline">Offer ends {formatLondonDeadline(product.saleEndsAt)}</p>
      ) : null}
      {product.manualRenewal ? (
        <div className="al-pricing__badges">
          <Badge tone="info">Manual renewal — never auto-renews</Badge>
        </div>
      ) : null}
      {product.discountLine ? <p className="al-pricing__discount">{product.discountLine}</p> : null}
      {product.eligibleBadge ? (
        <div className="al-pricing__discount">
          <Badge tone="lilac">{product.eligibleBadge}</Badge>
        </div>
      ) : null}
      {product.bestPriceNote ? <p className="al-pricing__small">{product.bestPriceNote}</p> : null}
      <ul className="al-pricing__list">
        {product.included.map((item) => (
          <li key={item} className="al-pricing__item">
            <CheckIcon />
            <span>{item}</span>
          </li>
        ))}
      </ul>
      <div className="al-pricing__cta">
        {product.cta.onClick !== undefined ? (
          <Button
            variant="primary"
            block
            busy={product.cta.busy}
            disabled={product.cta.disabled}
            onClick={product.cta.onClick}
          >
            {product.cta.label}
          </Button>
        ) : product.cta.to !== undefined ? (
          <LinkButton variant="primary" block to={product.cta.to}>
            {product.cta.label}
          </LinkButton>
        ) : (
          <LinkButton variant="primary" block href={product.cta.href as string}>
            {product.cta.label}
          </LinkButton>
        )}
      </div>
      {product.smallPrint ? <p className="al-pricing__small">{product.smallPrint}</p> : null}
    </div>
  );
}
