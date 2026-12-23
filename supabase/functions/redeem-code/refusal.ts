// Pure refusal rules for redeem-code (no Deno APIs, so node --test can load it). WIP #321 DEF183.

/** Attempts per signed-in user, good or bad, enforced by public.rate_limit_hit. */
export const REDEEM_LIMIT = { max: 10, window: "1 hour" } as const;

export function redeemBucket(userId: string): string {
  return `redeem-h:${userId}`;
}

export type AuditReason = "malformed" | "invalid" | "expired" | "exhausted";

/** The fixed reason stored by log_redeem_failure (migration 0053 refuses anything else). */
export function auditReason(code: string): AuditReason {
  switch (code) {
    case "code_expired": return "expired";
    case "code_exhausted": return "exhausted";
    case "malformed": return "malformed";
    default: return "invalid";
  }
}
