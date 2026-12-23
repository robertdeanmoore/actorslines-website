// Pure validation for the `edit` action (WIP #321 DEF602; no Deno APIs, so node --test can load it).
// Same rules as the public form (beta-apply/policy.ts); edit_policy.test.ts asserts the limits stay equal.

export const EDIT_LIMITS = {
  name: [1, 120],
  reason: [20, 1000],
  town: [1, 120],
  company_name: [1, 120],
} as const;

const MAX_EMAIL = 254;
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[A-Za-z]{2,}$/;

export type BetaEdit = Partial<{
  name: string;
  reason: string;
  email: string;
  google_email: string;
  town: string;
  actor_type: "professional" | "amateur";
  in_company: boolean;
  company_name: string | null;
}>;

export type ParsedEdit = { ok: true; changes: BetaEdit } | { ok: false; error: string };

const LABELS = { name: "Name", reason: "Reason", town: "Town", company_name: "Company name" } as const;

/**
 * Accepts any subset of the applicant-supplied fields; an unknown key is refused, never ignored.
 * in_company travels with company_name: true needs a name, false clears it.
 */
export function parseEdit(raw: unknown): ParsedEdit {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "No changes supplied" };
  const input = raw as Record<string, unknown>;
  const out: BetaEdit = {};
  for (const [key, value] of Object.entries(input)) {
    switch (key) {
      case "name": case "reason": case "town": {
        const v = typeof value === "string" ? value.trim() : "";
        const [min, max] = EDIT_LIMITS[key];
        if (v.length < min || v.length > max) return { ok: false, error: `${LABELS[key]} must be ${min} to ${max} characters` };
        out[key] = v;
        break;
      }
      case "email": case "google_email": {
        const v = typeof value === "string" ? value.trim().toLowerCase() : "";
        if (v.length < 6 || v.length > MAX_EMAIL || !EMAIL_RE.test(v)) {
          return { ok: false, error: key === "email" ? "Enter a valid email address" : "Enter a valid Google account email address" };
        }
        out[key] = v;
        break;
      }
      case "actor_type":
        if (value !== "professional" && value !== "amateur") return { ok: false, error: "Choose professional or amateur" };
        out.actor_type = value;
        break;
      case "in_company":
        if (typeof value !== "boolean") return { ok: false, error: "Say whether they are a member of a company" };
        out.in_company = value;
        break;
      case "company_name":
        break; // read with in_company below
      default:
        return { ok: false, error: "That field cannot be edited" };
    }
  }
  if (out.in_company === undefined && "company_name" in input) {
    return { ok: false, error: "Company name must be sent with the company answer" };
  }
  if (out.in_company === false) out.company_name = null;
  if (out.in_company === true) {
    const v = typeof input.company_name === "string" ? input.company_name.trim() : "";
    const [min, max] = EDIT_LIMITS.company_name;
    if (v.length < min || v.length > max) return { ok: false, error: `Company name must be ${min} to ${max} characters` };
    out.company_name = v;
  }
  if (Object.keys(out).length === 0) return { ok: false, error: "No changes supplied" };
  return { ok: true, changes: out };
}
