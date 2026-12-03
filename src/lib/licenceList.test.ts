import { test } from "node:test";
import assert from "node:assert/strict";
import { currentLicenceByUser } from "./licenceList.ts";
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
test("F13: code uses read as 'N of M uses', never 'N/M used'", () => {
  assert.equal(codeUsesLabel(1, 50), "1 of 50 uses");
  assert.equal(codeUsesLabel(0, 1), "0 of 1 use");
});
