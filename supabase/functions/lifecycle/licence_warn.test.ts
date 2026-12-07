import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldSuppressExpiryWarning, type WarnLicenceLike } from "./licence_warn.ts";

const U = "user-1";
const lic = (id: number, product_code: string, ends_at: string, user_id = U): WarnLicenceLike => ({
  id,
  user_id,
  product_code,
  ends_at,
});

// The licence under warning: a single play expiring 2027-01-10.
const single = lic(1, "single_play_6mo", "2027-01-10T00:00:00Z");

test("suppressed: equal/higher-rank stacked renewal ends more than 7 days later", () => {
  const stacked = lic(2, "unlimited_6mo", "2027-06-01T00:00:00Z");
  assert.equal(shouldSuppressExpiryWarning(single, [single, stacked]), true);
});

test("suppressed: same product_code (equal rank) counts when it ends >7 days later", () => {
  const renewal = lic(2, "single_play_6mo", "2027-07-01T00:00:00Z");
  assert.equal(shouldSuppressExpiryWarning(single, [single, renewal]), true);
});

test("not suppressed: stacked licence ends 7 days later or less", () => {
  const almost = lic(2, "unlimited_6mo", "2027-01-17T00:00:00Z"); // exactly +7d: not > 7d
  const soon = lic(3, "unlimited_6mo", "2027-01-14T00:00:00Z"); // +4d
  assert.equal(shouldSuppressExpiryWarning(single, [single, almost]), false);
  assert.equal(shouldSuppressExpiryWarning(single, [single, soon]), false);
});

test("not suppressed: other licence is a lower rank", () => {
  const unlimited = lic(1, "unlimited_6mo", "2027-01-10T00:00:00Z");
  const single = lic(2, "single_play_6mo", "2027-12-01T00:00:00Z"); // lower rank, ends much later
  assert.equal(shouldSuppressExpiryWarning(unlimited, [unlimited, single]), false);
});

test("not suppressed: another user's licence never suppresses", () => {
  const otherUser = lic(2, "unlimited_6mo", "2027-06-01T00:00:00Z", "user-2");
  assert.equal(shouldSuppressExpiryWarning(single, [single, otherUser]), false);
});

test("not suppressed: the licence itself (same id) does not suppress", () => {
  assert.equal(shouldSuppressExpiryWarning(single, [single]), false);
});

test("not suppressed with no other licences", () => {
  assert.equal(shouldSuppressExpiryWarning(single, []), false);
});
