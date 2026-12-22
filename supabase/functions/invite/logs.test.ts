import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// WIP #321 F7: no personal data in function logs. Every console call in these functions is one line.
const read = (d: string) => readFileSync(new URL(`../${d}/index.ts`, import.meta.url), "utf8");
const logLines = (src: string) => src.split("\n").filter((l) => /console\.(log|error|warn)\(/.test(l));

for (const d of ["invite", "lifecycle", "dispatch"]) {
  test(`${d}: no log line carries an address or a provider reply`, () => {
    const lines = logLines(read(d));
    assert.ok(lines.length > 0);
    for (const l of lines) {
      assert.doesNotMatch(l, /\$\{[^}]*(\bemail\b|\bto\b|\bdetail\b|\btoken\b|password|displayName)[^}]*\}/i, l);
    }
  });
}
test("invite: a request body cannot reach the logs through an error message", () => {
  assert.doesNotMatch(read("invite"), /e\.message/);
});
test("invite accept fails closed without a passed captcha", () => {
  const src = read("invite");
  assert.ok(src.includes('if (!captchaOk) return fail(403, "Captcha verification failed");'));
  assert.ok(src.includes("TURNSTILE_SECRET_KEY not configured: failing closed"));
});
