# Beta programme applications (`/beta`, `/admin/beta`)

**Purpose:** replaces the "Tell me when it's ready" mailto with an application form for the Actors Lines beta programme (Android, Google Play Closed Testing, cap 50). WIP #269 phase P1. An applicant is a pending record, never an auth user; the account is created on approval (phase P2, through the `invite` function).

**Status:** live. P1 and P2 are merged; migrations `0036`, `0038`, `0039` applied (2026-11-26/27) and `beta-apply`, `beta-decide` deployed. Deploy history: RobLife `Data/supabase-migrate.log`. The WIP #321 changes (migration `0054`, applicant edits) are not applied or deployed at the time of writing.

**Go-live note:** the CTA switch to /beta has happened: the Landing hero, the Landing Coming-soon band and the Features page CTA are "Apply to join the beta", linking to `/beta`; the old mailto is gone. `/beta` is the Android interest list: applications are reviewed and acceptance follows Google Play closed-testing readiness. `/beta` is now indexable and in `public/sitemap.xml`; the `Disallow: /beta$` rule has been removed from `public/robots.txt`.

**Key files**
- `src/pages/BetaPage.tsx`: public form and confirmation. Inline validation mirrors the server. Honeypot field `website`. Turnstile required. Never shows places left. States that the Android beta is UK only for now (Google Play tester access is limited to the UK), on the page, in the FAQ and in the applicant receipt. Linked from the Landing hero, Landing Coming-soon band and Features page CTA ("Apply to join the beta"), and indexable.
- `supabase/functions/beta-apply/index.ts`: public submit function (signed-out callers). Order: honeypot, validation, Turnstile, rate limits (checked in this order: 1 per 24 hours per IP bucket, then 2/day per email bucket, then 50/day global last, so repeats refused by IP or email cannot use up the global limit and lock out everyone; salted hashes with `IP_HASH_SALT`; if no IP or salt is available, one shared bucket of 10/day, and the function logs `IP_HASH_SALT not set` (name only) when the salt is missing; limits and the 429 text live in `policy.ts`, and the 429 text tells the person to email hello@actorslines.app if they think the block is wrong), duplicate check, insert, then two emails (applicant auto-reply, notification to `REQUEST_NOTIFY_EMAIL`). An email failure never loses the application.
- `supabase/functions/beta-apply/policy.ts`: pure validation, constants (`BETA_CAP` 50, `REAPPLY_AFTER_DAYS` 90, `REPLY_TO` `hello@actorslines.app`, `CONSENT_VERSION`) and email text. Tests: `policy.test.ts`.
- `supabase/migrations/0036_beta_applications.sql`: `beta_applications` table. RLS: admin read and admin update of `notes` and `group_added` only; no anon or client insert. One live (pending or approved) application per address (partial unique index).
- `src/pages/admin/AdminBetaListPage.tsx`, `AdminBetaDetailPage.tsx`: admin list (default Pending, status filter, text search, places used and left) and read-only detail with the Google Group checklist and internal notes. Behind `RequireAdmin`.
- `src/lib/beta.ts`: shared constants and types. `BETA_CAP` and the consent wording must match `policy.ts`.

**Rules**
- BETA-1: a second submit for an address with a pending or approved application stores nothing, sends no email and shows "we already have your application".
- BETA-2: after a rejection the same address may apply again after 90 days; the new row is flagged `reapplied` and linked to the earlier one.
- BETA-3: an address that already has an account is stored with `existing_user = true` (admin badge). The applicant is not told.
- BETA-4: wording says "beta programme", never "trial". Replies go to `hello@actorslines.app`.
- BETA-5: no raw IP is stored; the Google account email is warned about in admin when it is not a gmail.com or googlemail.com address, never blocked.

## P2: decide, licence, emails (WIP #269)

**Key files**
- `supabase/functions/beta-decide/index.ts`: admin-only (caller JWT resolved with the anon key, `profiles.role = 'admin'`). Actions `accept`, `reject`, `resend_invite`, `group_added`, `withdraw`, `reopen`. All writes use the service role; the browser has no write grant on status, decision or licence columns.
- `supabase/functions/beta-decide/decide_policy.ts`, `beta_text.ts`: pure request validation, accept-outcome mapping, expiry text; the approved email wording (acceptance with invite link, acceptance for an existing account, rejection, "added to the Group"). Tests beside them.
- `supabase/migrations/0038_beta_decide_columns.sql`: grant intent and email-sent columns. `0039_beta_decide_rpcs.sql`: `beta_accept` (advisory lock, 50-place cap, replay-safe) and `beta_apply_grant` (writes the licence once; `service_role` only).
- `supabase/functions/invite/index.ts`: after `accept` creates the account, calls `beta_apply_grant` for an approved applicant with that email. A failure is logged and never undoes the account.
- `src/pages/admin/AdminBetaDetailPage.tsx`: Accept and Reject with confirm dialogs, places left, resend invite, Group email tick, withdraw, reopen.

**Rules**
- BETA-6: Accept stores the grant (`unlimited_6mo`, 6 months); the licence is written when the invitee creates their account, so the six months start then. An applicant who already has an account gets the licence at once and no invite.
- BETA-6a: a licence only lands on an account whose email is confirmed. If an unconfirmed account (public signup) holds the applicant's email, Accept records the approval but grants nothing and sends nothing; the admin sees a warning, deletes that account in Supabase Auth, then replays Accept or presses Resend invite. A replay of Accept also retries a failed grant.
- BETA-7: Accept is refused server-side at 50 approved; a second Accept is a no-op (no second invite, no second licence).
- BETA-8: the rejection email gives no reason; the internal note is admin-only and never emailed.
- BETA-9: the Google Play opt-in email is sent once, when the admin ticks "Added to the Google Group", using the `BETA_PLAY_OPT_IN_URL` function setting (not a credential). Unset: the tick is refused.
- BETA-10: withdraw frees the place and revokes a granted licence through `admin_revoke_licence` under the admin's own JWT. No email is sent.
- BETA-11: an unaccepted invite older than 14 days is replaced with Resend invite; the old link stops working.


## Batch 4 changes (2026-12-03, Robert's test feedback)

- `/beta` is full site width on desktop; the apply form is for signed-out visitors only. A signed-in user sees "You're signed in as <email>. Beta applications are made signed out; sign out to apply with another email." with Sign out and My requests (`betaFormGate` in `src/lib/beta.ts`).
- The Google Play tick in `/admin/beta/:id` is disabled with "Available after you accept." until the application is Approved (`groupTickState`).
- All beta emails (beta-apply and beta-decide) are sent with a branded HTML part (logo, brand-colour rule, signature with the website link) plus a text signature, from `email_brand.ts`. Since WIP #321 every mail-sending function (also `invite`, `lifecycle`, `notify-list`, `dispatch`, `submit-request-app`) keeps a byte-identical copy (functions cannot import across directories); `beta-decide/email_brand.test.ts` asserts they match and that no send site bypasses the wrapper. Mail to members is branded; admin notices stay text only (Holly C1).
- The application receipt no longer says "do not reply"; the acceptance emails name Settings, Diagnostics, Report a problem or suggestion as well as actorslines.app.
- Box office (`/admin/licences`) lists the 20 newest users with their current licence by default; search filters. Redemption codes and minting moved to `/admin/codes`; code rows read "N of M uses".

## Retention (G1, WIP #269, Robert's decision, ADR-0184; migrations 0042 and 0046, applied 2026-11-27 and 2026-12-03)

- BETA-12: rejected applications are deleted 6 months after the decision (`decided_at`). Pending and withdrawn applications are deleted 12 months after the last status change (`status_changed_at`). Approved applications whose applicant never created an account (`user_id` null) are deleted 12 months after approval. Approved applications with an account are kept until the account is deleted (foreign key cascade). Attachments on bug reports are deleted 90 days after the request closes.
- BETA-13: `status_changed_at` is set by a database trigger (`beta_applications_touch_status`): it moves only when `status` changes, including a reopen back to Pending, and no client or edge path can move it otherwise. Existing rows were backfilled from `coalesce(decided_at, created_at)`.
- BETA-14: `purge_beta_data` clamps every cutoff in SQL (`least(..., now() - interval '6 months' | '12 months' | '90 days')`), so a wrong cutoff from the lifecycle function can never purge early. Only `service_role` can execute it; the migration fails if more than one signature exists or any is open to `anon` or `authenticated`. The dry run (`lifecycle?dry_run=1`) returns separate counts for each class.
- The Privacy page beta section states these periods; it must not go live before 0046 is applied and the lifecycle function redeployed.
- 0036's header comment ("or 12 months after the beta ends") is stale; 0046 supersedes it and the committed file is not edited.

## Beta release emails (WIP #281 B1, Holly 52 M-B1-4)

- BETA-15: release-update emails go to the beta Google Group address only (`actorslines-beta-testers@googlegroups.com`), never to individual tester addresses, from `hello@actorslines.app`, sent by the RobLife send step (`Scripts/send_beta_update.py`, dry run by default) with Robert's go for each send. Every email ends: "You're getting this because you're in the Actors Lines beta testers group. To stop, reply and say so, or leave the group."
- BETA-16: `/privacy` (beta application row) and `/beta` (intro) state this use: the Group also receives occasional emails about beta releases, and a tester can leave the group at any time. `LAST_UPDATED` moved to 18 December 2026; the deploy commit sets it to the actual go-live date.

## Correcting an applicant's details (WIP #321, DEF602; migration 0054)

- BETA-17: on `/admin/beta/:id`, "Edit details" corrects any field the applicant supplied, before or after Accept. The save goes through `beta-decide` action `edit` (`edit_policy.ts`, same rules as the public form) to `beta_edit_application` (service role only). The browser has no write grant on these fields.
- BETA-18: each changed field writes one `beta_application_edits` row (who, when, old, new), shown on the page. These rows are deleted with the application.
- BETA-19: changing the contact email before an account exists closes the open invitation and clears its sent marks; the admin then presses Resend invite (or Add licence now if the new address already has an account). It never changes the email a member signs in with.
- BETA-20: changing the Google account email clears the Google Group tick and its sent mark, so the Play link email can be sent again for the new address.
- All beta admin reads and actions need an aal2 session: see `admin-access.md`.
