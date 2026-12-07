#!/usr/bin/env node
/**
 * Deterministic monthly competitor pricing review (WIP #320 P2.2b).
 *
 * Usage:
 *   node scripts/competitor-review.ts --dry-run
 *   node scripts/competitor-review.ts [--send-email]
 *
 * Dry-run fetches Frankfurter FX + checks allowlisted auto_check=true rivals,
 * parses prices deterministically, runs the fail-closed circuit breaker, prints the
 * before/after diff email, and exits without writing competitors.json or sending email.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildCompetitorDiffEmail,
  computeSixMonthGbp,
  evaluateRivalUpdate,
  fetchRivalPageText,
  fetchUsdToGbpRate,
  parseMailFrom,
  parseRivalPricingFromHtml,
  resolveNotifyEmail,
  type CompetitorChange,
  type CompetitorRival,
} from "../src/lib/competitorReview.ts";

export interface CompetitorDataset {
  last_reviewed_date: string;
  fx_rate_date: string;
  fx_usd_to_gbp: number;
  actors_lines: Record<string, unknown>;
  rivals: CompetitorRival[];
}

const DATA_PATH = resolve(import.meta.dirname, "../src/data/competitors.json");
const PAGE_URL = "https://actorslines.app/pricing";

export async function sendBrevoPlainTextEmail(
  subject: string,
  textContent: string,
  options: {
    fetchImpl?: typeof fetch;
    env?: Record<string, string | undefined>;
    timeoutMs?: number;
  } = {},
): Promise<boolean> {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const apiKey = (env.BREVO_API_KEY ?? "").trim();
  const toEmail = resolveNotifyEmail(env);
  if (!apiKey || !toEmail) {
    console.error("[competitor-review] BREVO_API_KEY or REQUEST_NOTIFY_EMAIL/ADMIN_EMAIL missing.");
    return false;
  }
  const sender = parseMailFrom(env.MAIL_FROM);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
  try {
    const resp = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      signal: controller.signal,
      headers: { "api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        sender,
        to: [{ email: toEmail }],
        subject,
        textContent,
      }),
    });
    if (!resp.ok) {
      console.error(`[competitor-review] Brevo send failed status=${resp.status}`);
      return false;
    }
    return true;
  } catch (err) {
    console.error(
      `[competitor-review] Brevo send error: ${err instanceof Error ? err.message : "unknown"}`,
    );
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function formatAmountSummary(currency: CompetitorRival["currency"], amount: number | null): string {
  if (amount === null) return "n/a";
  if (currency === "USD") return `$${amount.toFixed(2)} USD`;
  if (currency === "GBP") return `£${amount.toFixed(2)}`;
  return `${amount}`;
}

export async function runCompetitorReview(options: {
  dryRun: boolean;
  sendEmail: boolean;
  dataPath?: string;
  fetchImpl?: typeof fetch;
  env?: Record<string, string | undefined>;
  now?: Date;
}): Promise<{ exitCode: number; circuitBreakerTripped: boolean; wroteFile: boolean }> {
  const dataPath = options.dataPath ?? DATA_PATH;
  const fetchImpl = options.fetchImpl ?? fetch;
  const env = options.env ?? process.env;
  const now = options.now ?? new Date();
  const today = now.toISOString().slice(0, 10);

  const raw = readFileSync(dataPath, "utf8");
  const dataset = JSON.parse(raw) as CompetitorDataset;

  const changes: CompetitorChange[] = [];
  const warnings: string[] = [];
  let circuitBreakerTripped = false;

  // 1. Frankfurter ECB FX (USD -> GBP)
  const fx = await fetchUsdToGbpRate(fetchImpl, {
    previousRate: dataset.fx_usd_to_gbp,
    now,
  });
  let nextFxRate = dataset.fx_usd_to_gbp;
  let nextFxDate = dataset.fx_rate_date;
  if (fx.ok) {
    if (Math.abs(fx.rate - dataset.fx_usd_to_gbp) >= 0.005) {
      changes.push({
        name: "USD->GBP FX rate (Frankfurter ECB)",
        before: `${dataset.fx_usd_to_gbp} (${dataset.fx_rate_date})`,
        after: `${fx.rate} (${fx.date})`,
      });
    }
    nextFxRate = fx.rate;
    nextFxDate = fx.date;
  } else {
    circuitBreakerTripped = true;
    warnings.push(`FX fetch failed (${fx.reason}); kept previous rate ${dataset.fx_usd_to_gbp}.`);
  }

  // 2. Check auto_check=true rivals with SSRF guard, deterministic parse, and circuit breaker
  const nextRivals: CompetitorRival[] = [];
  for (const rival of dataset.rivals) {
    if (!rival.auto_check) {
      nextRivals.push(rival);
      continue;
    }
    const fetched = await fetchRivalPageText(rival.source_url, fetchImpl);
    if (!fetched.ok) {
      circuitBreakerTripped = true;
      warnings.push(`${rival.name}: fetch failed (${fetched.reason}); kept last verified data.`);
      nextRivals.push(rival);
      continue;
    }
    const parsed = parseRivalPricingFromHtml(rival, fetched.text);
    if (!parsed.ok) {
      circuitBreakerTripped = true;
      warnings.push(`${rival.name}: parse failed (${parsed.reason}); kept last verified data.`);
      nextRivals.push(rival);
      continue;
    }
    const priceChanged = parsed.sixMonthNativeAmount !== rival.six_month_native_amount;
    const candidate: CompetitorRival = {
      ...rival,
      currency: parsed.currency,
      six_month_native_amount: parsed.sixMonthNativeAmount,
      price_shown: priceChanged ? parsed.priceShown : rival.price_shown,
      six_month_cost_display: priceChanged
        ? parsed.sixMonthCostDisplay
        : rival.six_month_cost_display,
      last_verified: today,
    };

    const evaluated = evaluateRivalUpdate(rival, candidate);
    if (evaluated.tripped) {
      circuitBreakerTripped = true;
      warnings.push(
        `${rival.name}: circuit breaker tripped (${evaluated.reason}); kept previous data.`,
      );
      nextRivals.push(evaluated.rival);
      continue;
    }

    if (priceChanged) {
      changes.push({
        name: `${rival.name} (6-mo native)`,
        before: formatAmountSummary(rival.currency, rival.six_month_native_amount),
        after: formatAmountSummary(
          evaluated.rival.currency,
          evaluated.rival.six_month_native_amount,
        ),
      });
    }
    if (evaluated.rival.currency === "USD" && fx.ok) {
      const oldGbp = computeSixMonthGbp(rival, dataset.fx_usd_to_gbp);
      const newGbp = computeSixMonthGbp(evaluated.rival, nextFxRate);
      if (oldGbp !== null && newGbp !== null && oldGbp !== newGbp) {
        changes.push({
          name: `${rival.name} (6-mo GBP est.)`,
          before: `~£${oldGbp.toFixed(2)}`,
          after: `~£${newGbp.toFixed(2)}`,
        });
      }
    }
    nextRivals.push(evaluated.rival);
  }

  let email: { subject: string; textContent: string };
  try {
    email = buildCompetitorDiffEmail({
      reviewDate: today,
      pageUrl: PAGE_URL,
      changes,
      warnings,
      circuitBreakerTripped,
    });
  } catch (err) {
    console.error(
      `[competitor-review] Diff email build blocked: ${err instanceof Error ? err.message : "unknown"}`,
    );
    return { exitCode: 2, circuitBreakerTripped: true, wroteFile: false };
  }

  console.log("=== Competitor Review Summary ===");
  console.log(`Mode: ${options.dryRun ? "DRY-RUN (no file write, no email)" : "LIVE"}`);
  console.log(`Subject: ${email.subject}`);
  console.log(email.textContent);

  let exitCode = 0;
  let wroteFile = false;

  if (!options.dryRun && !circuitBreakerTripped) {
    const updated: CompetitorDataset = {
      ...dataset,
      last_reviewed_date: today,
      fx_rate_date: nextFxDate,
      fx_usd_to_gbp: nextFxRate,
      rivals: nextRivals,
    };
    writeFileSync(dataPath, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
    wroteFile = true;
    console.log(`[competitor-review] Updated ${dataPath}`);
  } else if (circuitBreakerTripped) {
    console.error(
      "[competitor-review] Circuit breaker tripped; src/data/competitors.json NOT modified.",
    );
    exitCode = 2;
  }

  if (options.sendEmail) {
    const sent = await sendBrevoPlainTextEmail(email.subject, email.textContent, {
      fetchImpl,
      env,
    });
    if (!sent) {
      exitCode = exitCode || 1;
    }
  }

  return { exitCode, circuitBreakerTripped, wroteFile };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has("--dry-run");
  const sendEmail = args.has("--send-email") && !dryRun;
  const result = await runCompetitorReview({ dryRun, sendEmail });
  if (result.exitCode !== 0) {
    process.exitCode = result.exitCode;
  }
}

const isEntrypoint =
  Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  void main();
}
