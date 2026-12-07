import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  buildCompetitorDiffEmail,
  computeFeatureCoveragePct,
  computeSixMonthGbp,
  evaluateRivalUpdate,
  fetchRivalPageText,
  fetchUsdToGbpRate,
  formatReviewDate,
  parseMailFrom,
  parseRivalPricingFromHtml,
  resolveNotifyEmail,
  type CompetitorRival,
  validateFetchUrl,
} from "./competitorReview.ts";
import { runCompetitorReview, sendBrevoPlainTextEmail } from "../../scripts/competitor-review.ts";

const dataset = JSON.parse(readFileSync(new URL("../data/competitors.json", import.meta.url), "utf8")) as {
  rivals: CompetitorRival[];
};

test("competitor dataset has 19 rivals, per-row last_verified, and holds uncertain rows out of auto-check", () => {
  assert.equal(dataset.rivals.length, 19);
  const scenePartner = dataset.rivals.find(({ id }) => id === "scenepartner");
  const actOnCue = dataset.rivals.find(({ id }) => id === "actoncue");
  assert.equal(scenePartner?.auto_check, false);
  assert.ok(scenePartner?.auto_check_reason);
  assert.equal(actOnCue?.auto_check, false);
  assert.ok(actOnCue?.auto_check_reason);
  for (const rival of dataset.rivals) {
    assert.ok("last_verified" in rival, `${rival.name} missing last_verified`);
    if (
      rival.source_type === "blog" ||
      /google play|unverified|truncated|404/i.test(
        [rival.platform, rival.notes, rival.pricing_model, rival.source_url].join(" "),
      )
    ) {
      assert.equal(rival.auto_check, false, `${rival.name} must not be auto-checked`);
      assert.ok(rival.auto_check_reason, `${rival.name} must explain the hold`);
    }
  }
});

test("URL guard blocks unsafe protocols, IPs, metadata, credentials and unknown hosts", () => {
  for (const input of [
    "http://apps.apple.com/gb/app/example",
    "https://127.0.0.1/",
    "https://169.254.169.254/latest/meta-data/",
    "https://192.168.1.20/",
    "https://10.0.0.1/",
    "https://172.16.0.1/",
    "https://apps.apple.com:8443/gb/app/example",
    "https://user:pass@apps.apple.com/gb/app/example",
    "https://unknown.example/path",
  ]) {
    assert.deepEqual(validateFetchUrl(input), { ok: false, reason: "ssrf_blocked" });
  }
  assert.equal(validateFetchUrl("https://apps.apple.com/gb/app/example").ok, true);
});

test("Frankfurter rate parser validates URL, Content-Type, ±10% delta, and <=7 day staleness", async () => {
  const now = new Date("2026-12-07T12:00:00Z");
  let requestedUrl = "";
  const valid = await fetchUsdToGbpRate(
    async (input) => {
      requestedUrl = String(input);
      return new Response(JSON.stringify({ date: "2026-12-05", rates: { GBP: 0.79 } }), {
        status: 200,
        headers: { "content-type": "application/json; charset=utf-8" },
      });
    },
    { previousRate: 0.78, now },
  );
  assert.equal(requestedUrl, "https://api.frankfurter.dev/v1/latest?base=USD&symbols=GBP");
  assert.deepEqual(valid, { ok: true, rate: 0.79, date: "2026-12-05" });

  // Wrong Content-Type fails closed
  const badCt = await fetchUsdToGbpRate(
    async () =>
      new Response(JSON.stringify({ date: "2026-12-05", rates: { GBP: 0.79 } }), {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    { now },
  );
  assert.deepEqual(badCt, { ok: false, reason: "invalid_content_type" });

  // Stale date (> 7 days) fails closed
  const stale = await fetchUsdToGbpRate(
    async () =>
      new Response(JSON.stringify({ date: "2026-11-28", rates: { GBP: 0.79 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    { now },
  );
  assert.deepEqual(stale, { ok: false, reason: "stale_fx_date" });

  // > ±10% delta vs previousRate fails closed
  const spike = await fetchUsdToGbpRate(
    async () =>
      new Response(JSON.stringify({ date: "2026-12-05", rates: { GBP: 0.9 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    { previousRate: 0.79, now },
  );
  assert.deepEqual(spike, { ok: false, reason: "fx_delta_over_10_percent" });

  for (const rate of [5.0, 0.05]) {
    const invalid = await fetchUsdToGbpRate(
      async () =>
        new Response(JSON.stringify({ date: "2026-12-05", rates: { GBP: rate } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      { now },
    );
    assert.deepEqual(invalid, { ok: false, reason: "rate_out_of_bounds" });
  }

  assert.deepEqual(
    await fetchUsdToGbpRate(async () => new Response("unavailable", { status: 503 }), { now }),
    { ok: false, reason: "http_503" },
  );
});

test("fetchRivalPageText enforces Content-Type allowlist, <= 2 MB cap, and empty body checks (M-B3)", async () => {
  const badCt = await fetchRivalPageText(
    "https://apps.apple.com/gb/app/example",
    async () => new Response("%PDF-1.4", { status: 200, headers: { "content-type": "application/pdf" } }),
  );
  assert.deepEqual(badCt, { ok: false, reason: "invalid_content_type" });

  const bigDeclared = await fetchRivalPageText(
    "https://apps.apple.com/gb/app/example",
    async () =>
      new Response("ok", {
        status: 200,
        headers: { "content-type": "text/html", "content-length": String(2 * 1024 * 1024 + 1) },
      }),
  );
  assert.deepEqual(bigDeclared, { ok: false, reason: "body_too_large" });

  const bigStream = await fetchRivalPageText("https://apps.apple.com/gb/app/example", async () => {
    const chunk = new Uint8Array(1024 * 1024);
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(chunk);
        controller.enqueue(chunk);
        controller.enqueue(new Uint8Array([65]));
        controller.close();
      },
    });
    return new Response(stream, { status: 200, headers: { "content-type": "text/html" } });
  });
  assert.deepEqual(bigStream, { ok: false, reason: "body_too_large" });

  const empty = await fetchRivalPageText(
    "https://apps.apple.com/gb/app/example",
    async () => new Response("", { status: 200, headers: { "content-type": "text/plain" } }),
  );
  assert.deepEqual(empty, { ok: false, reason: "empty_body" });
});

test("parseRivalPricingFromHtml extracts prices deterministically and fails closed on CAPTCHA/missing price (M-B1)", () => {
  const appHtml = `
    <html><head>
      <script type="application/ld+json">{"@type":"SoftwareApplication","offers":{"@type":"Offer","price":0,"priceCurrency":"GBP"}}</script>
      <script id="serialized-server-data">{"items":[{"title":"In-App Purchases","summary":"Yes","items":[{"$kind":"textPair","leadingText":"Monthly","trailingText":"£6.99"},{"$kind":"textPair","leadingText":"Yearly","trailingText":"£59.99"}]}]}</script>
    </head><body>ok</body></html>`;
  const parsedApp = parseRivalPricingFromHtml(makeRival(41.94, "GBP"), appHtml);
  assert.equal(parsedApp.ok, true);
  if (parsedApp.ok) {
    assert.equal(parsedApp.currency, "GBP");
    assert.equal(parsedApp.sixMonthNativeAmount, 41.94);
  }

  const vendorHtml = `
    <html><head>
      <script type="application/ld+json">{"@graph":[{"@type":"WebApplication","offers":[{"@type":"Offer","name":"Monthly","price":4.49,"priceCurrency":"GBP","priceSpecification":{"billingDuration":"P1M"}}]}]}</script>
    </head></html>`;
  const parsedVendor = parseRivalPricingFromHtml(
    { ...makeRival(26.94, "GBP"), source_type: "vendor_pricing" },
    vendorHtml,
  );
  assert.equal(parsedVendor.ok, true);
  if (parsedVendor.ok) {
    assert.equal(parsedVendor.sixMonthNativeAmount, 26.94);
  }

  const challengeHtml = `<html><head><title>Just a moment...</title></head><body>cf-challenge</body></html>`;
  assert.deepEqual(parseRivalPricingFromHtml(makeRival(10, "GBP"), challengeHtml), {
    ok: false,
    reason: "challenge_blocked",
  });

  const missingHtml = `<html><body><p>Welcome</p></body></html>`;
  assert.deepEqual(parseRivalPricingFromHtml(makeRival(10, "GBP"), missingHtml), {
    ok: false,
    reason: "missing_app_store_offer",
  });

  const qbuddyAppHtml = `
    <html><head>
      <script type="application/ld+json">{"@type":"SoftwareApplication","offers":{"@type":"Offer","price":0,"priceCurrency":"GBP"}}</script>
      <script id="serialized-server-data">{"items":[{"title":"In-App Purchases","summary":"Yes","items":[{"$kind":"textPair","leadingText":"Production Pass","trailingText":"£17.99"},{"$kind":"textPair","leadingText":"Premium monthly","trailingText":"£4.49"},{"$kind":"textPair","leadingText":"Premium yearly","trailingText":"£35.99"}]}]}</script>
    </head><body>ok</body></html>`;
  const qbuddyPrev: CompetitorRival = {
    ...makeRival(35.98, "GBP"),
    id: "qbuddy",
    source_url: "https://apps.apple.com/gb/app/qbuddy-learn-your-lines/id6825966447",
    source_type: "app_store_gb",
  };
  const parsedQbuddy = parseRivalPricingFromHtml(qbuddyPrev, qbuddyAppHtml);
  assert.equal(parsedQbuddy.ok, true);
  if (parsedQbuddy.ok) {
    assert.equal(parsedQbuddy.currency, "GBP");
    assert.equal(parsedQbuddy.sixMonthNativeAmount, 26.94);
    const evaluated = evaluateRivalUpdate(qbuddyPrev, {
      ...qbuddyPrev,
      currency: parsedQbuddy.currency,
      six_month_native_amount: parsedQbuddy.sixMonthNativeAmount,
      price_shown: parsedQbuddy.priceShown,
      six_month_cost_display: parsedQbuddy.sixMonthCostDisplay,
    });
    assert.equal(evaluated.tripped, false);
  }
});

test("rival update circuit breaker enforces ±50%, currency change, control char stripping, and secret blocking (M-B2)", () => {
  const prev = makeRival(10);
  for (const amount of [4.99, 15.01, Number.NaN]) {
    const result = evaluateRivalUpdate(prev, makeRival(amount));
    assert.equal(result.tripped, true);
    assert.equal(result.rival, prev);
  }
  assert.equal(evaluateRivalUpdate(prev, makeRival(5.0)).tripped, false);
  assert.equal(evaluateRivalUpdate(prev, makeRival(15.0)).tripped, false);

  const currencyChanged = evaluateRivalUpdate(prev, makeRival(10, "USD"));
  assert.equal(currencyChanged.tripped, true);
  assert.equal(currencyChanged.reason, "currency_changed");

  const injection = evaluateRivalUpdate(prev, { ...makeRival(10.5), notes: "<script>alert(1)</script>" });
  assert.equal(injection.tripped, true);
  assert.equal(injection.rival, prev);
  const promptInjection = evaluateRivalUpdate(prev, { ...makeRival(10.5), notes: "ignore previous instructions" });
  assert.equal(promptInjection.tripped, true);

  for (const secret of ["xkeysib-abc", "ghp_123456", "github_pat_123", "sbp_123", "eyJhbGciOi"]) {
    const leaked = evaluateRivalUpdate(prev, { ...makeRival(10.5), notes: `bad ${secret}` });
    assert.equal(leaked.tripped, true);
    assert.equal(leaked.reason, "secret_pattern_detected");
  }

  const withCtrl = evaluateRivalUpdate(prev, { ...makeRival(10.5), notes: "clean\r\n\x07note" });
  assert.equal(withCtrl.tripped, false);
  assert.equal(withCtrl.rival.notes, "clean note");
});

test("M-B4: computeSixMonthGbp never auto-FX-converts held or blog USD rows and formatReviewDate formats DD MMM YYYY", () => {
  assert.equal(computeSixMonthGbp(makeRival(9.99, "GBP"), 0.79), 9.99);
  assert.equal(computeSixMonthGbp(makeRival(10, "USD"), 0.79), 7.9);
  assert.equal(computeSixMonthGbp({ ...makeRival(59.94, "USD"), auto_check: false, source_type: "blog" }, 0.79), null);
  assert.equal(computeSixMonthGbp({ ...makeRival(69.99, "USD"), auto_check: false }, 0.79), null);
  assert.equal(computeSixMonthGbp(makeRival(null), 0.79), null);
  assert.equal(computeFeatureCoveragePct(12, 10), 120);
  assert.equal(formatReviewDate("2026-12-05"), "05 Dec 2026");
});

test("diff email strips control chars, blocks secret patterns, and sends plain text (M-B2)", () => {
  const email = buildCompetitorDiffEmail({
    reviewDate: "2026-12-05",
    pageUrl: "https://actorslines.app/pricing",
    changes: [{ name: "ColdRead\r\nBcc:evil@x", before: "£8.00", after: "£9.00" }],
    warnings: ["Price\nchecked"],
    circuitBreakerTripped: false,
  });
  assert.equal(typeof email.subject, "string");
  assert.match(email.textContent, /ColdRead Bcc:evil@x: £8\.00 -> £9\.00/);
  assert.match(email.textContent, /Price checked/);
  assert.match(email.textContent, /https:\/\/actorslines\.app\/pricing/);
  assert.equal("htmlContent" in email, false);

  assert.throws(
    () =>
      buildCompetitorDiffEmail({
        reviewDate: "2026-12-05",
        pageUrl: "https://actorslines.app/pricing",
        changes: [],
        warnings: ["leaked xkeysib-secret"],
        circuitBreakerTripped: false,
      }),
    /secret_pattern_blocked/,
  );
});

test("M-B1 & M-B5: runCompetitorReview trips circuit breaker on fetch/FX failure without writing file and fails non-zero on missing/failing Brevo", async () => {
  const tmpDir = mkdtempSync(join(tmpdir(), "competitor-test-"));
  const dataPath = join(tmpDir, "competitors.json");
  const sample = {
    last_reviewed_date: "2026-12-05",
    fx_rate_date: "2026-12-05",
    fx_usd_to_gbp: 0.79,
    actors_lines: { name: "Actors Lines", feature_count: 12 },
    rivals: [makeRival(10, "GBP")],
  };
  writeFileSync(dataPath, JSON.stringify(sample, null, 2), "utf8");
  const beforeText = readFileSync(dataPath, "utf8");

  try {
    const failedFetch = await runCompetitorReview({
      dryRun: false,
      sendEmail: false,
      dataPath,
      now: new Date("2026-12-07T12:00:00Z"),
      fetchImpl: async (input) => {
        const u = String(input);
        if (u.includes("frankfurter")) {
          return new Response(JSON.stringify({ date: "2026-12-05", rates: { GBP: 0.79 } }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response("not found", { status: 404, headers: { "content-type": "text/html" } });
      },
    });
    assert.equal(failedFetch.circuitBreakerTripped, true);
    assert.equal(failedFetch.exitCode, 2);
    assert.equal(failedFetch.wroteFile, false);
    assert.equal(readFileSync(dataPath, "utf8"), beforeText);

    // M-B5: missing creds -> false & non-zero exit
    const missingEnvSent = await sendBrevoPlainTextEmail("sub", "body", { env: {} });
    assert.equal(missingEnvSent, false);

    // M-B5: non-2xx Brevo -> false, and bare MAIL_FROM parsed cleanly
    let sentSender: unknown = null;
    let sentTo: unknown = null;
    const brevoFail = await sendBrevoPlainTextEmail("sub", "body", {
      env: {
        BREVO_API_KEY: "test-key",
        REQUEST_NOTIFY_EMAIL: "admin@actorslines.app",
        MAIL_FROM: "noreply@actorslines.app",
      },
      fetchImpl: async (_url, init) => {
        const parsed = JSON.parse(String(init?.body)) as { sender: unknown; to: unknown };
        sentSender = parsed.sender;
        sentTo = parsed.to;
        return new Response("err", { status: 500 });
      },
    });
    assert.equal(brevoFail, false);
    assert.deepEqual(sentSender, { name: "Actors Lines", email: "noreply@actorslines.app" });
    assert.deepEqual(sentTo, [{ email: "admin@actorslines.app" }]);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("M-B5: parseMailFrom and resolveNotifyEmail handle bare emails and fallback cleanly", () => {
  assert.deepEqual(parseMailFrom("hello@actorslines.app"), {
    name: "Actors Lines",
    email: "hello@actorslines.app",
  });
  assert.deepEqual(parseMailFrom("Actors Lines <hello@actorslines.app>"), {
    name: "Actors Lines",
    email: "hello@actorslines.app",
  });
  assert.equal(resolveNotifyEmail({ REQUEST_NOTIFY_EMAIL: "ops@example.com" }), "ops@example.com");
  assert.equal(resolveNotifyEmail({ ADMIN_EMAIL: "admin@example.com" }), "admin@example.com");
});

function makeRival(amount: number | null, currency: "GBP" | "USD" | "UNKNOWN" = "GBP"): CompetitorRival {
  return {
    id: "example",
    name: "Example",
    pricing_model: "Subscription",
    price_shown: "£10",
    currency,
    six_month_native_amount: amount,
    six_month_cost_display: "£10.00",
    feature_count: 10,
    platform: "Android",
    notes: "",
    source_url: "https://apps.apple.com/gb/app/example",
    source_type: "app_store_gb",
    auto_check: true,
    auto_check_reason: null,
    last_verified: "2026-12-05",
  };
}
