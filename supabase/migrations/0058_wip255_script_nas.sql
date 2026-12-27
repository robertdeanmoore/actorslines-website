-- WIP #255 P8.5: what the NAS hand-off needs. NOT YET APPLIED: apply with 0056, before the functions that
-- use it are deployed. Gated step: Holly review + Robert data-risk sign-off. Additive and idempotent.
--   sha256      written at confirm; the NAS compares it, so a file swapped afterwards is refused.
--   purge_requested_at / purged_at   "delete your copy now" (personal details) and the NAS's answer.
--   nas_refusal why the NAS turned a hand-off back (a fixed code, never text). Cleared on receipt.
alter table public.script_report_files add column if not exists sha256 text
  check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$');
alter table public.script_reports add column if not exists nas_refusal text
  check (nas_refusal is null or nas_refusal in ('hash', 'type', 'size', 'image', 'schema', 'dimensions', 'files'));

alter table public.script_reports add column if not exists purge_requested_at timestamptz;
alter table public.script_reports add column if not exists purged_at timestamptz;
alter table public.script_reports drop constraint if exists script_reports_purged_was_asked;
alter table public.script_reports add constraint script_reports_purged_was_asked
  check (purged_at is null or purge_requested_at is not null);
-- 0056 grants clients named columns only: these two are times, safe for the admin screen. nas_refusal gets no
-- client grant: the admin screen reads it through the script-admin "held" action (0057 declares it too).
revoke select (nas_refusal) on public.script_reports from authenticated;
grant select (purge_requested_at, purged_at) on public.script_reports to authenticated;
