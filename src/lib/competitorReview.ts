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
  return hostname.includes(":") || hostname.startsWith("::ffff:");
}

export type FxRateResult =
  | { ok: true; rate: number; date: string }
  | { ok: false; reason: string };

export async function fetchUsdToGbpRate(
  fetchImpl: typeof fetch = fetch,
): Promise<FxRateResult> {
  try {
    const response = await fetchImpl("https://api.frankfurter.app/latest?from=USD&to=GBP", {
      redirect: "error",
    });
    if (!response.ok) return { ok: false, reason: `http_${response.status}` };
    const data: unknown = await response.json();
    if (!isRecord(data) || !isRecord(data.rates)) return { ok: false, reason: "invalid_response" };
    const rate = data.rates.GBP;
    if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0.3 || rate >= 2.0) {
      return { ok: false, reason: "rate_out_of_bounds" };
    }
    if (typeof data.date !== "string" || data.date.length === 0) {
      return { ok: false, reason: "invalid_response" };
    }
    return { ok: true, rate, date: data.date };
  } catch {
    return { ok: false, reason: "fetch_failed" };
  }
}

export interface RivalUpdateResult<T> {
  tripped: boolean;
  reason: string | null;
  rival: T;
}

/** Keeps the previous row on any suspicious text or implausible price movement. */
export function evaluateRivalUpdate<T extends CompetitorRival>(
  prev: T,
  candidate: T,
): RivalUpdateResult<T> {
  const textValues = collectStrings(candidate);
  const injectionPattern = /<\/?[a-z][^>]*>|<script\b|javascript:|ignore\s+previous|system\s*:|<\//i;
  if (textValues.some((value) => injectionPattern.test(value))) {
    return { tripped: true, reason: "unsafe_text", rival: prev };
  }

  const previousAmount = prev.six_month_native_amount;
  const nextAmount = candidate.six_month_native_amount;
  if (typeof nextAmount !== "number" || !Number.isFinite(nextAmount)) {
    if (typeof previousAmount === "number" && previousAmount > 0) {
      return { tripped: true, reason: "invalid_amount", rival: prev };
    }
    return { tripped: false, reason: null, rival: candidate };
  }

  if (typeof previousAmount === "number" && previousAmount > 0) {
    if (nextAmount <= 0) return { tripped: true, reason: "non_positive_amount", rival: prev };
    if (nextAmount < previousAmount * 0.4) {
      return { tripped: true, reason: "price_drop_over_60_percent", rival: prev };
    }
    if (nextAmount > previousAmount * 4) {
      return { tripped: true, reason: "price_spike_over_300_percent", rival: prev };
    }
  }

  return { tripped: false, reason: null, rival: candidate };
}

export function computeSixMonthGbp(rival: CompetitorRival, fxUsdToGbp: number): number | null {
  const amount = rival.six_month_native_amount;
  if (typeof amount !== "number" || !Number.isFinite(amount)) return null;
  if (rival.currency === "GBP") return amount;
  if (rival.currency === "USD") return round2(amount * fxUsdToGbp);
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

export function buildCompetitorDiffEmail({
  reviewDate,
  pageUrl,
  changes,
  warnings,
  circuitBreakerTripped,
}: CompetitorDiffEmailInput): { subject: string; textContent: string } {
  const changeLines = changes.length
    ? changes.map(({ name, before, after }) => `- ${name}: ${before} -> ${after}`)
    : ["- No competitor changes."];
  const warningLines = warnings.length ? warnings.map((warning) => `- ${warning}`) : ["- None"];
  const textContent = [
    `Competitor pricing review — ${reviewDate}`,
    "",
    "Changes:",
    ...changeLines,
    "",
    "Warnings:",
    ...warningLines,
    "",
    `Circuit breaker tripped: ${circuitBreakerTripped ? "yes" : "no"}`,
    `Review page: ${pageUrl}`,
  ].join("\n");
  return { subject: `Competitor pricing review — ${reviewDate}`, textContent };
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
