import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EDIT_LIMITS, parseEdit } from "./edit_policy.ts";
import { LIMITS, validEmail } from "../beta-apply/policy.ts";

const changes = (raw: unknown) => {
  const r = parseEdit(raw);
  assert.ok(r.ok, JSON.stringify(r));
  return r.changes;
};

test("limits match the public form", () => assert.deepEqual(EDIT_LIMITS, LIMITS));

test("email rule matches the public form", () => {
  for (const e of ["a@b.co", "ada.g@gmail.com", "bad", "a@b", "x y@z.com", `${"a".repeat(250)}@b.com`, "<a@b.com>"]) {
    assert.equal(parseEdit({ google_email: e }).ok, validEmail(e), e);
  }
});
test("only the supplied fields come back, trimmed, emails lowercased", () => {
  assert.deepEqual(changes({ name: "  Ada ", google_email: " Ada.G@Gmail.com " }), { name: "Ada", google_email: "ada.g@gmail.com" });
});
test("company answer and name travel together", () => {
  assert.deepEqual(changes({ in_company: false, company_name: "Old" }), { in_company: false, company_name: null });
  assert.deepEqual(changes({ in_company: true, company_name: " RSC " }), { in_company: true, company_name: "RSC" });
  assert.equal(parseEdit({ in_company: true }).ok, false);
  assert.equal(parseEdit({ company_name: "RSC" }).ok, false);
});
test("decision, licence and unknown fields are refused, not ignored", () => {
  for (const k of ["status", "licence_id", "user_id", "grant_months", "consent_at", "notes", "id"]) {
    assert.equal(parseEdit({ name: "Ada", [k]: "x" }).ok, false, k);
  }
});
test("empty or malformed input is refused", () => {
  for (const bad of [null, undefined, [], "x", {}, { reason: "short" }, { actor_type: "star" }, { in_company: "yes" }, { name: 5 }]) {
    assert.equal(parseEdit(bad).ok, false, JSON.stringify(bad));
  }
});
test("every editable field is allowed by the migration's whitelist", () => {
  const sql = readFileSync(new URL("../../migrations/0054_beta_application_edits.sql", import.meta.url), "utf8");
  const all = changes({ name: "Ada", reason: "x".repeat(20), email: "a@b.co", google_email: "a@b.co", town: "Hull",
    actor_type: "amateur", in_company: true, company_name: "RSC" });
  const list = /v_key not in \(([^)]*)\)/.exec(sql)?.[1] ?? "";
  assert.deepEqual([...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort(), Object.keys(all).sort());
});
