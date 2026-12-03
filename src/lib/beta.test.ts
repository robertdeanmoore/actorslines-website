import { test } from "node:test";
import assert from "node:assert/strict";
import { betaFormGate, betaSignedInNotice, groupTickState } from "./beta.ts";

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
