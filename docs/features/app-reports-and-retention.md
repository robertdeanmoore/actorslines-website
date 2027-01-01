# In-app reports, attachments and retention (server side)

**Purpose:** a signed-in member sends a Support or Enhancement report from the Android app or website (`/requests/new`), optionally with one screenshot (`<= 5 MB`) and one audio voice note (`<= 5 min / 10 MB`). The admin sees them on the request page. Rejected beta applications and old attachments are purged on a schedule. WIP #269 phases P4 (server and admin viewer) and P5.2; WIP #324 (voice-note transcription & `/requests/new` attachments).

**Status:** live. Migrations `0040`, `0041`, `0042` applied (2026-11-27) and `submit-request-app` deployed.

**Key files**
- `supabase/migrations/0040_request_attachments.sql`: `enhancement_requests.source` (`web` | `app`), `app_version`, `device_model`, `android_sdk`, `attachments_complete`; title and goal length rules become source-aware (web rows keep 5-80 and 30-2000, app rows 3-120 and 10-4000); table `request_attachments`.
- `supabase/migrations/0041_request_attachments_access.sql`: RLS (admin read only), private bucket `request-attachments`, storage read policy for admins only.
- `supabase/migrations/0042_beta_retention_purge.sql`: deletion queue for storage paths, `purge_beta_data`, queue batch and acknowledge functions, application row deleted with the account.
- `supabase/functions/submit-request-app/`: `submit`, `confirm`, `upload-urls` actions; `policy.ts` is pure and tested in `policy.test.ts`.
- `supabase/functions/dispatch/`: new server-to-server action `triage-app` (AC4.8); `isServerCall` in `policy.ts` is tested in `policy.test.ts`. The `dispatch` function needs redeploying with `submit-request-app`.
- `supabase/functions/lifecycle/purge.ts`, `index.ts`: daily purge step. Acting and counting runs: see LIFE-1 to LIFE-4.
- `src/lib/attachments.ts`, `src/components/admin/RequestAttachments.tsx`, `src/pages/admin/AdminRequestPage.tsx`: admin viewer.

**Rules**
- APP-1: the app submits with the member's own JWT; no JWT is 401. Limits per user: 5 an hour, 20 a day (429); identical subject and description from the same user within 2 minutes returns the same request, not a second one. A `voice_note_only` report also needs the same declared files (kind, type and byte size) to count as a resend, so two different recordings under one subject are both kept; a voice-note-only report and a normal one never merge (Holly S-A1, WIP #281).
- APP-2: an expired or withdrawn licence does not stop a report (decision D3); only a signed-in, existing account does.
- APP-3: at most one image (`<= 5 MB`, jpeg/png/webp) and one audio voice note (`<= 5 min / 10 MB`, mp4/aac/ogg/mpeg/webm). Files go to signed upload URLs; `confirm` checks the real size and the first bytes against the declared type and removes any file that fails (AC4.7).
- APP-4: the report is visible to the admin at once; `attachments_complete` is false until every declared file is confirmed, and the admin page shows "Attachment upload incomplete".
- APP-5: attachments are private. Only an admin reads them, through a 5-minute signed URL. Screenshots and app details remain excluded from AI triage (decision D8). Audio voice notes are downloaded to Robert's NAS for local `faster-whisper` transcription; PII-redacted transcripts are evaluated by Anthropic Haiku (Claude) to produce a triage summary (the raw audio file is never sent to OpenRouter or Anthropic).
- RET-1: rejected beta applications are deleted 6 months after the decision. Originating audio files are deleted immediately once Robert reviews the transcript and confirms expunge (or purged with closed requests). Any remaining attachments are deleted 90 days after the request closes. The database function refuses any cutoff more recent than these.
- RET-2: every attachment row delete (purge, request delete, account deletion) queues its storage path; the daily `lifecycle` run removes the files through the Storage API, so a file can outlive its row by up to one day.
- LIFE-1: `lifecycle` sends, changes and deletes when called with no query (the daily workflow) or exactly `?run=live`, and answers `"mode": "LIVE"`. `?dry_run=1` or any other query runs the same code read-only, answers `"mode": "DRY RUN: ..."` and returns counts only, no email addresses or ids. The secret is required either way.
- LIFE-2: a dry run shows "not run" for the notify, usage and trial steps, which have no count-only form in SQL.
- LIFE-3: while the job does not run for real, complimentary licences are not extended, warnings are not sent and purges wait. Accounts keep both inactivity warnings and both 14-day gaps when it goes live again.
- LIFE-4: a licence with 7 days or less left gets the week notice, never "renews in about a month".
- RET-3: deleting an account deletes that person's beta application row. Pending and withdrawn applications are not purged by the schedule (open point for the owner).
- APP-6: after an app report is saved, `submit-request-app` asks `dispatch` to triage it (AC4.8) with a server-to-server call: action `triage-app`, only the request id in the body, bearer token the project service-role key (compared in constant time before any user lookup). It accepts only a request with `source = 'app'` (else 404), uses the same per-request guard and the same one-report triage as the web path, and needs no captcha. It runs in the background: a triage failure is logged by code only and never loses the report; the admin can re-run triage from the request page. A web request, a member JWT or no key is refused. Not sent: anything from an attachment (D8). The web `submit-request` and `triage-report` paths are unchanged.
- APP-7: a first signed upload URL cannot overwrite an existing file; only the `upload-urls` retry (still-pending files) can, so a file cannot be swapped after `confirm` has checked it.
- APP-8: `voice_note_only` (boolean, optional; WIP #281 R1). True: one audio file must be declared and the description may be 0-4000 characters (migration 0051 `goal_len` for `source = 'app'`); the row stores `voice_note_only = true` and the notify email says so. Absent, null or false: description 10-4000 as before (older app versions unchanged). Any other type is 400.

**Not implemented (for Robert's decision)**
- The spec's second retention half, approved beta applications kept until account deletion "or 12 months after the beta ends", is NOT implemented: no beta end date exists anywhere in the data. Today approved applications are removed only with the account (RET-3). Robert to decide whether to set an end date (and then add the 12-month purge) or keep the account-deletion rule only; the privacy text must say which.
