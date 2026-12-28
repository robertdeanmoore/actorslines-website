# Admin access: authenticator code on every admin page

**Purpose:** a password alone, or a trusted browser, must not open admin data or grant licences. WIP #321 (XREV F1, DEF640).

**Status:** built on `feature/wip321-website-release`. Migration `0055` not applied and functions not deployed at the time of writing.

**Rules**
- ADM-1: every `/admin` route needs an aal2 session (`RequireAdmin` in `src/auth/guards.tsx`, decision in `src/auth/adminGate.ts`). A trusted browser skips the code at sign-in but is asked for it here, once per sign-in session.
- ADM-2: an admin with no authenticator is sent to `/profile` to set one up; no admin data loads.
- ADM-3: the database enforces the same rule. `is_admin_aal2()` (migration `0055`) guards the admin branch of every admin-page table policy, and licence grant, revoke, code minting, user search and looking up another member's entitlements.
- ADM-4: `beta-decide`, `invite` (send) and `dispatch` (admin actions) refuse an admin below aal2 with 403 `admin_aal2_required`.
- ADM-5: `trusted-device` issues a token only to an aal2 session (403 `mfa_required`).
- ADM-6: role only, by design: an admin's own display name, comment moderation on the member board, and reading inactive products.
- ADM-7: `entitlement-token` stays aal1 (Robert's decision): the Android app is not affected.

**Deploy order (lockout risk, no recovery codes):** website, then Robert opens an `/admin` page and passes the code step, then `0053` and `0054`, then the functions, then `0055` last.

**Lost authenticator:** delete the factor in the Supabase dashboard (Authentication, Users), sign in with the password, enrol again on `/profile`. The dashboard does not depend on this gate.

## Redeeming a code (DEF183; migration 0053)

- RED-1: every refused code writes one `licence_audit` row (`redeem_failed`, reason malformed, invalid, expired or exhausted). The code and its hash are never stored or logged.
- RED-2: 10 attempts per user per hour and 30 per day, counted whether or not they succeed; then 429 `rate_limited`. If the limiter errors, the redeem is allowed and audit rows are uncapped. Rate-limited attempts are not audited.
