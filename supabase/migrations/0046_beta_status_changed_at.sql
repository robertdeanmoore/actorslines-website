-- WIP #269 P5 slice 5.2d: beta_applications.status_changed_at.
-- APPLIED 2026-12-03; the gate note that follows is history. Gated step: Holly review + Robert sign-off, then the gated migration runner
-- (Skills/applying-supabase-migration). Needs 0036 (beta_applications) and 0038 (decided_at).
--
-- Retention rules (Robert's G1 decision, ADR-0184):
--   - pending and withdrawn applications: deleted 12 months after their last status change.
--   - approved applications with no account (user_id is null): deleted 12 months after approval.
--   - rejected applications: deleted 6 months after the decision (decided_at) — unchanged.
--
-- Stale header: 0036's header says approved rows are kept "or 12 months after the beta ends".
-- That is superseded by this migration: retention is now measured from approval, not from the
-- end of the beta.
--
-- Idempotent: add column if not exists / create or replace function / drop trigger if exists /
-- create index if not exists. Safe to re-run.

-- 1. New column recording when the status last changed.
alter table public.beta_applications
  add column if not exists status_changed_at timestamptz;

-- 2. Backfill: existing rows have no recorded change time, so use the decision if there is one,
--    otherwise the application time.
update public.beta_applications
   set status_changed_at = coalesce(decided_at, created_at)
 where status_changed_at is null;

-- 3. Make it required with a sensible default going forward.
alter table public.beta_applications
  alter column status_changed_at set default now();
alter table public.beta_applications
  alter column status_changed_at set not null;

-- 4. Trigger function: status_changed_at is owned by the database, not by any writer.
--    On INSERT it is always now(), whatever the caller supplied; on UPDATE it moves only
--    when the status itself changes, and is otherwise forced back to the old value. That means
--    no path — including a client — can move the retention clock without changing the status.
create or replace function public.beta_applications_touch_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.status_changed_at := now();
  else
    if new.status is distinct from old.status then
      new.status_changed_at := now();
    else
      new.status_changed_at := old.status_changed_at;
    end if;
  end if;
  return new;
end;
$$;
-- Trigger functions need no execute grant; revoke the default public grant as defence in depth.
revoke execute on function public.beta_applications_touch_status() from public, anon, authenticated;

-- 5. Attach the trigger. Every writer (beta-apply insert, beta-decide edge code, the 0039 RPCs,
--    a reopen back to pending) is covered without each path remembering to set the column.
drop trigger if exists beta_applications_status_changed on public.beta_applications;
create trigger beta_applications_status_changed
  before insert or update on public.beta_applications
  for each row execute function public.beta_applications_touch_status();

-- 6. Index backing the retention purge scan (status + age).
create index if not exists beta_applications_status_changed_idx
  on public.beta_applications (status, status_changed_at);

-- SECTION 2: purge_beta_data gains the G1 classes (reviewer-written: privilege and delete logic).
--
-- New signature adds p_inactive_before (before p_dry_run, p_batch). The old 4-argument function from 0042 is dropped,
-- not left as an overload: an overload would stay callable with its own grants and its own (rejected-only) logic.
-- A caller that still sends the old four named parameters (purge.ts before redeploy) resolves to the new function
-- through the defaults, and the 12-month clamp below applies, so it can never purge early.
-- Deploy order: apply this migration, then redeploy the lifecycle function (purge.ts). A caller on the new
-- signature before the migration fails with a missing function, and purges nothing.
drop function if exists public.purge_beta_data(timestamptz, timestamptz, boolean, integer);

create or replace function public.purge_beta_data(
  p_rejected_before           timestamptz default null,
  p_attachments_closed_before timestamptz default null,
  p_inactive_before           timestamptz default null,
  p_dry_run                   boolean default true,
  p_batch                     integer default 1000
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rej  timestamptz;
  v_att  timestamptz;
  v_ina  timestamptz;
  b      integer;
  v_dry  boolean;
  n_rej  integer := 0;
  n_att  integer := 0;
  n_pen  integer := 0;
  n_wit  integer := 0;
  n_orp  integer := 0;
begin
  -- Effective cutoffs can never be more recent than the stated retention:
  -- defence in depth, a bad caller cannot purge early.
  v_rej := least(coalesce(p_rejected_before, now()), now() - interval '6 months');
  v_att := least(coalesce(p_attachments_closed_before, now()), now() - interval '90 days');
  v_ina := least(coalesce(p_inactive_before, now()), now() - interval '12 months');
  b     := least(greatest(coalesce(p_batch, 1000), 1), 5000);
  v_dry := coalesce(p_dry_run, true);

  if v_dry then
    -- Count only, no delete.
    select count(*) into n_rej from public.beta_applications
     where status = 'rejected' and decided_at is not null and decided_at < v_rej;

    select count(*) into n_pen from public.beta_applications
     where status = 'pending' and status_changed_at < v_ina;

    select count(*) into n_wit from public.beta_applications
     where status = 'withdrawn' and status_changed_at < v_ina;

    select count(*) into n_orp from public.beta_applications
     where status = 'approved' and user_id is null and status_changed_at < v_ina;

    select count(*) into n_att
      from public.request_attachments ra
      join public.enhancement_requests er on er.id = ra.request_id
     where er.closed_at is not null and er.closed_at < v_att;

    return jsonb_build_object(
      'dry_run', true,
      'rejected_applications', n_rej,
      'pending_applications', n_pen,
      'withdrawn_applications', n_wit,
      'approved_no_account_applications', n_orp,
      'attachments', n_att);
  end if;

  -- Rejected applications past retention (6 months after the decision).
  delete from public.beta_applications
   where id in (
     select id from public.beta_applications
      where status = 'rejected' and decided_at is not null and decided_at < v_rej
      order by id limit b);
  get diagnostics n_rej = row_count;

  -- Pending applications 12 months after the last status change (a reopen restarts the clock).
  delete from public.beta_applications
   where id in (
     select id from public.beta_applications
      where status = 'pending' and status_changed_at < v_ina
      order by id limit b);
  get diagnostics n_pen = row_count;

  -- Withdrawn applications 12 months after the withdrawal.
  delete from public.beta_applications
   where id in (
     select id from public.beta_applications
      where status = 'withdrawn' and status_changed_at < v_ina
      order by id limit b);
  get diagnostics n_wit = row_count;

  -- Approved applications whose applicant never created an account (user_id null), 12 months after approval.
  -- Approved rows with an account are never touched here: they go with the account (FK cascade, 0042).
  delete from public.beta_applications
   where id in (
     select id from public.beta_applications
      where status = 'approved' and user_id is null and status_changed_at < v_ina
      order by id limit b);
  get diagnostics n_orp = row_count;

  -- Attachments of requests closed past retention.
  delete from public.request_attachments
   where id in (
     select ra.id
       from public.request_attachments ra
       join public.enhancement_requests er on er.id = ra.request_id
      where er.closed_at is not null and er.closed_at < v_att
      order by ra.id limit b);
  get diagnostics n_att = row_count;

  return jsonb_build_object(
    'dry_run', false,
    'rejected_applications', n_rej,
    'pending_applications', n_pen,
    'withdrawn_applications', n_wit,
    'approved_no_account_applications', n_orp,
    'attachments', n_att);
end;
$$;
revoke execute on function public.purge_beta_data(timestamptz, timestamptz, timestamptz, boolean, integer) from public, anon, authenticated;
grant execute on function public.purge_beta_data(timestamptz, timestamptz, timestamptz, boolean, integer) to service_role;

-- Post-condition, every overload: fail the migration unless exactly one purge_beta_data exists (the new signature),
-- it is executable by service_role only, and the status trigger function is not executable by anon or authenticated.
do $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select p.oid, pg_get_function_identity_arguments(p.oid) as args
      from pg_proc p join pg_namespace s on s.oid = p.pronamespace
     where s.nspname = 'public' and p.proname = 'purge_beta_data'
  loop
    n := n + 1;
    if has_function_privilege('anon', r.oid, 'execute')
       or has_function_privilege('authenticated', r.oid, 'execute')
       or not has_function_privilege('service_role', r.oid, 'execute') then
      raise exception 'WIP #269 0046: purge_beta_data(%) privilege check failed', r.args;
    end if;
  end loop;
  if n <> 1 then
    raise exception 'WIP #269 0046: expected exactly one purge_beta_data signature, found %', n;
  end if;
  if has_function_privilege('anon', 'public.beta_applications_touch_status()', 'execute')
     or has_function_privilege('authenticated', 'public.beta_applications_touch_status()', 'execute') then
    raise exception 'WIP #269 0046: trigger function privilege check failed';
  end if;
end;
$$;
