import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildCardPersonalCopy,
  buildCustomerPricingBanner,
  buildSavePolicyParams,
  buildSaveTierSaleParams,
  computeDiscountPct,
  detectPriceChangeNotice,
  formatLondonDeadline,
  getSaleStatus,
  isAdminMutationAuditAction,
  londonInputToUtc,
  parsePriceChangedConflict,
  utcToLondonInput,
  validateSaleInput,
  WINNING_RULE_TEXT,
  type PricingQuote,
  type PublicPricingOffer,
} from "./pricing.ts";

test("computeDiscountPct floors whole percent and never returns a positive discount on a price rise", () => {
  assert.equal(computeDiscountPct(1000, 800), 20);
  assert.equal(computeDiscountPct(999, 900), 9); // 9.9% floors to 9
  assert.equal(computeDiscountPct(1000, 1200), 0); // sale above RRP
  assert.equal(computeDiscountPct(0, 500), 0); // no RRP
  assert.equal(computeDiscountPct(1000, 1000), 0); // same price
});

test("formatLondonDeadline renders DD MMM YYYY, HH:mm UK in Europe/London", () => {
  const iso = "2026-12-07T14:30:00Z";
  // In December London is UTC+0, so the wall clock matches UTC.
  assert.equal(formatLondonDeadline(iso), "07 Dec 2026, 14:30 UK");
  // Summer: 23:30 UTC is 00:30 the next day in London (BST).
  const summer = "2026-07-23T23:30:00Z";
  assert.equal(formatLondonDeadline(summer), "24 Jul 2026, 00:30 UK");
});

test("utcToLondonInput gives a datetime-local value in Europe/London", () => {
  assert.equal(utcToLondonInput("2026-12-07T14:30:00Z"), "2026-12-07T14:30");
  assert.equal(utcToLondonInput("2026-07-23T23:30:00Z"), "2026-07-24T00:30");
  // Midnight must render 00, never 24.
  assert.equal(utcToLondonInput("2026-12-07T00:00:00Z"), "2026-12-07T00:00");
});

test("londonInputToUtc resolves Europe/London wall time cleanly across GMT and BST", () => {
  assert.equal(londonInputToUtc("2026-12-07T14:30"), "2026-12-07T14:30:00.000Z");
  assert.equal(londonInputToUtc("2026-07-24T00:30"), "2026-07-23T23:30:00.000Z");
  assert.equal(londonInputToUtc("2026-10-25T00:30"), "2026-10-24T23:30:00.000Z");
  assert.equal(londonInputToUtc("bad"), null);
});

test("getSaleStatus phases: scheduled, active, expired, cancelled", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  const sale = { starts_at: "2026-12-01T00:00:00Z", ends_at: "2026-12-31T00:00:00Z", cancelled_at: null };
  assert.equal(getSaleStatus(sale, now), "active");
  assert.equal(getSaleStatus({ ...sale, starts_at: "2026-12-20T00:00:00Z" }, now), "scheduled");
  assert.equal(getSaleStatus({ ...sale, ends_at: "2026-12-05T00:00:00Z" }, now), "expired");
  assert.equal(getSaleStatus({ ...sale, cancelled_at: "2026-12-06T00:00:00Z" }, now), "expired");
  assert.equal(getSaleStatus(null, now), "expired");
  // End boundary: expired the moment the end passes.
  assert.equal(getSaleStatus(sale, Date.parse("2026-12-31T00:00:00Z")), "expired");
});

const base = {
  tier: "single_play_6mo" as const,
  rrpPence: 1500,
  salePricePence: 1200,
  startsLondon: "2026-12-01T10:00",
  endsLondon: "2026-12-31T10:00",
  effectiveSinglePence: 1000,
};

test("validateSaleInput accepts a valid sale", () => {
  assert.equal(validateSaleInput(base), null);
});

test("validateSaleInput rejects non-positive or full-price-or-higher sales", () => {
  assert.match(validateSaleInput({ ...base, salePricePence: 0 })!, /more than £0/);
  assert.match(validateSaleInput({ ...base, salePricePence: -5 })!, /more than £0/);
  assert.match(validateSaleInput({ ...base, salePricePence: 1500 })!, /less than the full price/);
  assert.match(validateSaleInput({ ...base, salePricePence: 2000 })!, /less than the full price/);
});

test("validateSaleInput rejects end before start", () => {
  assert.match(
    validateSaleInput({ ...base, endsLondon: "2026-11-30T10:00" })!,
    /after the start time/,
  );
  assert.match(validateSaleInput({ ...base, endsLondon: base.startsLondon })!, /after the start time/);
});

test("validateSaleInput keeps Unlimited's sale at or above Single's effective price", () => {
  assert.match(
    validateSaleInput({ ...base, tier: "unlimited_6mo", salePricePence: 999 })!,
    /Single Play/,
  );
  assert.equal(
    validateSaleInput({ ...base, tier: "unlimited_6mo", salePricePence: 1000 }),
    null,
  );
  // The guard only applies to unlimited_6mo.
  assert.equal(validateSaleInput({ ...base, salePricePence: 999 }), null);
});

test("buildSaveTierSaleParams passes p_starts_london/p_ends_london and checks unlimited against rrpUnlimited", () => {
  const okRes = buildSaveTierSaleParams({
    tier: "unlimited_6mo",
    rrpSinglePence: 999,
    rrpUnlimitedPence: 1499,
    pricePence: 1299,
    startsLondon: "2027-01-01T00:00",
    endsLondon: "2027-01-31T23:59",
    effectiveSinglePence: 999,
  });
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.deepEqual(okRes.payload, {
      p_product_code: "unlimited_6mo",
      p_sale_price_pence: 1299,
      p_starts_london: "2027-01-01T00:00",
      p_ends_london: "2027-01-31T23:59",
      p_note: null,
    });
  }

  const atRrp = buildSaveTierSaleParams({
    tier: "unlimited_6mo",
    rrpSinglePence: 999,
    rrpUnlimitedPence: 1499,
    pricePence: 1499,
    startsLondon: "2027-01-01T00:00",
    endsLondon: "2027-01-31T23:59",
    effectiveSinglePence: 999,
  });
  assert.equal(atRrp.ok, false);
});

test("buildSavePolicyParams passes p_eligible_sources, preserves price_lock_upgrade_delta_enabled, and enforces window >= 1", () => {
  const zeroWindow = buildSavePolicyParams({
    policy: null,
    returningDiscountPence: 200,
    returningWindowInput: "0",
  });
  assert.equal(zeroWindow.ok, false);

  const nonIntWindow = buildSavePolicyParams({
    policy: null,
    returningDiscountPence: 200,
    returningWindowInput: "180.5",
  });
  assert.equal(nonIntWindow.ok, false);

  const valid = buildSavePolicyParams({
    policy: {
      price_lock_enabled: true,
      price_lock_upgrade_delta_enabled: false,
      eligible_sources: ["purchase", "play_billing"],
    },
    returningDiscountPence: 200,
    returningWindowInput: "180",
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.deepEqual(valid.payload, {
      p_price_lock_enabled: true,
      p_upgrade_delta_enabled: false,
      p_returning_discount_pence: 200,
      p_returning_window_days: 180,
      p_eligible_sources: ["purchase", "play_billing"],
      p_note: null,
    });
  }
});

test("WINNING_RULE_TEXT and isAdminMutationAuditAction match 0048 SQL contract", () => {
  assert.deepEqual(Object.keys(WINNING_RULE_TEXT).sort(), [
    "active_sale",
    "locked_renewal",
    "returning_discount",
    "rrp",
  ]);
  for (const action of ["rrps_updated", "sale_saved", "sale_ended", "policy_updated"]) {
    assert.equal(isAdminMutationAuditAction(action), true);
  }
  assert.equal(isAdminMutationAuditAction("initial_seed"), false);
  assert.equal(isAdminMutationAuditAction("save_rrps"), false);
});

function makeQuote(overrides: Partial<PricingQuote> = {}): PricingQuote {
  return {
    product_code: "single_play_6mo",
    display_name: "Single Play",
    duration_months: 6,
    rrp_pence: 999,
    sale_price_pence: null,
    sale_ends_at: null,
    locked_price_pence: null,
    returning_price_pence: null,
    resolved_price_pence: 999,
    winning_rule: "rrp",
    term_action: "new_immediate",
    proposed_starts_at: "2026-12-07T12:00:00Z",
    proposed_ends_at: "2027-06-07T12:00:00Z",
    user_state: "new_or_trial_only",
    active_paid_ends_at: null,
    last_paid_ends_at: null,
    returning_window_ends_at: null,
    upgrade_delta_pence: null,
    evaluated_at: "2026-12-07T12:00:00Z",
    ...overrides,
  };
}

test("Clarity §1.3/§1.4/§2.2 customer wording renders price lock (0-day grace), returning, and non-stacking copy", () => {
  const lockSingle = makeQuote({
    product_code: "single_play_6mo",
    user_state: "active_paid_single",
    active_paid_ends_at: "2027-05-01T10:00:00Z",
    locked_price_pence: 799,
    resolved_price_pence: 799,
    winning_rule: "locked_renewal",
    term_action: "stack_same_tier",
  });
  const lockUnlimited = makeQuote({
    product_code: "unlimited_6mo",
    display_name: "Unlimited Plays",
    rrp_pence: 1499,
    user_state: "active_paid_single",
    active_paid_ends_at: "2027-05-01T10:00:00Z",
    locked_price_pence: 1299,
    resolved_price_pence: 1299,
    winning_rule: "locked_renewal",
    term_action: "upgrade_stack",
    upgrade_delta_pence: 200,
    proposed_ends_at: "2027-11-01T10:00:00Z",
  });

  const lockBanner = buildCustomerPricingBanner([lockSingle, lockUnlimited]);
  assert.equal(lockBanner?.title, "Your price lock is active");
  assert.match(lockBanner?.body ?? "", /keep your £7\.99 rate for another 6 months/);
  assert.match(lockBanner?.body ?? "", /won't lose any remaining days/);
  assert.match(lockBanner?.body ?? "", /0-day grace/);
  assert.match(lockBanner?.upgradeNote ?? "", /keep your £2\.00 discount off the £14\.99 standard price/);

  const upgradeCardCopy = buildCardPersonalCopy(lockUnlimited);
  assert.match(upgradeCardCopy.smallPrint, /£2\.00 discount carried over/);
  assert.doesNotMatch(upgradeCardCopy.smallPrint, /costs .* more/);

  const returningQuote = makeQuote({
    user_state: "lapsed_within_window",
    returning_price_pence: 799,
    resolved_price_pence: 799,
    winning_rule: "returning_discount",
  });
  const retBanner = buildCustomerPricingBanner([returningQuote]);
  assert.match(retBanner?.body ?? "", /Welcome back — you get £2\.00 off any 6-month plan\./);

  const saleBeatsReturning = makeQuote({
    user_state: "lapsed_within_window",
    sale_price_pence: 699,
    returning_price_pence: 799,
    resolved_price_pence: 699,
    winning_rule: "active_sale",
  });
  const nonStackCopy = buildCardPersonalCopy(saleBeatsReturning);
  assert.equal(
    nonStackCopy.bestPriceNote,
    "Best available price applied (public sale beats your £2.00 returning-user discount; discounts do not stack).",
  );
});

test("parsePriceChangedConflict and detectPriceChangeNotice handle 409 price_changed across deadline", async () => {
  const conflictResp = new Response(
    JSON.stringify({
      code: "price_changed",
      previous_price_pence: 799,
      reason: "sale_ended",
      deadline_at: "2027-01-31T23:59:00Z",
    }),
    { status: 409, headers: { "content-type": "application/json" } },
  );
  const parsed = await parsePriceChangedConflict({ context: conflictResp });
  assert.equal(parsed?.previousPricePence, 799);
  assert.equal(parsed?.reason, "sale_ended");

  const prevOffer: PublicPricingOffer = {
    product_code: "single_play_6mo",
    display_name: "Single Play",
    duration_months: 6,
    rrp_pence: 999,
    sale_price_pence: 799,
    sale_ends_at: "2027-01-31T23:59:00Z",
    discount_pct: 20,
    effective_price_pence: 799,
    server_now: "2027-01-31T23:58:00Z",
  };
  const nextOffer: PublicPricingOffer = {
    ...prevOffer,
    sale_price_pence: null,
    sale_ends_at: null,
    discount_pct: 0,
    effective_price_pence: 999,
    server_now: "2027-02-01T00:00:01Z",
  };
  const notice = detectPriceChangeNotice({
    productCode: "single_play_6mo",
    previousPricePence: 799,
    previousOffer: prevOffer,
    previousQuote: null,
    nextOffer,
    nextQuote: null,
    reason: parsed?.reason,
    deadlineIso: parsed?.deadlineIso,
  });
  assert.deepEqual(notice, {
    productCode: "single_play_6mo",
    reasonLabel: "sale",
    deadlineIso: "2027-01-31T23:59:00Z",
    oldPricePence: 799,
    newPricePence: 999,
  });
});
