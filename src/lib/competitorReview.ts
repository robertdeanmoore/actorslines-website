export type RivalCurrency = "GBP" | "USD" | "UNKNOWN";

export interface CompetitorRival {
  id: string;
  name: string;
  pricing_model: string;
  price_shown: string;
  currency: RivalCurrency;
  six_month_native_amount: number | null;
  six_month_cost_display: string;
  feature_count: number;
  platform: string;
  notes: string;
  source_url: string;
  source_type: "app_store_gb" | "app_store_us" | "vendor_pricing" | "blog";
  auto_check: boolean;
  auto_check_reason: string | null;
  last_verified: string | null;
}

export type FetchUrlValidation = { ok: true; url: URL } | { ok: false; reason: "ssrf_blocked" };

const FETCH_ALLOWLIST = new Set([
  "apps.apple.com",
  "www.getlinus.app",
  "qbuddy.ai",
  "www.offbook.com",
  "sayblablabla.com",
  "www.callforline.com",
]);

const FRANKFURTER_USD_GBP_URL = "https://api.frankfurter.dev/v1/latest?base=USD&symbols=GBP";
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const DEFAULT_FETCH_TIMEOUT_MS = 15000;
const ALLOWED_PAGE_CONTENT_TYPES = new Set(["text/html", "application/json", "text/plain"]);
const SECRET_PATTERN = /xkeysib-|ghp_|github_pat_|sbp_|eyJ/;
const INJECTION_PATTERN = /<\/?[a-z][^>]*>|<script\b|javascript:|ignore\s+previous|system\s*:|<\//i;
const CHALLENGE_PATTERN =
  /cf-challenge|challenge-platform|__cf_chl_managed|__cf_chl_tk|cf-browser-verification|g-recaptcha|h-captcha|px-captcha|datadome|verify you are human|just a moment\.\.\.|attention required!\s*\|\s*cloudflare|enable javascript and cookies to continue/i;
const CHALLENGE_TITLE_PATTERN =
  /<title[^>]*>\s*(?:just a moment|attention required|access denied|verify you are human|captcha|robot check)/i;

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Formats "YYYY-MM-DD" (or ISO timestamp) as "DD MMM YYYY" in UTC, e.g. "05 Dec 2026". */
export function formatReviewDate(isoDate: string): string {
  const datePart = isoDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return isoDate;
  const d = new Date(`${datePart}T00:00:00Z`);
  if (!Number.isFinite(d.getTime())) return isoDate;
  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = SHORT_MONTHS[d.getUTCMonth()] ?? "";
  const year = d.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

/** Strips ASCII control characters (`\x00-\x1F`, `\x7F`) from scraped or untrusted strings. */
export function stripControlChars(value: string): string {
  return value.replace(/[\x00-\x1F\x7F]/g, " ").replace(/\s+/g, " ").trim();
}

/** Allows only known public vendor hosts; all IP literals are denied. */
export function validateFetchUrl(input: string): FetchUrlValidation {
  try {
    const url = new URL(input);
    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (
      url.protocol !== "https:" ||
      url.port !== "" ||
      url.username !== "" ||
      url.password !== "" ||
      !FETCH_ALLOWLIST.has(hostname) ||
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") ||
      isIpAddress(hostname)
    ) {
      return { ok: false, reason: "ssrf_blocked" };
    }
    return { ok: true, url };
  } catch {
    return { ok: false, reason: "ssrf_blocked" };
  }
}

function isIpAddress(hostname: string): boolean {
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return true;
  return hostname.includes(":") || hostname.includes("::ffff:");
}

export type FetchRivalResult = { ok: true; text: string } | { ok: false; reason: string };

export async function fetchRivalPageText(
  url: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<FetchRivalResult> {
  const checked = validateFetchUrl(url);
  if (!checked.ok) return checked;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetchImpl(checked.url.toString(), {
      redirect: "error",
      signal: controller.signal,
      headers: { "User-Agent": "ActorsLines-CompetitorReview/1.0 (+https://actorslines.app)" },
    });
    if (!resp.ok) return { ok: false, reason: `http_${resp.status}` };

    const ct = (resp.headers.get("content-type") ?? "").toLowerCase().split(";")[0].trim();
    if (!ALLOWED_PAGE_CONTENT_TYPES.has(ct)) {
      await resp.body?.cancel().catch(() => {});
      return { ok: false, reason: "invalid_content_type" };
    }

    const contentLengthHeader = resp.headers.get("content-length");
    if (contentLengthHeader !== null) {
      const declaredBytes = Number(contentLengthHeader);
      if (Number.isFinite(declaredBytes) && declaredBytes > MAX_RESPONSE_BYTES) {
        await resp.body?.cancel().catch(() => {});
        return { ok: false, reason: "body_too_large" };
      }
    }

    let text: string;
    if (resp.body) {
      const reader = resp.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > MAX_RESPONSE_BYTES) {
          await reader.cancel().catch(() => {});
          return { ok: false, reason: "body_too_large" };
        }
        chunks.push(value);
      }
      const combined = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      text = new TextDecoder("utf-8", { fatal: false }).decode(combined);
    } else {
      text = await resp.text();
      if (new TextEncoder().encode(text).byteLength > MAX_RESPONSE_BYTES) {
        return { ok: false, reason: "body_too_large" };
      }
    }

    if (text.length === 0) return { ok: false, reason: "empty_body" };
    return { ok: true, text };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : "fetch_error" };
  } finally {
    clearTimeout(timer);
  }
}

export type FxRateResult =
  | { ok: true; rate: number; date: string }
  | { ok: false; reason: string };

export interface FetchFxRateOptions {
  previousRate?: number;
  now?: Date;
  timeoutMs?: number;
}

export async function fetchUsdToGbpRate(
  fetchImpl: typeof fetch = fetch,
  options: FetchFxRateOptions = {},
): Promise<FxRateResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS);
  try {
    const response = await fetchImpl(FRANKFURTER_USD_GBP_URL, {
      redirect: "error",
      signal: controller.signal,
    });
    if (!response.ok) return { ok: false, reason: `http_${response.status}` };
    const ct = (response.headers.get("content-type") ?? "").toLowerCase().split(";")[0].trim();
    if (ct !== "application/json") return { ok: false, reason: "invalid_content_type" };

    const data: unknown = await response.json();
    if (!isRecord(data) || !isRecord(data.rates)) return { ok: false, reason: "invalid_response" };
    const rate = data.rates.GBP;
    if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0.3 || rate >= 2.0) {
      return { ok: false, reason: "rate_out_of_bounds" };
    }
    if (
      options.previousRate !== undefined &&
      options.previousRate > 0 &&
      (rate < options.previousRate * 0.9 || rate > options.previousRate * 1.1)
    ) {
      return { ok: false, reason: "fx_delta_over_10_percent" };
    }
    if (typeof data.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) {
      return { ok: false, reason: "invalid_response" };
    }
    const rateDayMs = Date.parse(`${data.date}T00:00:00Z`);
    if (!Number.isFinite(rateDayMs)) return { ok: false, reason: "invalid_response" };
    const now = options.now ?? new Date();
    const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const ageDays = (todayUtcMs - rateDayMs) / 86_400_000;
    if (ageDays > 7 || ageDays < -2) {
      return { ok: false, reason: "stale_fx_date" };
    }
    return { ok: true, rate, date: data.date };
  } catch {
    return { ok: false, reason: "fetch_failed" };
  } finally {
    clearTimeout(timer);
  }
}

export type ParsedRivalPrice =
  | {
      ok: true;
      currency: RivalCurrency;
      sixMonthNativeAmount: number;
      priceShown: string;
      sixMonthCostDisplay: string;
    }
  | { ok: false; reason: string };

function normalizeCurrency(code: string | undefined, symbol?: string): RivalCurrency {
  const c = (code ?? "").toUpperCase().trim();
  if (c === "GBP" || symbol === "£") return "GBP";
  if (c === "USD" || symbol === "$") return "USD";
  return "UNKNOWN";
}

function currencySymbol(currency: RivalCurrency): string {
  return currency === "GBP" ? "£" : "$";
}

function formatNativePrice(currency: RivalCurrency, amount: number): string {
  if (amount === 0 && currency === "GBP") return "£0";
  const sym = currencySymbol(currency);
  return currency === "USD" ? `${sym}${amount.toFixed(2)} USD` : `${sym}${amount.toFixed(2)}`;
}

function sixMonthEquivalent(label: string, amount: number, billingDuration?: string): number {
  const dur = (billingDuration ?? "").toUpperCase();
  if (dur === "P1W") return round2(amount * 26);
  if (dur === "P1M") return round2(amount * 6);
  if (dur === "P3M") return round2(amount * 2);
  if (dur === "P6M" || dur === "P1Y") return round2(amount);

  const l = label.toLowerCase();
  if (/\b(?:week|weekly|\/wk|per\s+week|a\s+week)\b/.test(l)) return round2(amount * 26);
  if (/\b(?:3\s*months?|quarter|trimonthly|90\s*[-]?\s*days?|production\s+pass)\b/.test(l)) return round2(amount * 2);
  if (/\b(?:6\s*months?|half[\s-]?year)\b/.test(l)) return round2(amount);
  if (/\b(?:month|monthly|\/mo|per\s+month|a\s+month)\b/.test(l)) return round2(amount * 6);
  if (/\b(?:year|yearly|annual|annually|\/yr|per\s+year|a\s+year)\b/.test(l)) return round2(amount);
  return round2(amount);
}

function extractJsonLdBlocks(html: string): unknown[] {
  const results: unknown[] = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(re)) {
    try {
      results.push(JSON.parse(match[1]));
    } catch {
      // Ignore malformed JSON-LD blocks; other blocks or structured data may still parse.
    }
  }
  return results;
}

function findInAppPurchasePairs(
  node: unknown,
): Array<{ leadingText: string; trailingText: string }> | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findInAppPurchasePairs(item);
      if (found) return found;
    }
    return null;
  }
  const rec = node as Record<string, unknown>;
  if (rec.title === "In-App Purchases" && Array.isArray(rec.items)) {
    const pairs: Array<{ leadingText: string; trailingText: string }> = [];
    for (const item of rec.items) {
      if (
        isRecord(item) &&
        typeof item.leadingText === "string" &&
        typeof item.trailingText === "string"
      ) {
        pairs.push({ leadingText: item.leadingText, trailingText: item.trailingText });
      }
    }
    return pairs;
  }
  for (const val of Object.values(rec)) {
    const found = findInAppPurchasePairs(val);
    if (found) return found;
  }
  return null;
}

function collectJsonLdOffers(node: unknown, out: Array<Record<string, unknown>>): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectJsonLdOffers(item, out);
    return;
  }
  const rec = node as Record<string, unknown>;
  if (rec["@type"] === "Offer") {
    out.push(rec);
  }
  if (rec.offers) collectJsonLdOffers(rec.offers, out);
  if (Array.isArray(rec["@graph"])) collectJsonLdOffers(rec["@graph"], out);
}

/** Deterministically parses price/currency from fetched HTML; fails closed on challenges or missing prices. */
export function parseRivalPricingFromHtml(
  rival: Pick<CompetitorRival, "id" | "source_type" | "currency">,
  html: string,
): ParsedRivalPrice {
  if (!html || html.trim().length === 0) {
    return { ok: false, reason: "empty_body" };
  }
  if (CHALLENGE_TITLE_PATTERN.test(html) || CHALLENGE_PATTERN.test(html)) {
    return { ok: false, reason: "challenge_blocked" };
  }

  const ldBlocks = extractJsonLdBlocks(html);

  if (rival.source_type === "app_store_gb" || rival.source_type === "app_store_us") {
    let appOffer: Record<string, unknown> | null = null;
    for (const block of ldBlocks) {
      if (isRecord(block) && block["@type"] === "SoftwareApplication" && isRecord(block.offers)) {
        appOffer = block.offers;
        break;
      }
    }
    if (!appOffer) return { ok: false, reason: "missing_app_store_offer" };

    const rawPrice = Number(appOffer.price);
    const baseCurrency = normalizeCurrency(
      typeof appOffer.priceCurrency === "string" ? appOffer.priceCurrency : undefined,
    );
    if (!Number.isFinite(rawPrice) || rawPrice < 0 || baseCurrency === "UNKNOWN") {
      return { ok: false, reason: "missing_price" };
    }

    let iapPairs: Array<{ leadingText: string; trailingText: string }> = [];
    const serMatch = html.match(
      /<script[^>]*id=["']serialized-server-data["'][^>]*>([\s\S]*?)<\/script>/i,
    );
    if (serMatch) {
      try {
        const serJson: unknown = JSON.parse(serMatch[1]);
        iapPairs = findInAppPurchasePairs(serJson) ?? [];
      } catch {
        iapPairs = [];
      }
    }

    const candidates: Array<{ amount: number; sixMonth: number; label: string; currency: RivalCurrency }> = [];
    for (const pair of iapPairs) {
      const m = pair.trailingText.match(/([£$])\s*(\d+(?:\.\d{2})?)/);
      if (!m) continue;
      const cur = normalizeCurrency(undefined, m[1]);
      const amt = Number.parseFloat(m[2]);
      if (cur === "UNKNOWN" || !Number.isFinite(amt) || amt <= 0) continue;
      candidates.push({
        amount: amt,
        sixMonth: sixMonthEquivalent(pair.leadingText, amt),
        label: pair.leadingText,
        currency: cur,
      });
    }

    const nonAdCandidates = candidates.filter(
      (c) => !/\bremove\s+ads\b|\btip\b|\bdonat/i.test(c.label),
    );
    const activeCandidates = nonAdCandidates.length > 0 ? nonAdCandidates : candidates;

    if (activeCandidates.length > 0) {
      const currencies = new Set(activeCandidates.map((c) => c.currency));
      if (currencies.size > 1) return { ok: false, reason: "ambiguous_currency" };
      const best = activeCandidates.reduce((a, b) => (a.sixMonth <= b.sixMonth ? a : b));
      return {
        ok: true,
        currency: best.currency,
        sixMonthNativeAmount: best.sixMonth,
        priceShown: activeCandidates.map((c) => `${c.label} ${formatNativePrice(c.currency, c.amount)}`).join("; "),
        sixMonthCostDisplay: formatNativePrice(best.currency, best.sixMonth),
      };
    }

    if (rawPrice > 0) {
      const amount = round2(rawPrice);
      return {
        ok: true,
        currency: baseCurrency,
        sixMonthNativeAmount: amount,
        priceShown: formatNativePrice(baseCurrency, amount),
        sixMonthCostDisplay: formatNativePrice(baseCurrency, amount),
      };
    }

    if (/In-App Purchases/i.test(html) && iapPairs.length === 0 && !/hasInAppPurchases":false/.test(html)) {
      // Base price is 0; if serialized data indicated IAPs without parseable pairs, fail closed.
      if (/"title":"In-App Purchases","summary":"Yes"/i.test(html)) {
        return { ok: false, reason: "missing_iap_prices" };
      }
    }

    return {
      ok: true,
      currency: baseCurrency,
      sixMonthNativeAmount: 0,
      priceShown: "Free",
      sixMonthCostDisplay: formatNativePrice(baseCurrency, 0),
    };
  }

  // Vendor pricing pages: prefer structured schema.org Offers in JSON-LD.
  const ldOffers: Array<Record<string, unknown>> = [];
  for (const block of ldBlocks) collectJsonLdOffers(block, ldOffers);
  const structuredCandidates: Array<{
    sixMonth: number;
    amount: number;
    currency: RivalCurrency;
    label: string;
  }> = [];
  for (const offer of ldOffers) {
    const priceNum = Number(offer.price);
    const cur = normalizeCurrency(
      typeof offer.priceCurrency === "string" ? offer.priceCurrency : undefined,
    );
    if (!Number.isFinite(priceNum) || priceNum <= 0 || cur === "UNKNOWN") continue;
    const spec = isRecord(offer.priceSpecification) ? offer.priceSpecification : null;
    const billingDuration =
      typeof spec?.billingDuration === "string"
        ? spec.billingDuration
        : isRecord(offer.eligibleDuration) && offer.eligibleDuration.unitCode === "DAY" && offer.eligibleDuration.value === 90
          ? "P3M"
          : undefined;
    const label = typeof offer.name === "string" ? offer.name : "";
    structuredCandidates.push({
      sixMonth: sixMonthEquivalent(label, priceNum, billingDuration),
      amount: priceNum,
      currency: cur,
      label: label || formatNativePrice(cur, priceNum),
    });
  }

  if (structuredCandidates.length > 0) {
    const currencies = new Set(structuredCandidates.map((c) => c.currency));
    if (currencies.size > 1) return { ok: false, reason: "ambiguous_currency" };
    const best = structuredCandidates.reduce((a, b) => (a.sixMonth <= b.sixMonth ? a : b));
    return {
      ok: true,
      currency: best.currency,
      sixMonthNativeAmount: best.sixMonth,
      priceShown: structuredCandidates.map((c) => `${c.label} ${formatNativePrice(c.currency, c.amount)}`).join("; "),
      sixMonthCostDisplay: formatNativePrice(best.currency, best.sixMonth),
    };
  }

  // Fallback for vendor HTML/FAQ JSON-LD without schema.org Offer price values.
  const faqText = ldBlocks.map((b) => JSON.stringify(b)).join(" ");
  const visibleHtml = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&pound;|&#163;/gi, "£")
    .replace(/&#36;/g, "$");
  const corpus = `${faqText} ${visibleHtml}`.replace(/\s+/g, " ");

  const textMatches: Array<{ sixMonth: number; amount: number; currency: RivalCurrency; label: string }> = [];
  const priceRe =
    /([£$])\s*(\d+(?:\.\d{2})?)\s*(?:\/|\s+per\s+|\s+a\s+|\s+for\s+)\s*(week|weekly|month|mo|monthly|3\s*months?|90\s*days?|quarter|year|yr|yearly|annual|one-off|lifetime)\b/gi;
  for (const m of corpus.matchAll(priceRe)) {
    const cur = normalizeCurrency(undefined, m[1]);
    const amt = Number.parseFloat(m[2]);
    const unit = m[3];
    if (cur === "UNKNOWN" || !Number.isFinite(amt) || amt <= 0) continue;
    textMatches.push({
      sixMonth: sixMonthEquivalent(unit, amt),
      amount: amt,
      currency: cur,
      label: `${m[1]}${amt.toFixed(2)}/${unit}`,
    });
  }

  if (textMatches.length === 0) {
    return { ok: false, reason: "missing_price" };
  }
  const currencies = new Set(textMatches.map((c) => c.currency));
  if (currencies.size > 1) return { ok: false, reason: "ambiguous_currency" };
  const best = textMatches.reduce((a, b) => (a.sixMonth <= b.sixMonth ? a : b));
  return {
    ok: true,
    currency: best.currency,
    sixMonthNativeAmount: best.sixMonth,
    priceShown: textMatches.map((c) => c.label).join("; "),
    sixMonthCostDisplay: formatNativePrice(best.currency, best.sixMonth),
  };
}

export interface RivalUpdateResult<T> {
  tripped: boolean;
  reason: string | null;
  rival: T;
}

function sanitizeRivalStrings<T extends CompetitorRival>(rival: T): T {
  return {
    ...rival,
    id: stripControlChars(rival.id),
    name: stripControlChars(rival.name),
    pricing_model: stripControlChars(rival.pricing_model),
    price_shown: stripControlChars(rival.price_shown),
    six_month_cost_display: stripControlChars(rival.six_month_cost_display),
    platform: stripControlChars(rival.platform),
    notes: stripControlChars(rival.notes),
    source_url: stripControlChars(rival.source_url),
    auto_check_reason:
      rival.auto_check_reason !== null ? stripControlChars(rival.auto_check_reason) : null,
    last_verified: rival.last_verified !== null ? stripControlChars(rival.last_verified) : null,
  };
}

/** Keeps the previous row on any suspicious text, secret pattern, currency change, or > ±50% MoM shift. */
export function evaluateRivalUpdate<T extends CompetitorRival>(
  prev: T,
  candidate: T,
): RivalUpdateResult<T> {
  const sanitized = sanitizeRivalStrings(candidate);
  const textValues = collectStrings(sanitized);
  if (textValues.some((value) => SECRET_PATTERN.test(value))) {
    return { tripped: true, reason: "secret_pattern_detected", rival: prev };
  }
  if (textValues.some((value) => INJECTION_PATTERN.test(value))) {
    return { tripped: true, reason: "unsafe_text", rival: prev };
  }
  if (sanitized.currency !== prev.currency) {
    return { tripped: true, reason: "currency_changed", rival: prev };
  }

  const previousAmount = prev.six_month_native_amount;
  const nextAmount = sanitized.six_month_native_amount;
  if (typeof nextAmount !== "number" || !Number.isFinite(nextAmount)) {
    if (typeof previousAmount === "number") {
      return { tripped: true, reason: "invalid_amount", rival: prev };
    }
    return { tripped: false, reason: null, rival: sanitized };
  }

  if (previousAmount === 0 && nextAmount > 0) {
    return { tripped: true, reason: "price_changed_from_free", rival: prev };
  }

  if (typeof previousAmount === "number" && previousAmount > 0) {
    if (nextAmount <= 0) return { tripped: true, reason: "non_positive_amount", rival: prev };
    if (nextAmount < previousAmount * 0.5) {
      return { tripped: true, reason: "price_drop_over_50_percent", rival: prev };
    }
    if (nextAmount > previousAmount * 1.5) {
      return { tripped: true, reason: "price_spike_over_50_percent", rival: prev };
    }
  }

  return { tripped: false, reason: null, rival: sanitized };
}

/**
 * Converts a rival's 6-month native price to GBP. Never auto-FX-converts held (`auto_check: false`)
 * or blog-sourced USD rows (Holly M-B4).
 */
export function computeSixMonthGbp(rival: CompetitorRival, fxUsdToGbp: number): number | null {
  const amount = rival.six_month_native_amount;
  if (typeof amount !== "number" || !Number.isFinite(amount)) return null;
  if (rival.currency === "GBP") return amount;
  if (rival.currency === "USD") {
    if (!rival.auto_check || rival.source_type === "blog") return null;
    return round2(amount * fxUsdToGbp);
  }
  return null;
}

export function computeFeatureCoveragePct(actorsLinesFeatures: number, rivalFeatures: number): number {
  return Math.round((actorsLinesFeatures / rivalFeatures) * 100);
}

export interface CompetitorChange {
  name: string;
  before: string;
  after: string;
}

export interface CompetitorDiffEmailInput {
  reviewDate: string;
  pageUrl: string;
  changes: CompetitorChange[];
  warnings: string[];
  circuitBreakerTripped: boolean;
}

function sanitizeEmailField(raw: string): string {
  if (SECRET_PATTERN.test(raw)) {
    throw new Error("secret_pattern_blocked");
  }
  const clean = stripControlChars(raw);
  if (SECRET_PATTERN.test(clean)) {
    throw new Error("secret_pattern_blocked");
  }
  return clean;
}

export function buildCompetitorDiffEmail({
  reviewDate,
  pageUrl,
  changes,
  warnings,
  circuitBreakerTripped,
}: CompetitorDiffEmailInput): { subject: string; textContent: string } {
  const safeDate = sanitizeEmailField(reviewDate);
  const safePageUrl = sanitizeEmailField(pageUrl);
  const changeLines = changes.length
    ? changes.map(
        ({ name, before, after }) =>
          `- ${sanitizeEmailField(name)}: ${sanitizeEmailField(before)} -> ${sanitizeEmailField(after)}`,
      )
    : ["- No competitor changes."];
  const warningLines = warnings.length
    ? warnings.map((warning) => `- ${sanitizeEmailField(warning)}`)
    : ["- None"];
  const textContent = [
    `Competitor pricing review — ${safeDate}`,
    "",
    "Changes:",
    ...changeLines,
    "",
    "Warnings:",
    ...warningLines,
    "",
    `Circuit breaker tripped: ${circuitBreakerTripped ? "yes" : "no"}`,
    `Review page: ${safePageUrl}`,
  ].join("\n");
  return { subject: `Competitor pricing review — ${safeDate}`, textContent };
}

export function parseMailFrom(raw?: string): { name: string; email: string } {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return { name: "Actors Lines", email: "hello@actorslines.app" };
  const bracketMatch = trimmed.match(/^(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/);
  if (bracketMatch) {
    const name = bracketMatch[1].trim().replace(/^["']|["']$/g, "") || "Actors Lines";
    return { name, email: bracketMatch[2].trim() };
  }
  if (/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(trimmed)) {
    return { name: "Actors Lines", email: trimmed };
  }
  return { name: "Actors Lines", email: "hello@actorslines.app" };
}

export function resolveNotifyEmail(env: Record<string, string | undefined>): string {
  return (env.REQUEST_NOTIFY_EMAIL || env.ADMIN_EMAIL || "").trim();
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function collectStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(collectStrings);
  if (isRecord(value)) return Object.values(value).flatMap(collectStrings);
  return [];
}
