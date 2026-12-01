import assert from "node:assert/strict";
import test from "node:test";
import { parseRedeemOrderRef, redeemKey, redeemKeyFromOrderRef } from "./redeemOrderRef.ts";

test("parses redeem:<hint>:<hash8>", () => {
  assert.deepEqual(parseRedeemOrderRef("redeem:ab12:0123abcd"), { hint: "ab12", hashPrefix: "0123abcd" });
});

test("non-redeem and empty order_refs give null", () => {
  assert.equal(parseRedeemOrderRef(null), null);
  assert.equal(parseRedeemOrderRef(undefined), null);
  assert.equal(parseRedeemOrderRef(""), null);
  assert.equal(parseRedeemOrderRef("stripe:xyz"), null);
  assert.equal(parseRedeemOrderRef("beta:redeem:ab12:0123abcd"), null);
});

test("malformed redeem refs give null", () => {
  assert.equal(parseRedeemOrderRef("redeem:"), null);
  assert.equal(parseRedeemOrderRef("redeem:ab12"), null);
  assert.equal(parseRedeemOrderRef("redeem:ab12:"), null);
  assert.equal(parseRedeemOrderRef("redeem::0123abcd"), null);
});

test("key matches between an order_ref and a code row, truncating a longer hash to 8", () => {
  const fromRef = redeemKeyFromOrderRef("redeem:ab12:0123abcd");
  assert.equal(fromRef, redeemKey("ab12", "0123abcdffffffff"));
  assert.notEqual(fromRef, redeemKey("ab12", "9999abcd"));
  assert.notEqual(fromRef, redeemKey("cd34", "0123abcd"));
  assert.equal(redeemKeyFromOrderRef("admin"), null);
});
