// Pure refusal rules for redeem-code (no Deno APIs, so node --test can load it). WIP #321 DEF183.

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
