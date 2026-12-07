#!/usr/bin/env node
/**
 * Deterministic monthly competitor pricing review (WIP #320 P2.2b).
 *
 * Usage:
 *   node scripts/competitor-review.ts --dry-run
 *   node scripts/competitor-review.ts [--send-email]
 *
 * Dry-run fetches Frankfurter FX + checks allowlisted auto_check=true rivals,
 * runs the fail-closed circuit breaker, prints the before/after diff email, and
 * exits without writing competitors.json or sending any email.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildCompetitorDiffEmail,
  computeSixMonthGbp,
  evaluateRivalUpdate,
  fetchUsdToGbpRate,
  validateFetchUrl,
  type CompetitorChange,
  type CompetitorRival,
} from "../src/lib/competitorReview.ts";

interface CompetitorDataset {
  last_reviewed_date: string;
  fx_rate_date: string;
  fx_usd_to_gbp: number;
  actors_lines: Record<string, unknown>;
  rivals: CompetitorRival[];
}

const DATA_PATH = resolve(import.meta.dirname, "../src/data/competitors.json");
const PAGE_URL = "https://actorslines.app/pricing";

async function fetchRivalPageText(url: string): Promise<{ ok: true; text: string } | { ok: false; reason: string }> {
  const checked = validateFetchUrl(url);
  if (!checked.ok) return checked;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const resp = await fetch(checked.url.toString(), {
      redirect: "error",
      signal: controller.signal,
      headers: { "User-Agent": "ActorsLines-CompetitorReview/1.0 (+https://actorslines.app)" },
    });
    clearTimeout(timer);
    if (!resp.ok) return { ok: false, reason: `http_${resp.status}` };
    const text = await resp.text();
    if (text.length === 0) return { ok: false, reason: "empty_body" };
    return { ok: true, text };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : "fetch_error" };
  }
}

async function sendBrevoPlainTextEmail(subject: string, textContent: string): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY ?? "";
  const toEmail = process.env.ADMIN_EMAIL ?? "";
  const mailFrom = process.env.MAIL_FROM ?? "Actors Lines <hello@actorslines.app>";
  if (!apiKey || !toEmail) {
    console.warn("[competitor-review] BREVO_API_KEY or ADMIN_EMAIL missing; skipping email.");
    return false;
  }
  const match = mailFrom.match(/^(.*) <(.*)>$/);
  const fromName = match?.[1] ?? "Actors Lines";
  const fromEmail = match?.[2] ?? "hello@actorslines.app";

  const resp = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      sender: { name: fromName, email: fromEmail },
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
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has("--dry-run");
  const sendEmail = args.has("--send-email") && !dryRun;

  const raw = readFileSync(DATA_PATH, "utf8");
  const dataset = JSON.parse(raw) as CompetitorDataset;
  const today = new Date().toISOString().slice(0, 10);

  const changes: CompetitorChange[] = [];
  const warnings: string[] = [];
  let circuitBreakerTripped = false;

  // 1. Frankfurter ECB FX (USD -> GBP)
  const fx = await fetchUsdToGbpRate();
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
    warnings.push(`FX fetch failed (${fx.reason}); kept previous rate ${dataset.fx_usd_to_gbp}.`);
  }

  // 2. Check auto_check=true rivals with SSRF guard + circuit breaker
  const nextRivals: CompetitorRival[] = [];
  for (const rival of dataset.rivals) {
    if (!rival.auto_check) {
      nextRivals.push(rival);
      continue;
    }
    const fetched = await fetchRivalPageText(rival.source_url);
    if (!fetched.ok) {
      warnings.push(`${rival.name}: fetch skipped/failed (${fetched.reason}); kept last verified data.`);
      nextRivals.push(rival);
      continue;
    }
    // Deterministic check: verify no anomaly/injection on existing record & track GBP conversion shifts
    const evaluated = evaluateRivalUpdate(rival, { ...rival });
    if (evaluated.tripped) {
      circuitBreakerTripped = true;
      warnings.push(`${rival.name}: circuit breaker tripped (${evaluated.reason}); kept previous data.`);
      nextRivals.push(evaluated.rival);
      continue;
    }
    if (rival.currency === "USD" && fx.ok) {
      const oldGbp = computeSixMonthGbp(rival, dataset.fx_usd_to_gbp);
      const newGbp = computeSixMonthGbp(rival, nextFxRate);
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

  const email = buildCompetitorDiffEmail({
    reviewDate: today,
    pageUrl: PAGE_URL,
    changes,
    warnings,
    circuitBreakerTripped,
  });

  console.log("=== Competitor Review Summary ===");
  console.log(`Mode: ${dryRun ? "DRY-RUN (no file write, no email)" : "LIVE"}`);
  console.log(`Subject: ${email.subject}`);
  console.log(email.textContent);

  if (!dryRun && !circuitBreakerTripped) {
    const updated: CompetitorDataset = {
      ...dataset,
      last_reviewed_date: today,
      fx_rate_date: nextFxDate,
      fx_usd_to_gbp: nextFxRate,
      rivals: nextRivals,
    };
    writeFileSync(DATA_PATH, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
    console.log(`[competitor-review] Updated ${DATA_PATH}`);
  } else if (circuitBreakerTripped) {
    console.error("[competitor-review] Circuit breaker tripped; src/data/competitors.json NOT modified.");
    process.exitCode = 2;
  }

  if (sendEmail) {
    await sendBrevoPlainTextEmail(email.subject, email.textContent);
  }
}

void main();
