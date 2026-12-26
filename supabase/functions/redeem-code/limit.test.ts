import { test } from "node:test";
import assert from "node:assert/strict";
import { REDEEM_LIMITS, redeemAllowed } from "./limit.ts";

test("allows under both limits, one bucket per user per window", async () => {
  const buckets: string[] = [];
  const ok = await redeemAllowed(async (a) => (buckets.push(a.p_bucket), { data: true, error: null }), "u1");
  assert.equal(ok, true);
  assert.deepEqual(buckets, REDEEM_LIMITS.map((l) => `${l.bucket}:u1`));
});
test("refuses when either window is over", async () => {
  for (const { bucket } of REDEEM_LIMITS) {
    const ok = await redeemAllowed(async (a) => ({ data: !a.p_bucket.startsWith(bucket), error: null }), "u1");
    assert.equal(ok, false, bucket);
  }
});
test("limiter error does not block a redeem", async () => {
  assert.equal(await redeemAllowed(async () => ({ data: null, error: new Error("down") }), "u1"), true);
});
