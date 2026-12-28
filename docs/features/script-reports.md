# Script problem reports

A member sends chosen script pages from the Android app when import goes wrong. A third request type,
`script`. This file covers what the website does (WIP #255 P8.2 intake, P8.3 review, P8.5 NAS routes); the app screen and the
NAS container (ActorsVoice `tools/reports_nas/`) are separate. Not open to members until `script_report_settings.intake_open` is true.

## Rules

- SCR-1: App only. `submit-request-app` actions `submit` (`kind: "script"`), `confirm`, `upload-urls`,
  `withdraw`, `list` (the member's own reports). The web form and the web `submit-request` action refuse the type.
- SCR-2: Both consent ticks (`consent_use`, `consent_share`), a known `consent_version` and a time are
  required by the server and stored.
- SCR-3: 1-10 pages; one JPEG (5 MB) and one preview (200 KB) per page, one `bundle.json` (2 MB); 25 MB a
  report; 3 reports a day; one report per `client_report_id`; 500 MB of website copies in total. One member:
  at most 2 unfinished and 3 waiting reports, and 75 MB. Sizes counted are those stored, not those declared.
- SCR-4: Every field is on an allow-list; unknown fields are refused. Character names only in the cast. The
  layout profile is switches and numbers; header text and misread names only if on a chosen page.
- SCR-5: `confirm` reads nothing while a file is missing or bigger than declared, and reads a report's files
  at most 6 times an hour. Each picture is a whole JPEG with no Exif, XMP, comment or other extra data (an ICC
  colour profile is allowed), at most 30 million pixels, and the size the bundle says the text reader saw.
- SCR-6: No AI triage for any part of a script report, by any caller. Script reports are also left out of the
  duplicate check of other requests.
- SCR-7: Never dispatched, never "ready for developer", never published, never an ordinary attachment. The
  database refuses each (migration 0056). The type cannot be changed to or from `script`.
- SCR-8: The `inlet` list and audio routes never return a script report. `script-pending`, `script-status`
  and `script-confirm` refuse the inlet token and are closed until `SCRIPT_INLET_PUBLIC_KEY` is set.
- SCR-9: Emails: received (member and message thread), withdrawn, closed without a fix. No script title in a
  subject line. The admin notice carries the number and link only.
- SCR-10: Withdraw is the author's only, final: page files, page rows and description go; hand-off is
  cancelled.
- SCR-11: Website copies are deleted by the daily job at day 178 from receipt whatever the state; unfinished
  uploads lose their stored files after 1 day and are closed after 7. Files of a deleted account go at the
  next run. A deletion record (number and date) outlives the account and is purged after 12 months.
- SCR-20: A script report's request, thread and notes are readable and writable only by its author or an admin
  who has given the authenticator code, whether or not the site-wide admin rule (0055) is applied.
- SCR-12: A member cannot read an outcome before it is sent. Clients name their columns on `script_reports`
  (`select *` is refused); `released_version` is filled only when the state is `fixed`.
- SCR-13: `list` returns the caller's own reports only: number, `client_report_id`, title, date, state and
  released version.

- SCR-14: `script-pending` (GET) lists at most 3 handed-off reports not yet received by the NAS, with file
  links that last 5 minutes and each file's SHA-256 from `confirm`. No name, email or account id.
- SCR-15: `script-confirm` "received" marks the report "Being looked at" and deletes the website files.
  "refused" (a fixed code) returns the report to the admin queue with its files (`handoff_at` cleared,
  `nas_refusal` set) and applies only to the hand-off it names.
- SCR-16: `script-status` answers `live`, `withdrawn`, `expired` (closed without a fix), `deleted` or
  `unknown`. The NAS deletes its copy only on `withdrawn`, `expired` or `deleted`, or at its own dates.
- SCR-17: The script routes accept no query parameters, and repeating any call changes nothing further.
- SCR-18: The NAS container checks every file again and keeps its own deletion timer (ActorsVoice
  `tools/reports_nas/`).
- SCR-19: Purge. When `purge_requested_at` is set, `script-status` answers `purge` and `script-pending` lists
  the number under `purge` until the NAS sends `script-confirm` "purged". The website's own copy is checked
  too (the report's storage folder is listed and must be empty); until then nothing is marked purged and
  nothing is sent. Then `purged_at` is set and, if the outcome is personal details, email 2.2a goes once
  (held until then; a failed send shows as failed).

## Review (admin) and member view

- SCR-30: A script report has its own admin screen; no support or enhancement control appears on it. The queue
  has a "Script problem" filter: To look at, Waiting for NAS, On NAS, Closed.
- SCR-31: Every admin action goes through `script-admin`, which checks admin role and second factor on each
  call. Page links are made there and last 5 minutes.
- SCR-32: Reject (before hand-off only): reasons, editable message, state "scan needs redoing" or "cannot
  support", page files deleted, thread message and email. A failed deletion or email is shown and can be
  retried.
- SCR-33: Send to labeller sets `handoff_at` once; a second press changes nothing. The state stays
  "received" until the NAS confirms (which sets "looking" and `nas_received_at`).
- SCR-34: Outcomes need the pages to be on the server. "Fixed in version" is held, with nothing sent, until
  Robert presses "Version is live, send".
- SCR-35: The member sees status, description, conversation and "Withdraw this report".
- SCR-36: "Personal details showing" and "Files arrived damaged" each have their own email and locked
  wording. Damaged files can only be chosen before the NAS takes the report. Personal details chosen after
  that closes the report, sets `purge_requested_at` and sends nothing: the NAS route deletes its copy, sets
  `purged_at` and then sends the email.
- SCR-37: Held outcomes and `nas_refusal` are read by admin screens through `script-admin` action `held`.
- SCR-38: No email or thread message saying the pages are deleted goes before the deletion is confirmed. If
  website deletion fails, the email is held and the admin screen offers "Delete the pages and send"; it is
  sent once.
- SCR-39: A report the NAS turns back shows why, in "To look at", and can be sent again or rejected.
- SCR-40: The outcome email is stored with the state change and cleared once sent, so a killed request leaves
  "held" or "failed", never a lost email. Resend uses the stored wording. Mail requests give up after 10 s.
- SCR-41: Changing reasons after editing the message asks: new wording, or keep the edited text.
- SCR-42: The site-wide admin code step (`RequireAdmin`) covers the script screens, including a direct link to a
  report: a password-only admin gives the code first, so there is no second prompt. "Not found" shows only after it.
- SCR-43: "To finish" lists unsent emails and fixes not yet announced. A decision offers "Next report". The result of
  an action is scrolled to and focused. "← Queue" returns to the filter the report was opened from.

## Operate

- Migrations: `0056_wip255_script_reports.sql`, then `0057_wip255_script_review.sql`, then `0058_wip255_script_nas.sql`, all before the functions. Local test: `supabase/tests/run_local.sh`.
- Functions changed: `inlet`, `dispatch`, `submit-request-app`, `lifecycle`; new: `script-admin`.
- Open intake: `update public.script_report_settings set intake_open = true;` (close again the same way).
