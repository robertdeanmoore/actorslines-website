// Beta programme (WIP #269). Shared by the public /beta form and the admin pages.
// BETA_CAP and the consent wording must match supabase/functions/beta-apply/policy.ts.

export const BETA_CAP = 50;
/** Shared inbox for replies and deletion requests (WIP #269 D5, confirmed by Robert). */
export const SUPPORT_EMAIL = "hello@actorslines.app";

/** Shown beside the submit button; the same wording the function records as CONSENT_VERSION. */
export const BETA_CONSENT_LABEL =
  `I agree that Actors Lines may store these details to review my application and, if I'm accepted, to run the beta. I understand they are seen only by the developer and anyone the developer authorises as an admin, and I can ask for them to be deleted by writing to ${SUPPORT_EMAIL}.`;

export type BetaStatus = "pending" | "approved" | "rejected" | "withdrawn";

export const BETA_STATUS_LABELS: Record<BetaStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

export interface BetaApplication {
  id: number;
  created_at: string;
  name: string;
  reason: string;
  email: string;
  google_email: string;
  town: string;
  actor_type: "professional" | "amateur";
  in_company: boolean;
  company_name: string | null;
  status: BetaStatus;
  decided_at: string | null;
  invite_sent_at: string | null;
  group_added: boolean;
  user_id: string | null;
  existing_user: boolean;
  reapplied: boolean;
  prior_application_id: number | null;
  consent_at: string;
  consent_version: string;
  notes: string | null;
  grant_applied_at: string | null;
  licence_id: number | null;
  group_email_sent_at: string | null;
  decision_email_sent_at: string | null;
  invite_expires_at: string | null;
}

/** Gmail and Google Workspace are both legitimate Google accounts, so a non-gmail domain only warns. */
export function isGmailDomain(email: string): boolean {
  return /@(gmail|googlemail)\.com$/i.test(email.trim());
}

export function placesLeft(approved: number): number {
  return Math.max(BETA_CAP - approved, 0);
}

/**
 * F16 (Robert 2026-12-03): the public apply form is for signed-out visitors only. A signed-in user sees
 * a notice instead (sign out to apply with another email). Signed-out behaviour is unchanged.
 */
export type BetaFormGate = { mode: "form" } | { mode: "signed_in"; email: string };

export function betaFormGate(signedInEmail: string | null | undefined): BetaFormGate {
  const email = signedInEmail?.trim();
  return email ? { mode: "signed_in", email } : { mode: "form" };
}

export function betaSignedInNotice(email: string): string {
  return `You're signed in as ${email}. Beta applications are made signed out; sign out to apply with another email.`;
}

/**
 * F9: the "Added to the Google Group" tick (which emails the Play opt-in link) only works once an
 * application is approved. Before that it is shown disabled with the reason.
 */
export function groupTickState(status: BetaStatus): { disabled: boolean; reason: string | undefined } {
  return status === "approved"
    ? { disabled: false, reason: undefined }
    : { disabled: true, reason: "Available after you accept." };
}

/** The applicant-supplied fields an admin may correct (DEF602); same list as migration 0054. */
export interface BetaEditForm {
  name: string;
  reason: string;
  email: string;
  google_email: string;
  town: string;
  actor_type: "professional" | "amateur";
  in_company: boolean;
  company_name: string;
}

export const BETA_FIELD_LABELS: Record<keyof BetaEditForm, string> = {
  name: "Name",
  reason: "Why they would like to join",
  email: "Contact email",
  google_email: "Google account email",
  town: "Town",
  actor_type: "Actor type",
  in_company: "Member of a company",
  company_name: "Company",
};

/** Only the fields that differ, so an edit never overwrites something changed elsewhere meanwhile. */
export function betaChanges(row: BetaApplication, form: BetaEditForm): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of ["name", "reason", "town", "actor_type"] as const) {
    if (form[key].trim() !== row[key]) out[key] = form[key].trim();
  }
  for (const key of ["email", "google_email"] as const) {
    const v = form[key].trim().toLowerCase();
    if (v !== row[key]) out[key] = v;
  }
  const company = form.in_company ? form.company_name.trim() : null;
  if (form.in_company !== row.in_company || company !== row.company_name) {
    out.in_company = form.in_company; // the server takes the two together
    out.company_name = company;
  }
  return out;
}
