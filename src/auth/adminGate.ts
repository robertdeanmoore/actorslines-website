// Pure decision for RequireAdmin (WIP #321): every /admin page needs the authenticator code in this session.
// A trusted device skips the code at sign-in (aal1), so it still gets the step-up here. The database and the
// edge functions enforce the same rule; this gate is what shows the prompt instead of an empty page.

export type AdminGate = "stepup" | "enrol" | "admin" | "error";

export function decideAdminGate(res: {
  data: { currentLevel?: string | null; nextLevel?: string | null } | null;
  error: unknown;
}): AdminGate {
  if (res.error || !res.data) return "error";
  if (res.data.currentLevel === "aal2") return "admin";
  // nextLevel is aal2 only when a verified authenticator exists on the account.
  return res.data.nextLevel === "aal2" ? "stepup" : "enrol";
}
