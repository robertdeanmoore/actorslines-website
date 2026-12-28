import { test } from "node:test";
import assert from "node:assert/strict";
import { betaChanges, betaFormGate, betaSignedInNotice, groupTickState, type BetaApplication, type BetaEditForm } from "./beta.ts";

test("DEF602: only changed fields are sent, and the company pair travels together", () => {
  const base = { name: "Ada", reason: "r".repeat(20), email: "a@b.co", google_email: "a@b.co", town: "Hull", actor_type: "amateur" as const };
  const row = { ...base, in_company: false, company_name: null } as BetaApplication;
  const form: BetaEditForm = { ...base, in_company: false, company_name: "" };
  assert.deepEqual(betaChanges(row, form), {});
  assert.deepEqual(betaChanges(row, { ...form, google_email: " Ada@Gmail.com ", name: "Ada " }), { google_email: "ada@gmail.com" });
  assert.deepEqual(betaChanges(row, { ...form, in_company: true, company_name: " RSC " }), { in_company: true, company_name: "RSC" });
  const inCo = { ...row, in_company: true, company_name: "RSC" } as BetaApplication;
  assert.deepEqual(betaChanges(inCo, { ...form, in_company: false, company_name: "RSC" }), { in_company: false, company_name: null });
});

test("F16: signed-out visitor gets the form", () => {
  assert.deepEqual(betaFormGate(null), { mode: "form" });
  assert.deepEqual(betaFormGate(undefined), { mode: "form" });
  assert.deepEqual(betaFormGate("   "), { mode: "form" });
});
test("F16: every signed-in user gets the notice, whatever their licence", () => {
  assert.deepEqual(betaFormGate(" ada@example.com "), { mode: "signed_in", email: "ada@example.com" });
});
test("F16: notice text names the email and says how to apply with another", () => {
  assert.equal(
    betaSignedInNotice("ada@example.com"),
    "You're signed in as ada@example.com. Beta applications are made signed out; sign out to apply with another email.",
  );
});
test("F9: group tick is enabled only when approved, otherwise disabled with the reason", () => {
  assert.deepEqual(groupTickState("approved"), { disabled: false, reason: undefined });
  for (const s of ["pending", "rejected", "withdrawn"] as const) {
    const st = groupTickState(s);
    assert.equal(st.disabled, true);
    assert.match(st.reason ?? "", /after you accept/i);
  }
});

import { readFileSync } from "node:fs";

test("F3: the /beta form has no desktop max-width cap (phone is narrow by viewport, desktop uses the page width)", () => {
  const src = readFileSync(new URL("../pages/BetaPage.tsx", import.meta.url), "utf8");
  const form = src.match(/<form\b[^>]*>/)?.[0] ?? "";
  assert.ok(form.includes("onSubmit"), "found the apply form tag");
  assert.doesNotMatch(form, /maxWidth|max-width|max-w-/, "form tag must not cap its width");
});
