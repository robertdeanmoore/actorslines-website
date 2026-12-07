import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeDiscountPct,
  formatLondonDeadline,
  getSaleStatus,
  utcToLondonInput,
  validateSaleInput,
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
