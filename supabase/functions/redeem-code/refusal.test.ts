import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { auditReason, REDEEM_LIMIT, redeemBucket } from "./refusal.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const fn = read("./index.ts");

test("each refusal maps to a reason the migration accepts", () => {
  const sql = read("../../migrations/0053_redeem_failure_audit.sql");
  const allowed = [...(/not in \(([^)]*)\)/.exec(sql)?.[1] ?? "").matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
  assert.deepEqual(allowed, ["malformed", "invalid", "expired", "exhausted"]);
  assert.deepEqual(["malformed", "code_invalid", "code_expired", "code_exhausted"].map(auditReason), allowed);
});
test("limit is per user and checked before the code is redeemed", () => {
  assert.equal(REDEEM_LIMIT.max, 10);
  assert.notEqual(redeemBucket("a"), redeemBucket("b"));
  assert.ok(fn.indexOf('rpc("rate_limit_hit"') > 0);
  assert.ok(fn.indexOf('rpc("rate_limit_hit"') < fn.indexOf('rpc("redeem_code_tx"'));
});
test("both refusal paths are audited", () => {
  assert.ok(fn.includes('await auditRefusal("malformed")'));
  assert.ok(fn.includes("await auditRefusal(mapped.code)"));
});
test("the submitted code and its hash never reach the logs or the audit call", () => {
  for (const line of fn.split("\n").filter((l) => /console\.|log_redeem_failure/.test(l))) {
    assert.doesNotMatch(line, /rawCode|canonical|hash|body\b/, line);
  }
});
