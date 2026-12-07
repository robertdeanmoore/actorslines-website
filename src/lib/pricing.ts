// Pricing types and pure helpers matching the P2.1 pricing RPCs (public_pricing_offers view,
// get_my_pricing_quote, admin pricing RPCs). Pure module: node --test runs pricing.test.ts.

export type PricingTierCode = "single_play_6mo" | "unlimited_6mo";

export interface PublicPricingOffer {
  product_code: PricingTierCode;
  display_name: string;
  duration_months: number;
  rrp_pence: number;
  sale_price_pence: number | null;
  sale_ends_at: string | null;
  discount_pct: number;
  effective_price_pence: number;
  server_now: string;
}

export type PricingWinningRule = "sale" | "price_lock" | "upgrade_delta" | "returning" | "rrp";

export interface PricingQuote {
  product_code: PricingTierCode;
  display_name: string;
  duration_months: number;
  rrp_pence: number;
  sale_price_pence: number | null;
  sale_ends_at: string | null;
  locked_price_pence: number | null;
  returning_price_pence: number | null;
  resolved_price_pence: number;
  winning_rule: PricingWinningRule;
  term_action: string;
  proposed_starts_at: string;
  proposed_ends_at: string;
  user_state: string;
  active_paid_ends_at: string | null;
  last_paid_ends_at: string | null;
  returning_window_ends_at: string | null;
  upgrade_delta_pence: number | null;
  evaluated_at: string;
}

export interface PricingTierSaleRow {
  product_code: PricingTierCode;
  sale_price_pence: number;
  starts_at: string;
  ends_at: string;
  cancelled_at: string | null;
  updated_at: string;
}

export interface PricingPolicyConfig {
  price_lock_enabled: boolean;
  upgrade_delta_enabled: boolean;
  returning_discount_pence: number;
  returning_window_days: number;
  eligible_sources: string[];
}

export interface PricingAuditEntry {
  id: number;
  actor: string | null;
  scope: string;
  action: string;
  before_state: unknown;
  after_state: unknown;
  note: string | null;
  created_at: string;
}

/** Whole-percent discount, floored; 0 unless the sale price is a genuine reduction. */
export function computeDiscountPct(rrpPence: number, salePence: number): number {
  return salePence < rrpPence && rrpPence > 0
    ? Math.floor(((rrpPence - salePence) / rrpPence) * 100)
    : 0;
}

const LONDON = "Europe/London";

/** "07 Dec 2026, 14:30 UK" — sale deadlines always show the Europe/London wall clock. */
export function formatLondonDeadline(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: LONDON,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("day")} ${get("month")} ${get("year")}, ${hour}:${get("minute")} UK`;
}

/** UTC ISO -> "YYYY-MM-DDTHH:mm" in Europe/London, for <input type="datetime-local"> values. */
export function utcToLondonInput(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: LONDON,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  // Midnight renders as "24" in some runtimes with hour12: false; normalise to "00".
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

export type SaleStatus = "active" | "scheduled" | "expired";

/** A sale's phase relative to `nowMs`: cancelled sales count as expired. */
export function getSaleStatus(
  sale: { starts_at: string; ends_at: string; cancelled_at: string | null } | null,
  nowMs: number = Date.now(),
): SaleStatus {
  if (!sale) return "expired";
  if (sale.cancelled_at) return "expired";
  if (nowMs < Date.parse(sale.starts_at)) return "scheduled";
  if (nowMs >= Date.parse(sale.ends_at)) return "expired";
  return "active";
}

/** "YYYY-MM-DDTHH:mm" wall-clock comparison (Europe/London local times from the inputs). */
export function validateSaleInput(params: {
  tier: PricingTierCode;
  rrpPence: number;
  salePricePence: number;
  startsLondon: string;
  endsLondon: string;
  effectiveSinglePence: number;
}): string | null {
  if (!(params.salePricePence > 0)) return "Sale price must be more than £0.";
  if (!(params.salePricePence < params.rrpPence)) return "Sale price must be less than the full price.";
  if (!(params.endsLondon > params.startsLondon)) return "The end time must be after the start time.";
  if (params.tier === "unlimited_6mo" && params.salePricePence < params.effectiveSinglePence) {
    return "Unlimited's sale price cannot be less than Single Play's current effective price.";
  }
  return null;
}
