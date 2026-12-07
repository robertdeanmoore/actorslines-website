import { test } from "node:test";
import assert from "node:assert/strict";
import { currentLicenceByUser, PRODUCT_RANK } from "./licenceList.ts";
import { codeUsesLabel } from "./codeUses.ts";

const NOW = new Date("2026-12-03T12:00:00Z");
const lic = (user_id: string, ends_at: string, o: Record<string, string> = {}) => ({
  user_id, product_code: "unlimited_6mo" as const, starts_at: "2026-12-01T00:00:00Z", ends_at,
  status: "active" as never, ...o,
});

test("F12: only active, started, unexpired licences count as current", () => {
  const m = currentLicenceByUser([
    lic("a", "2027-06-03T00:00:00Z"),
    lic("b", "2026-12-02T00:00:00Z"),
    lic("c", "2027-06-03T00:00:00Z", { status: "revoked" }),
    lic("d", "2027-06-03T00:00:00Z", { starts_at: "2026-12-10T00:00:00Z" }),
  ], NOW);
  assert.deepEqual([...m.keys()], ["a"]);
});
test("F12: the licence ending last wins when a user has several", () => {
  const m = currentLicenceByUser([
    lic("a", "2027-01-01T00:00:00Z"),
    lic("a", "2027-06-03T00:00:00Z"),
  ], NOW);
  assert.equal(m.get("a")?.ends_at, "2027-06-03T00:00:00Z");
});
test("P2.2a: unlimited_6mo beats single_play_6mo even when the single play ends later", () => {
  const single = lic("b", "2027-08-01T00:00:00Z", { product_code: "single_play_6mo" });
  const unlimited = lic("b", "2027-06-01T00:00:00Z"); // ends earlier, higher rank
  const mb = currentLicenceByUser([single, unlimited], NOW);
  assert.equal(mb.get("b")?.product_code, "unlimited_6mo");
});
test("P2.2a: equal ranks still tie-break on latest ends_at", () => {
  const early = lic("a", "2027-01-01T00:00:00Z");
  const late = lic("a", "2027-06-03T00:00:00Z");
  const m = currentLicenceByUser([late, early], NOW);
  assert.equal(m.get("a")?.ends_at, "2027-06-03T00:00:00Z");
});
test("P2.2a: PRODUCT_RANK covers every product code in ascending tier order", () => {
  assert.equal(PRODUCT_RANK.free, 0);
  assert.ok(PRODUCT_RANK.single_play_6mo < PRODUCT_RANK.unlimited_6mo);
  assert.ok(PRODUCT_RANK.unlimited_6mo < PRODUCT_RANK.group_master);
  assert.ok(PRODUCT_RANK.comp_rolling < PRODUCT_RANK.admin_full);
});
test("F13: code uses read as 'N of M uses', never 'N/M used'", () => {
  assert.equal(codeUsesLabel(1, 50), "1 of 50 uses");
  assert.equal(codeUsesLabel(0, 1), "0 of 1 use");
});
