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

export type PricingWinningRule = "active_sale" | "locked_renewal" | "returning_discount" | "rrp";

export const WINNING_RULE_TEXT: Record<PricingWinningRule, string> = {
  active_sale: "Sale price",
  locked_renewal: "Your price lock",
  returning_discount: "Returning-customer price",
  rrp: "Full price",
};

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
  price_lock_upgrade_delta_enabled: boolean;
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

export const ADMIN_MUTATION_ACTIONS = new Set([
  "rrps_updated",
  "sale_saved",
  "sale_ended",
  "policy_updated",
]);

export function isAdminMutationAuditAction(action: string): boolean {
  return ADMIN_MUTATION_ACTIONS.has(action);
}

/** Whole-percent discount, floored; 0 unless the sale price is a genuine reduction. */
export function computeDiscountPct(rrpPence: number, salePence: number): number {
  return salePence < rrpPence && rrpPence > 0
    ? Math.floor(((rrpPence - salePence) / rrpPence) * 100)
    : 0;
}

const LONDON = "Europe/London";

function formatPounds(pence: number): string {
  return `£${(pence / 100).toFixed(2)}`;
}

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

function londonOffsetMinutesAt(utcMs: number): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: LONDON,
    timeZoneName: "longOffset",
  }).formatToParts(new Date(utcMs));
  const tz = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT+00:00";
  const m = tz.match(/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/);
  if (!m) return 0;
  const sign = m[1] === "-" ? -1 : 1;
  const hh = Number.parseInt(m[2], 10);
  const mm = m[3] ? Number.parseInt(m[3], 10) : 0;
  return sign * (hh * 60 + mm);
}

/**
 * Converts "YYYY-MM-DDTHH:mm" Europe/London wall time to a UTC ISO string using two-pass
 * offset resolution (used for admin preview timestamps; sale RPCs accept London wall time directly).
 */
export function londonInputToUtc(londonLocal: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(londonLocal)) return null;
  const naiveMs = Date.parse(`${londonLocal}:00Z`);
  if (!Number.isFinite(naiveMs)) return null;
  const pass1 = naiveMs - londonOffsetMinutesAt(naiveMs) * 60000;
  const pass2 = naiveMs - londonOffsetMinutesAt(pass1) * 60000;
  return new Date(pass2).toISOString();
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

const LONDON_LOCAL_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export function buildSaveTierSaleParams(params: {
  tier: PricingTierCode;
  rrpSinglePence: number | null;
  rrpUnlimitedPence: number | null;
  pricePence: number | null;
  startsLondon: string;
  endsLondon: string;
  effectiveSinglePence: number;
  note?: string | null;
}):
  | {
      ok: true;
      payload: {
        p_product_code: PricingTierCode;
        p_sale_price_pence: number;
        p_starts_london: string;
        p_ends_london: string;
        p_note: string | null;
      };
    }
  | { ok: false; error: string } {
  if (params.pricePence == null) {
    return { ok: false, error: "Enter a nominated sale price." };
  }
  if (
    !LONDON_LOCAL_RE.test(params.startsLondon) ||
    !LONDON_LOCAL_RE.test(params.endsLondon) ||
    !Number.isFinite(Date.parse(`${params.startsLondon}:00Z`)) ||
    !Number.isFinite(Date.parse(`${params.endsLondon}:00Z`))
  ) {
    return { ok: false, error: "Enter both a start and an end date and time (UK)." };
  }
  const tierRrpPence =
    params.tier === "single_play_6mo"
      ? (params.rrpSinglePence ?? 0)
      : (params.rrpUnlimitedPence ?? 0);
  const validation = validateSaleInput({
    tier: params.tier,
    rrpPence: tierRrpPence,
    salePricePence: params.pricePence,
    startsLondon: params.startsLondon,
    endsLondon: params.endsLondon,
    effectiveSinglePence: params.tier === "unlimited_6mo" ? params.effectiveSinglePence : 0,
  });
  if (validation) return { ok: false, error: validation };
  return {
    ok: true,
    payload: {
      p_product_code: params.tier,
      p_sale_price_pence: params.pricePence,
      p_starts_london: params.startsLondon,
      p_ends_london: params.endsLondon,
      p_note: params.note ?? null,
    },
  };
}

export function buildSavePolicyParams(params: {
  policy: Pick<
    PricingPolicyConfig,
    "price_lock_enabled" | "price_lock_upgrade_delta_enabled" | "eligible_sources"
  > | null;
  returningDiscountPence: number | null;
  returningWindowInput: string;
  note?: string | null;
}):
  | {
      ok: true;
      payload: {
        p_price_lock_enabled: boolean;
        p_upgrade_delta_enabled: boolean;
        p_returning_discount_pence: number;
        p_returning_window_days: number;
        p_eligible_sources: string[];
        p_note: string | null;
      };
    }
  | { ok: false; error: string } {
  const disc = params.returningDiscountPence;
  if (disc == null || disc < 0 || disc > 10000) {
    return { ok: false, error: "Enter the returning discount in pounds (between £0 and £100)." };
  }
  const trimmedWindow = params.returningWindowInput.trim();
  const days = /^\d+$/.test(trimmedWindow) ? Number.parseInt(trimmedWindow, 10) : Number.NaN;
  if (!Number.isFinite(days) || days < 1 || days > 3650) {
    return { ok: false, error: "Enter the returning window in whole days (1 to 3650)." };
  }
  const sources =
    params.policy?.eligible_sources && params.policy.eligible_sources.length > 0
      ? params.policy.eligible_sources
      : ["purchase"];
  return {
    ok: true,
    payload: {
      p_price_lock_enabled: params.policy?.price_lock_enabled ?? true,
      p_upgrade_delta_enabled: params.policy?.price_lock_upgrade_delta_enabled ?? true,
      p_returning_discount_pence: disc,
      p_returning_window_days: days,
      p_eligible_sources: sources,
      p_note: params.note ?? null,
    },
  };
}

export interface CustomerPricingBanner {
  kind: "price_lock" | "returning";
  title: string;
  body: string;
  upgradeNote?: string;
}

/** Builds Clarity §1.3/§1.4/§2.2 banner wording for an authenticated user's pricing quotes. */
export function buildCustomerPricingBanner(quotes: PricingQuote[]): CustomerPricingBanner | null {
  if (quotes.length === 0) return null;
  const byTier = new Map(quotes.map((q) => [q.product_code, q]));
  const sample = quotes[0];

  if (sample.user_state === "active_paid_single" || sample.user_state === "active_paid_unlimited") {
    const activeTier: PricingTierCode =
      sample.user_state === "active_paid_unlimited" ? "unlimited_6mo" : "single_play_6mo";
    const activeQuote = byTier.get(activeTier) ?? sample;
    const endsAt = activeQuote.active_paid_ends_at;
    const lockedPrice = activeQuote.locked_price_pence;
    if (endsAt && lockedPrice != null) {
      const deadline = formatLondonDeadline(endsAt);
      const unlimitedQuote = byTier.get("unlimited_6mo");
      const upgradeNote =
        sample.user_state === "active_paid_single" &&
        unlimitedQuote &&
        unlimitedQuote.upgrade_delta_pence != null &&
        unlimitedQuote.upgrade_delta_pence > 0
          ? `Upgrade to Unlimited Plays before ${deadline} and keep your ${formatPounds(unlimitedQuote.upgrade_delta_pence)} discount off the ${formatPounds(unlimitedQuote.rrp_pence)} standard price.`
          : undefined;
      return {
        kind: "price_lock",
        title: "Your price lock is active",
        body: `Renew before ${deadline} to keep your ${formatPounds(lockedPrice)} rate for another 6 months. Your new 6 months will be added onto your current end date — you won't lose any remaining days. Once that deadline passes, the price lock expires immediately (0-day grace).`,
        upgradeNote,
      };
    }
  }

  if (sample.user_state === "lapsed_within_window") {
    const retQuote = quotes.find((q) => q.returning_price_pence != null);
    if (retQuote && retQuote.returning_price_pence != null) {
      const discountPence = Math.max(0, retQuote.rrp_pence - retQuote.returning_price_pence);
      if (discountPence > 0) {
        const windowText = retQuote.returning_window_ends_at
          ? ` Available until ${formatLondonDeadline(retQuote.returning_window_ends_at)}.`
          : "";
        return {
          kind: "returning",
          title: "Welcome back",
          body: `Welcome back — you get ${formatPounds(discountPence)} off any 6-month plan.${windowText}`,
        };
      }
    }
  }

  return null;
}

export interface CardPersonalCopy {
  eligibleBadge: string | null;
  bestPriceNote: string | null;
  smallPrint: string;
}

export function buildCardPersonalCopy(quote: PricingQuote | null): CardPersonalCopy {
  if (!quote) {
    return {
      eligibleBadge: null,
      bestPriceNote: null,
      smallPrint: "Manual renewal — never auto-renews.",
    };
  }

  const ruleLabel = WINNING_RULE_TEXT[quote.winning_rule] ?? "Your price";
  const resolvedFormatted = formatPounds(quote.resolved_price_pence);

  let eligibleBadge: string | null = null;
  if (quote.winning_rule === "locked_renewal") {
    eligibleBadge = `Your price lock: ${resolvedFormatted}`;
  } else if (quote.winning_rule === "returning_discount") {
    eligibleBadge = `Returning-customer price: ${resolvedFormatted}`;
  } else if (
    quote.winning_rule === "active_sale" &&
    (quote.returning_price_pence != null || quote.locked_price_pence != null)
  ) {
    eligibleBadge = `Sale price applied: ${resolvedFormatted}`;
  }

  let bestPriceNote: string | null = null;
  if (quote.winning_rule === "active_sale" && quote.returning_price_pence != null) {
    const retDisc = Math.max(0, quote.rrp_pence - quote.returning_price_pence);
    bestPriceNote = `Best available price applied (public sale beats your ${formatPounds(retDisc)} returning-user discount; discounts do not stack).`;
  } else if (quote.winning_rule === "active_sale" && quote.locked_price_pence != null) {
    const relation = quote.resolved_price_pence < quote.locked_price_pence ? "beats" : "matches";
    bestPriceNote = `Best available price applied (public sale ${relation} your ${formatPounds(quote.locked_price_pence)} price lock; discounts do not stack).`;
  } else if (
    quote.winning_rule === "locked_renewal" &&
    quote.term_action === "upgrade_stack" &&
    quote.upgrade_delta_pence != null &&
    quote.upgrade_delta_pence > 0 &&
    quote.active_paid_ends_at
  ) {
    bestPriceNote = `Upgrade to Unlimited Plays before ${formatLondonDeadline(quote.active_paid_ends_at)} and keep your ${formatPounds(quote.upgrade_delta_pence)} discount off the ${formatPounds(quote.rrp_pence)} standard price.`;
  } else if (quote.winning_rule === "locked_renewal" && quote.active_paid_ends_at) {
    bestPriceNote = `Renew before ${formatLondonDeadline(quote.active_paid_ends_at)} to keep your ${resolvedFormatted} rate for another 6 months (0-day grace — your new 6 months will be added onto your current end date).`;
  } else if (quote.winning_rule === "returning_discount" && quote.returning_price_pence != null) {
    const retDisc = Math.max(0, quote.rrp_pence - quote.returning_price_pence);
    bestPriceNote = `Welcome back — you get ${formatPounds(retDisc)} off any 6-month plan.`;
  }

  let smallPrint = `${ruleLabel}: ${resolvedFormatted}`;
  if (quote.term_action === "stack_same_tier" && quote.active_paid_ends_at) {
    smallPrint += ` · adds 6 months onto ${formatLondonDeadline(quote.active_paid_ends_at)} (0-day grace)`;
  } else if (quote.term_action === "upgrade_stack" && quote.active_paid_ends_at) {
    const carried =
      quote.upgrade_delta_pence != null && quote.upgrade_delta_pence > 0
        ? ` (${formatPounds(quote.upgrade_delta_pence)} discount carried over)`
        : "";
    smallPrint += ` · upgrades immediately and extends access to ${formatLondonDeadline(quote.proposed_ends_at)}${carried}`;
  } else if (quote.term_action === "downgrade_queued" && quote.active_paid_ends_at) {
    smallPrint += ` · starts after current plan ends on ${formatLondonDeadline(quote.active_paid_ends_at)}`;
  } else {
    smallPrint += " · Manual renewal — never auto-renews.";
  }

  return { eligibleBadge, bestPriceNote, smallPrint };
}

export interface PriceChangeNotice {
  productCode: PricingTierCode;
  reasonLabel: string;
  deadlineIso: string;
  oldPricePence: number;
  newPricePence: number;
}

export interface PriceChangedConflict {
  previousPricePence?: number;
  newQuote?: PricingQuote;
  reason?: string;
  deadlineIso?: string;
}

/** Recognizes HTTP 409 / `price_changed` payloads from edge function errors or direct JSON objects. */
export async function parsePriceChangedConflict(
  errOrPayload: unknown,
): Promise<PriceChangedConflict | null> {
  if (!errOrPayload || typeof errOrPayload !== "object") return null;
  const obj = errOrPayload as Record<string, unknown>;

  let body: Record<string, unknown> | null = null;
  let status = typeof obj.status === "number" ? obj.status : undefined;

  if (obj.code === "price_changed") {
    body = obj;
  } else if (obj.context && typeof obj.context === "object") {
    const ctx = obj.context as { status?: number; json?: () => Promise<unknown> };
    if (typeof ctx.status === "number") status = ctx.status;
    if (typeof ctx.json === "function") {
      try {
        const parsed = await ctx.json();
        if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
      } catch {
        body = null;
      }
    }
  }

  if (status !== 409 && body?.code !== "price_changed") return null;
  return {
    previousPricePence:
      typeof body?.previous_price_pence === "number" ? body.previous_price_pence : undefined,
    newQuote:
      body?.new_quote && typeof body.new_quote === "object"
        ? (body.new_quote as PricingQuote)
        : undefined,
    reason: typeof body?.reason === "string" ? body.reason : undefined,
    deadlineIso: typeof body?.deadline_at === "string" ? body.deadline_at : undefined,
  };
}

export function detectPriceChangeNotice(params: {
  productCode: PricingTierCode;
  previousPricePence: number;
  previousOffer: PublicPricingOffer | null;
  previousQuote: PricingQuote | null;
  nextOffer: PublicPricingOffer | null;
  nextQuote: PricingQuote | null;
  reason?: string;
  deadlineIso?: string;
}): PriceChangeNotice | null {
  const nextPricePence =
    params.nextQuote?.resolved_price_pence ?? params.nextOffer?.effective_price_pence ?? null;
  if (nextPricePence == null || nextPricePence === params.previousPricePence) return null;

  let reasonLabel = "offer";
  if (params.reason === "price_lock_expired" || params.previousQuote?.winning_rule === "locked_renewal") {
    reasonLabel = "early-renewal window";
  } else if (
    params.reason === "returning_window_expired" ||
    params.previousQuote?.winning_rule === "returning_discount"
  ) {
    reasonLabel = "returning-user discount window";
  } else if (params.reason === "sale_ended" || params.previousOffer?.sale_ends_at) {
    reasonLabel = "sale";
  }

  const deadlineIso =
    params.deadlineIso ??
    params.previousQuote?.sale_ends_at ??
    params.previousOffer?.sale_ends_at ??
    params.previousQuote?.active_paid_ends_at ??
    params.previousQuote?.returning_window_ends_at ??
    params.nextQuote?.evaluated_at ??
    params.nextOffer?.server_now ??
    "";

  return {
    productCode: params.productCode,
    reasonLabel,
    deadlineIso,
    oldPricePence: params.previousPricePence,
    newPricePence: nextPricePence,
  };
}
