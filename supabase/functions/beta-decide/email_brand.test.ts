import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BRAND_COLOUR, BRAND_LOGO_URL, brandEmail, TEXT_SIGNATURE } from "./email_brand.ts";
import { acceptanceEmail } from "./beta_text.ts";

const sample = {
  subject: "Hello",
  text: "Hello Ada,\n\nOpen https://actorslines.app/invite/abc123. Then <b>go</b> & sign in.\n\nRob Moore, You Never Know Productions\n",
};

test("brandEmail: html has logo, brand rule and signature link", () => {
  const { html } = brandEmail(sample);
  assert.ok(html.includes(`<img src="${BRAND_LOGO_URL}"`));
  assert.ok(html.includes(BRAND_COLOUR));
  assert.ok(html.includes('<a href="https://actorslines.app" style="color:#5C1BAD;">actorslines.app</a>'));
});
test("brandEmail: logo is an absolute https URL on the live site", () => {
  assert.equal(BRAND_LOGO_URL, "https://actorslines.app/assets/logo-mark.png");
});
test("brandEmail: text is escaped in html, urls linked without trailing dot", () => {
  const { html } = brandEmail(sample);
  assert.ok(html.includes("&lt;b&gt;go&lt;/b&gt; &amp; sign in."));
  assert.ok(!html.includes("<b>go</b>"));
  assert.ok(html.includes('<a href="https://actorslines.app/invite/abc123" style="color:#5C1BAD;">https://actorslines.app/invite/abc123</a>.'));
});
test("brandEmail: text part keeps original body and appends the signature, subject untouched", () => {
  const out = brandEmail(sample);
  assert.equal(out.subject, "Hello");
  assert.ok(out.text.startsWith(sample.text));
  assert.ok(out.text.endsWith(TEXT_SIGNATURE));
});
test("brandEmail: a real beta email keeps every line in the html", () => {
  const e = acceptanceEmail({
    name: "Ada Lovelace", googleEmail: "ada.g@gmail.com", accountEmail: "ada@example.com",
    inviteLink: "https://actorslines.app/invite/abc123", expiryDate: "10 December 2026",
  });
  const { html } = brandEmail(e);
  assert.ok(html.includes("Step 1: Create your Actors Lines account"));
  assert.ok(html.includes("ada.g@gmail.com"));
});
test("beta-apply keeps a byte-identical copy of the brand wrapper", () => {
  const here = readFileSync(new URL("./email_brand.ts", import.meta.url), "utf8");
  const other = readFileSync(new URL("../beta-apply/email_brand.ts", import.meta.url), "utf8");
  assert.equal(other, here);
});
