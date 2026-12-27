-- WIP #255 P8.3: what website review needs on top of 0056. NOT YET APPLIED: apply with 0056, before the
-- functions and website that use it. Gated step: Holly review + Robert data-risk sign-off. Additive and idempotent.
--   files_damaged       a new reject reason (its own email).
--   purge_requested_at  set by script-admin when pages already on the NAS must be deleted before the member is told.
--   purged_at           set by the NAS route (P8.5) once that deletion is confirmed.
--   held_email          an email that says the pages are deleted, waiting until they are. No client grant.
--   nas_refusal         why the NAS turned a report back (set by P8.5). Read through script-admin, no grant here.
-- 0058 (P8.5) adds the two purge columns and nas_refusal "if not exists", so either order works; declared here
-- as well because the review function reads them.
-- If 0056 is ever run again, run this again after it: 0056 revokes and re-grants the table.
alter table public.script_reports add column if not exists purge_requested_at timestamptz;
alter table public.script_reports add column if not exists purged_at timestamptz;
alter table public.script_reports add column if not exists held_email text
  check (held_email is null or char_length(held_email) <= 4000);
alter table public.script_reports add column if not exists nas_refusal text
  check (nas_refusal is null or nas_refusal in ('hash', 'type', 'size', 'image', 'schema', 'dimensions', 'files'));

alter table public.script_reports drop constraint if exists script_reports_reject_reasons_check;
alter table public.script_reports add constraint script_reports_reject_reasons_check check (reject_reasons <@ array[
  'dark', 'off_glass', 'blur', 'skew', 'personal_details', 'handwritten',
  'two_speakers', 'screenplay', 'alphabet', 'not_a_script', 'other', 'files_damaged']);

grant select (purge_requested_at, purged_at) on public.script_reports to authenticated;
