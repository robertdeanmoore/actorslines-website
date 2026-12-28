import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { BRAND_COLOUR, BRAND_LOGO_URL, brandEmail, escapeHtml, messageFields, TEXT_SIGNATURE } from "./email_brand.ts";
import { notifyEmail } from "../beta-apply/policy.ts";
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
// Every edge function source file that talks to the mail provider.
const functionsDir = new URL("../", import.meta.url);
const senders = readdirSync(functionsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .flatMap((d) =>
    readdirSync(new URL(`${d.name}/`, functionsDir))
      .filter((f) => f.endsWith(".ts") && !/[._]test\.ts$/.test(f))
      .map((f) => ({ dir: d.name, src: readFileSync(new URL(`${d.name}/${f}`, functionsDir), "utf8") }))
  )
  .filter((f) => f.src.includes("api.brevo.com"));

test("every mail-sending function is known (a new one must be added here and use the brand wrapper)", () => {
  assert.deepEqual(senders.map((f) => f.dir).sort(), [
    "beta-apply", "beta-decide", "dispatch", "inlet", "invite", "lifecycle", "notify-list", "script-admin",
    "submit-request-app",
  ]);
});
test("no mail body bypasses the brand wrapper", () => {
  for (const { dir, src } of senders) {
    assert.equal(src.split("api.brevo.com").length, 2, `${dir}: one send site`);
    assert.match(src, /import \{[^}]*\b(messageFields|brandEmail)\b[^}]*\} from "\.\/email_brand\.ts"/, dir);
    assert.match(src, /\.\.\.messageFields\(|brandEmail\(email\)/, dir);
    assert.doesNotMatch(src, /textContent:\s*text\b|htmlContent:(?!\s*branded\.html)/, dir);
  }
});
test("every mail-sending function keeps a byte-identical copy of the brand wrapper", () => {
  const here = readFileSync(new URL("./email_brand.ts", import.meta.url), "utf8");
  for (const { dir } of senders) {
    assert.equal(readFileSync(new URL(`${dir}/email_brand.ts`, functionsDir), "utf8"), here, dir);
  }
});
test("C1: admin notify email is text only; a planted URL stays plain text and no anchor exists", () => {
  const note = notifyEmail({
    name: "Eve", reason: "Visit http://evil.example/x now please, thank you", email: "eve@example.com",
    google_email: "eve@example.com", town: "http://evil.example/t", actor_type: "amateur",
    in_company: true, company_name: "http://evil.example/c",
  }, 7, 1);
  const f = messageFields({ subject: note.subject, text: note.text }, "admin");
  assert.equal(f.htmlContent, undefined);
  assert.ok(!/<a\s/i.test(JSON.stringify(f)));
  assert.ok(f.textContent.includes("http://evil.example/x"));
  assert.equal(f.textContent, note.text);
});
test("C1: applicant-facing mail still gets the branded html with links", () => {
  const f = messageFields({ subject: "s", text: "Open https://actorslines.app/invite/a" }, "applicant");
  assert.ok(f.htmlContent?.includes('<a href="https://actorslines.app/invite/a"'));
});
test("escapeHtml escapes the apostrophe", () => {
  assert.equal(escapeHtml("it's"), "it&#39;s");
});
