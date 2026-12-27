-- WIP #255 P8.5: what the NAS hand-off needs. NOT YET APPLIED: apply with 0056, before the functions that
-- use it are deployed. Gated step: Holly review + Robert data-risk sign-off. Additive and idempotent.
--   sha256      written at confirm; the NAS compares it, so a file swapped afterwards is refused.
--   nas_refusal why the NAS turned a hand-off back (a fixed code, never text). Cleared on receipt.
alter table public.script_report_files add column if not exists sha256 text
  check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$');
alter table public.script_reports add column if not exists nas_refusal text
  check (nas_refusal is null or nas_refusal in ('hash', 'type', 'size', 'image', 'schema', 'dimensions', 'files'));
