-- WIP #320 P2.1: Pricing source of truth, per-tier UK sales, price-lock & returning rules,
-- immutable audit log, public invoker view, AAL2-gated admin RPCs, and atomic purchase grant.
--
-- Ratified 2026-12-07 decisions:
--   * Base RRPs (6 months): Single Play £9.99 (999p), Unlimited Plays £14.99 (1499p).
--   * Public sales: independent per-tier price & Europe/London timestamps stored as UTC timestamptz;
--     cancelled_at stops scheduled/active sales; Unlimited sale >= effective Single at all instants.
--   * Continual / early-renewal price lock: paid-only (price_paid_pence > 0), 0-day grace (now < ends_at),
--     parity term stacking (+6 months onto ends_at) for BOTH same-tier renewal AND Single -> Unlimited
--     upgrade, Single -> Unlimited £-delta preservation clamped >= active Single floor.
--   * Returning-user discount: £2 off (200p), paid-only, 180-day (~6 months) retention window.
--   * Best-price-wins (no stacking): least(rrp, active_sale, locked_renewal, returning_discount).
--   * Security: admin config & audit tables/RPCs enforce is_admin() + aal2 (Holly M1);
--     public_pricing_offers uses security_invoker = true; resolve_user_price & grant_purchase_licence
--     are service_role only.
--
-- APPLIED 2026-12-07; the gate note that follows is history. Gated step: Holly review + Robert data-risk sign-off, then Scripts/supabase_migrate.sh.

-- ── 1. Sync public.products and purchase idempotency index on public.licences ─────────────────
alter table public.products
  add column if not exists duration_months smallint;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'products_duration_months_check'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_duration_months_check
      check (duration_months is null or duration_months > 0);
  end if;
end $$;

update public.products
   set price_pence = 999,
       duration_months = 6
 where code = 'single_play_6mo';

update public.products
   set price_pence = 1499,
       duration_months = 6
 where code = 'unlimited_6mo';

-- Purchase/play_billing order_ref idempotency (distinct from multi-use reward redemption codes).
create unique index if not exists licences_purchase_order_ref_uidx
  on public.licences (order_ref)
  where source in ('purchase', 'play_billing') and order_ref is not null;

-- ── 2. Pricing configuration & audit tables ────────────────────────────────────────────────────
create table if not exists public.pricing_tiers (
  product_code text primary key references public.products(code)
    check (product_code in ('single_play_6mo', 'unlimited_6mo')),
  display_name text not null
    check (char_length(btrim(display_name)) between 1 and 60),
  duration_months smallint not null default 6
    check (duration_months > 0),
  rrp_pence int not null
    check (rrp_pence >= 50 and rrp_pence <= 100000),
  sort_order smallint not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

create table if not exists public.pricing_tier_sales (
  product_code text primary key references public.pricing_tiers(product_code),
  sale_price_pence int not null
    check (sale_price_pence >= 50 and sale_price_pence <= 100000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  cancelled_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  constraint pricing_tier_sales_window_check check (ends_at > starts_at)
);

create table if not exists public.pricing_policy_config (
  id boolean primary key default true check (id = true),
  price_lock_enabled boolean not null default true,
  paid_only boolean not null default true check (paid_only = true),
  price_lock_grace_days smallint not null default 0 check (price_lock_grace_days = 0),
  price_lock_upgrade_delta_enabled boolean not null default true,
  returning_discount_pence int not null default 200
    check (returning_discount_pence >= 0 and returning_discount_pence <= 10000),
  returning_window_days int not null default 180
    check (returning_window_days between 1 and 3650),
  eligible_sources text[] not null default array['purchase']::text[],
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  constraint pricing_policy_eligible_sources_check check (
    cardinality(eligible_sources) >= 1
    and eligible_sources <@ array['purchase', 'play_billing', 'reward']::text[]
  )
);

create table if not exists public.pricing_audit_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  actor uuid references public.profiles(id) on delete set null,
  scope text not null
    check (scope in ('base_rrp', 'sale_single', 'sale_unlimited', 'lock_returning_policy')),
  action text not null
    check (action in ('initial_seed', 'rrps_updated', 'sale_saved', 'sale_ended', 'policy_updated')),
  before_state jsonb not null default '{}'::jsonb,
  after_state jsonb not null default '{}'::jsonb,
  note text check (note is null or char_length(btrim(note)) <= 500)
);

create index if not exists pricing_audit_log_created_idx
  on public.pricing_audit_log (created_at desc, id desc);

-- ── 3. Immutability, delete-refusal, product sync & fallback audit triggers ────────────────────
create or replace function public.reject_pricing_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'pricing_audit_log is append-only' using errcode = '42501';
end;
$$;
revoke execute on function public.reject_pricing_audit_mutation() from public, anon, authenticated;
grant execute on function public.reject_pricing_audit_mutation() to service_role;

create or replace function public.reject_pricing_config_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'pricing config rows cannot be deleted' using errcode = '42501';
end;
$$;
revoke execute on function public.reject_pricing_config_delete() from public, anon, authenticated;
grant execute on function public.reject_pricing_config_delete() to service_role;

create or replace function public.sync_pricing_tier_to_product()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.products
     set price_pence = new.rrp_pence,
         duration_months = new.duration_months
   where code = new.product_code
     and (price_pence is distinct from new.rrp_pence
          or duration_months is distinct from new.duration_months);
  return new;
end;
$$;
revoke execute on function public.sync_pricing_tier_to_product() from public, anon, authenticated;
grant execute on function public.sync_pricing_tier_to_product() to service_role;

create or replace function public.audit_pricing_config_fallback()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_scope text;
  v_action text;
  v_actor uuid;
begin
  if coalesce(pg_catalog.current_setting('app.pricing_audit_logged', true), '') = '1' then
    return new;
  end if;

  if tg_table_name = 'pricing_tiers' then
    v_scope := 'base_rrp';
    v_action := 'rrps_updated';
  elsif tg_table_name = 'pricing_tier_sales' then
    v_scope := case when new.product_code = 'single_play_6mo' then 'sale_single' else 'sale_unlimited' end;
    v_action := case when new.cancelled_at is not null and (tg_op = 'INSERT' or old.cancelled_at is null) then 'sale_ended' else 'sale_saved' end;
  else
    v_scope := 'lock_returning_policy';
    v_action := 'policy_updated';
  end if;

  v_actor := auth.uid();
  if v_actor is not null and not exists (select 1 from public.profiles where id = v_actor) then
    v_actor := null;
  end if;

  insert into public.pricing_audit_log (actor, scope, action, before_state, after_state, note)
  values (
    v_actor,
    v_scope,
    v_action,
    case when tg_op = 'UPDATE' then pg_catalog.to_jsonb(old) else '{}'::jsonb end,
    pg_catalog.to_jsonb(new),
    'direct_sql_fallback'
  );
  return new;
end;
$$;
revoke execute on function public.audit_pricing_config_fallback() from public, anon, authenticated;
grant execute on function public.audit_pricing_config_fallback() to service_role;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_pricing_audit_immutable'
      and tgrelid = 'public.pricing_audit_log'::regclass
  ) then
    create trigger trg_pricing_audit_immutable
      before update or delete on public.pricing_audit_log
      for each row execute function public.reject_pricing_audit_mutation();
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_pricing_tiers_no_delete'
      and tgrelid = 'public.pricing_tiers'::regclass
  ) then
    create trigger trg_pricing_tiers_no_delete
      before delete on public.pricing_tiers
      for each row execute function public.reject_pricing_config_delete();
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_pricing_tier_sales_no_delete'
      and tgrelid = 'public.pricing_tier_sales'::regclass
  ) then
    create trigger trg_pricing_tier_sales_no_delete
      before delete on public.pricing_tier_sales
      for each row execute function public.reject_pricing_config_delete();
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_pricing_policy_no_delete'
      and tgrelid = 'public.pricing_policy_config'::regclass
  ) then
    create trigger trg_pricing_policy_no_delete
      before delete on public.pricing_policy_config
      for each row execute function public.reject_pricing_config_delete();
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_pricing_tiers_sync_product'
      and tgrelid = 'public.pricing_tiers'::regclass
  ) then
    create trigger trg_pricing_tiers_sync_product
      after insert or update on public.pricing_tiers
      for each row execute function public.sync_pricing_tier_to_product();
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_pricing_tiers_audit_fallback'
      and tgrelid = 'public.pricing_tiers'::regclass
  ) then
    create trigger trg_pricing_tiers_audit_fallback
      after insert or update on public.pricing_tiers
      for each row execute function public.audit_pricing_config_fallback();
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_pricing_tier_sales_audit_fallback'
      and tgrelid = 'public.pricing_tier_sales'::regclass
  ) then
    create trigger trg_pricing_tier_sales_audit_fallback
      after insert or update on public.pricing_tier_sales
      for each row execute function public.audit_pricing_config_fallback();
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_pricing_policy_audit_fallback'
      and tgrelid = 'public.pricing_policy_config'::regclass
  ) then
    create trigger trg_pricing_policy_audit_fallback
      after insert or update on public.pricing_policy_config
      for each row execute function public.audit_pricing_config_fallback();
  end if;
end $$;

-- ── 4. Seed baseline RRPs & policy config (idempotent) ─────────────────────────────────────────
do $$
begin
  perform pg_catalog.set_config('app.pricing_audit_logged', '1', true);

  insert into public.pricing_tiers (product_code, display_name, duration_months, rrp_pence, sort_order)
  values
    ('single_play_6mo', 'Single Play', 6, 999, 1),
    ('unlimited_6mo', 'Unlimited Plays', 6, 1499, 2)
  on conflict (product_code) do nothing;

  insert into public.pricing_policy_config (
    id, price_lock_enabled, paid_only, price_lock_grace_days, price_lock_upgrade_delta_enabled,
    returning_discount_pence, returning_window_days, eligible_sources
  )
  values (
    true, true, true, 0, true,
    200, 180, array['purchase']::text[]
  )
  on conflict (id) do nothing;

  if not exists (
    select 1 from public.pricing_audit_log where action = 'initial_seed' and scope = 'base_rrp'
  ) then
    insert into public.pricing_audit_log (actor, scope, action, before_state, after_state, note)
    values (
      null,
      'base_rrp',
      'initial_seed',
      '{}'::jsonb,
      (select coalesce(jsonb_agg(pg_catalog.to_jsonb(t) order by t.sort_order), '[]'::jsonb) from public.pricing_tiers t),
      'WIP #320 initial base RRP seed (999p / 1499p)'
    );
  end if;

  if not exists (
    select 1 from public.pricing_audit_log where action = 'initial_seed' and scope = 'lock_returning_policy'
  ) then
    insert into public.pricing_audit_log (actor, scope, action, before_state, after_state, note)
    values (
      null,
      'lock_returning_policy',
      'initial_seed',
      '{}'::jsonb,
      (select pg_catalog.to_jsonb(c) from public.pricing_policy_config c where c.id = true),
      'WIP #320 initial pricing policy seed (200p returning, 180d window, paid_only, 0d grace)'
    );
  end if;
end $$;

-- ── 5. RLS, table grants & public_pricing_offers view (security_invoker = true) ─────────────────
alter table public.pricing_tiers enable row level security;
alter table public.pricing_tier_sales enable row level security;
alter table public.pricing_policy_config enable row level security;
alter table public.pricing_audit_log enable row level security;

revoke all on table public.pricing_tiers from public, anon, authenticated;
grant select on table public.pricing_tiers to anon, authenticated;

revoke all on table public.pricing_tier_sales from public, anon, authenticated;
grant select on table public.pricing_tier_sales to anon, authenticated;

revoke all on table public.pricing_policy_config from public, anon, authenticated;
grant select on table public.pricing_policy_config to authenticated;

revoke all on table public.pricing_audit_log from public, anon, authenticated;
grant select on table public.pricing_audit_log to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_tiers' and policyname = 'pricing_tiers_public_read'
  ) then
    create policy "pricing_tiers_public_read"
      on public.pricing_tiers
      for select
      to anon, authenticated
      using (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_tier_sales' and policyname = 'pricing_tier_sales_public_active_read'
  ) then
    create policy "pricing_tier_sales_public_active_read"
      on public.pricing_tier_sales
      for select
      to anon, authenticated
      using (cancelled_at is null and starts_at <= now() and now() < ends_at);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_tier_sales' and policyname = 'pricing_tier_sales_admin_aal2_read'
  ) then
    create policy "pricing_tier_sales_admin_aal2_read"
      on public.pricing_tier_sales
      for select
      to authenticated
      using (public.is_admin() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_policy_config' and policyname = 'pricing_policy_config_admin_aal2_read'
  ) then
    create policy "pricing_policy_config_admin_aal2_read"
      on public.pricing_policy_config
      for select
      to authenticated
      using (public.is_admin() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_audit_log' and policyname = 'pricing_audit_log_admin_aal2_read'
  ) then
    create policy "pricing_audit_log_admin_aal2_read"
      on public.pricing_audit_log
      for select
      to authenticated
      using (public.is_admin() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');
  end if;
end $$;

create or replace view public.public_pricing_offers
with (security_invoker = true) as
select
  t.product_code,
  t.display_name,
  t.duration_months,
  t.rrp_pence,
  case
    when s.product_code is not null
     and s.cancelled_at is null
     and s.starts_at <= now()
     and now() < s.ends_at
    then s.sale_price_pence
    else null
  end as sale_price_pence,
  case
    when s.product_code is not null
     and s.cancelled_at is null
     and s.starts_at <= now()
     and now() < s.ends_at
    then s.ends_at
    else null
  end as sale_ends_at,
  case
    when s.product_code is not null
     and s.cancelled_at is null
     and s.starts_at <= now()
     and now() < s.ends_at
    then floor(((t.rrp_pence - s.sale_price_pence)::numeric / t.rrp_pence::numeric) * 100)::int
    else 0
  end as discount_pct,
  coalesce(
    case
      when s.product_code is not null
       and s.cancelled_at is null
       and s.starts_at <= now()
       and now() < s.ends_at
      then s.sale_price_pence
      else null
    end,
    t.rrp_pence
  ) as effective_price_pence,
  now() as server_now
from public.pricing_tiers t
left join public.pricing_tier_sales s on s.product_code = t.product_code
order by t.sort_order asc;

revoke all on table public.public_pricing_offers from public, anon, authenticated;
grant select on table public.public_pricing_offers to anon, authenticated, service_role;

-- ── 6. Shared floor helper & core server-side pricing RPCs (service_role only) ─────────────────
create or replace function public.pricing_floor_covers(
  p_u_starts timestamptz,
  p_u_ends timestamptz,
  p_u_sale int,
  p_s_starts timestamptz,
  p_s_ends timestamptz,
  p_s_sale int,
  p_single_rrp int
) returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_u_starts >= p_u_ends then true
    when p_s_starts is null or p_s_ends is null or p_s_sale is null
      or greatest(p_u_starts, p_s_starts) >= least(p_u_ends, p_s_ends)
    then p_u_sale >= p_single_rrp
    else (p_u_sale >= p_s_sale)
      and (
        (p_u_starts >= p_s_starts and p_u_ends <= p_s_ends)
        or p_u_sale >= p_single_rrp
      )
  end;
$$;
revoke execute on function public.pricing_floor_covers(timestamptz, timestamptz, int, timestamptz, timestamptz, int, int) from public, anon, authenticated;
grant execute on function public.pricing_floor_covers(timestamptz, timestamptz, int, timestamptz, timestamptz, int, int) to service_role;

create or replace function public.resolve_user_price(
  p_user uuid,
  p_product_code text,
  p_at timestamptz default null
)
returns table (
  product_code text,
  display_name text,
  duration_months smallint,
  rrp_pence int,
  sale_price_pence int,
  sale_ends_at timestamptz,
  locked_price_pence int,
  returning_price_pence int,
  resolved_price_pence int,
  winning_rule text,
  term_action text,
  proposed_starts_at timestamptz,
  proposed_ends_at timestamptz,
  user_state text,
  active_paid_ends_at timestamptz,
  last_paid_ends_at timestamptz,
  returning_window_ends_at timestamptz,
  upgrade_delta_pence int,
  evaluated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_at timestamptz := coalesce(p_at, now());
  v_tier public.pricing_tiers%rowtype;
  v_single_rrp int;
  v_single_sale int;
  v_single_public int;
  v_sale_pence int;
  v_sale_ends timestamptz;
  v_cfg public.pricing_policy_config%rowtype;
  v_max_active_paid_ends_at timestamptz;
  v_active_single_ends_at timestamptz;
  v_active_unlimited_ends_at timestamptz;
  v_same_tier_locked_pence int;
  v_single_locked_pence int;
  v_last_paid_ends_at timestamptz;
  v_has_active_paid boolean;
  v_is_active_unlimited_dominant boolean;
  v_is_returning boolean;
  v_ret_window_ends timestamptz;
  v_cand_rrp int;
  v_cand_sale int;
  v_cand_locked int;
  v_cand_returning int;
  v_upgrade_delta int;
  v_resolved int;
  v_winning_rule text;
  v_term_interval interval;
  v_term_action text;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_user_state text;
begin
  if p_product_code not in ('single_play_6mo', 'unlimited_6mo') then
    raise exception 'invalid_product_code';
  end if;

  select * into v_tier from public.pricing_tiers t where t.product_code = p_product_code;
  if not found then
    raise exception 'pricing_tier_missing';
  end if;

  select t.rrp_pence into v_single_rrp
    from public.pricing_tiers t
   where t.product_code = 'single_play_6mo';

  select s.sale_price_pence into v_single_sale
    from public.pricing_tier_sales s
   where s.product_code = 'single_play_6mo'
     and s.cancelled_at is null
     and s.starts_at <= v_at
     and v_at < s.ends_at;

  v_single_public := coalesce(v_single_sale, v_single_rrp);

  select s.sale_price_pence, s.ends_at
    into v_sale_pence, v_sale_ends
    from public.pricing_tier_sales s
   where s.product_code = p_product_code
     and s.cancelled_at is null
     and s.starts_at <= v_at
     and v_at < s.ends_at;

  select * into v_cfg from public.pricing_policy_config c where c.id = true;
  if not found then
    raise exception 'pricing_policy_config_missing';
  end if;

  select
    max(l.ends_at) filter (where l.ends_at > v_at),
    max(l.ends_at) filter (where l.ends_at > v_at and l.product_code = 'single_play_6mo'),
    max(l.ends_at) filter (where l.ends_at > v_at and l.product_code = 'unlimited_6mo'),
    min(l.price_paid_pence) filter (where l.ends_at > v_at and l.product_code = p_product_code),
    min(l.price_paid_pence) filter (where l.ends_at > v_at and l.product_code = 'single_play_6mo'),
    max(l.ends_at) filter (where l.ends_at <= v_at)
  into
    v_max_active_paid_ends_at,
    v_active_single_ends_at,
    v_active_unlimited_ends_at,
    v_same_tier_locked_pence,
    v_single_locked_pence,
    v_last_paid_ends_at
  from public.licences l
  where p_user is not null
    and l.user_id = p_user
    and l.status = 'active'
    and (not v_cfg.paid_only or (l.price_paid_pence is not null and l.price_paid_pence > 0))
    and l.source = any(v_cfg.eligible_sources)
    and l.product_code in ('single_play_6mo', 'unlimited_6mo');

  v_has_active_paid := v_max_active_paid_ends_at is not null;
  v_is_active_unlimited_dominant :=
    v_active_unlimited_ends_at is not null
    and (v_active_single_ends_at is null or v_active_unlimited_ends_at >= v_active_single_ends_at);

  v_is_returning :=
    (not v_has_active_paid)
    and v_last_paid_ends_at is not null
    and v_at < (v_last_paid_ends_at + pg_catalog.make_interval(days => v_cfg.returning_window_days));

  if v_is_returning then
    v_ret_window_ends := v_last_paid_ends_at + pg_catalog.make_interval(days => v_cfg.returning_window_days);
  end if;

  if p_user is null then
    v_user_state := 'anonymous';
  elsif v_is_active_unlimited_dominant then
    v_user_state := 'active_paid_unlimited';
  elsif v_active_single_ends_at is not null then
    v_user_state := 'active_paid_single';
  elsif v_is_returning then
    v_user_state := 'lapsed_within_window';
  elsif v_last_paid_ends_at is not null then
    v_user_state := 'lapsed_outside_window';
  else
    v_user_state := 'new_or_trial_only';
  end if;

  v_cand_rrp := v_tier.rrp_pence;
  v_cand_sale := v_sale_pence;

  if not v_cfg.price_lock_enabled then
    v_cand_locked := null;
  elsif v_same_tier_locked_pence is not null
    and not (p_product_code = 'single_play_6mo' and v_is_active_unlimited_dominant) then
    v_cand_locked := v_same_tier_locked_pence;
  elsif p_product_code = 'unlimited_6mo'
    and v_cfg.price_lock_upgrade_delta_enabled
    and v_single_locked_pence is not null
    and v_active_unlimited_ends_at is null then
    v_upgrade_delta := greatest(0, v_single_rrp - v_single_locked_pence);
    v_cand_locked := greatest(v_single_public, v_tier.rrp_pence - v_upgrade_delta);
  else
    v_cand_locked := null;
  end if;

  if v_is_returning and v_cfg.returning_discount_pence > 0 then
    v_cand_returning := greatest(50, v_tier.rrp_pence - v_cfg.returning_discount_pence);
  else
    v_cand_returning := null;
  end if;

  v_resolved := least(
    v_cand_rrp,
    coalesce(v_cand_sale, v_cand_rrp),
    coalesce(v_cand_locked, v_cand_rrp),
    coalesce(v_cand_returning, v_cand_rrp)
  );

  if v_cand_sale = v_resolved then
    v_winning_rule := 'active_sale';
  elsif v_cand_locked = v_resolved then
    v_winning_rule := 'locked_renewal';
  elsif v_cand_returning = v_resolved then
    v_winning_rule := 'returning_discount';
  else
    v_winning_rule := 'rrp';
  end if;

  v_term_interval := pg_catalog.make_interval(months => v_tier.duration_months);

  -- Parity on renewal term (D9a): 6 months stacks onto ends_at for BOTH same-tier renewal
  -- AND Single -> Unlimited upgrade (while Unlimited access starts immediately at v_at).
  if p_product_code = 'unlimited_6mo' and v_active_unlimited_ends_at is not null then
    v_term_action := 'stack_same_tier';
    v_starts_at := v_active_unlimited_ends_at;
    v_ends_at := v_active_unlimited_ends_at + v_term_interval;
  elsif p_product_code = 'unlimited_6mo' and v_active_single_ends_at is not null then
    v_term_action := 'upgrade_stack';
    v_starts_at := v_at;
    v_ends_at := v_active_single_ends_at + v_term_interval;
  elsif p_product_code = 'single_play_6mo' and v_is_active_unlimited_dominant then
    v_term_action := 'downgrade_queued';
    v_starts_at := v_max_active_paid_ends_at;
    v_ends_at := v_max_active_paid_ends_at + v_term_interval;
  elsif p_product_code = 'single_play_6mo' and v_active_single_ends_at is not null then
    v_term_action := 'stack_same_tier';
    v_starts_at := v_active_single_ends_at;
    v_ends_at := v_active_single_ends_at + v_term_interval;
  else
    v_term_action := 'new_immediate';
    v_starts_at := v_at;
    v_ends_at := v_at + v_term_interval;
  end if;

  return query select
    v_tier.product_code,
    v_tier.display_name,
    v_tier.duration_months,
    v_tier.rrp_pence,
    v_cand_sale,
    v_sale_ends,
    v_cand_locked,
    v_cand_returning,
    v_resolved,
    v_winning_rule,
    v_term_action,
    v_starts_at,
    v_ends_at,
    v_user_state,
    v_max_active_paid_ends_at,
    case when not v_has_active_paid then v_last_paid_ends_at else null end,
    v_ret_window_ends,
    v_upgrade_delta,
    v_at;
end;
$$;
revoke execute on function public.resolve_user_price(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.resolve_user_price(uuid, text, timestamptz) to service_role;

create or replace function public.grant_purchase_licence(
  p_user uuid,
  p_product_code text,
  p_amount_paid_pence int,
  p_order_ref text,
  p_source text default 'purchase',
  p_via text default 'checkout_webhook',
  p_note text default null
)
returns table (
  licence_id bigint,
  product_code text,
  starts_at timestamptz,
  ends_at timestamptz,
  term_action text,
  already_granted boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_ref text := nullif(pg_catalog.btrim(coalesce(p_order_ref, '')), '');
  v_existing record;
  v_now timestamptz;
  v_term_action text;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_new_id bigint;
  v_has_profile boolean;
begin
  if p_user is null or not exists (select 1 from auth.users where id = p_user) then
    raise exception 'user_not_found';
  end if;
  if p_product_code not in ('single_play_6mo', 'unlimited_6mo') then
    raise exception 'invalid_product_code';
  end if;
  if p_amount_paid_pence is null or p_amount_paid_pence <= 0 then
    raise exception 'amount_paid_must_be_positive';
  end if;
  if v_order_ref is null or pg_catalog.char_length(v_order_ref) > 200 then
    raise exception 'invalid_order_ref';
  end if;
  if p_source not in ('purchase', 'play_billing') then
    raise exception 'invalid_purchase_source';
  end if;

  -- Serialize concurrent checkouts/retries for the same user so stacked renewals never overlap.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('licence:' || p_user::text));

  select l.id, l.product_code, l.starts_at, l.ends_at
    into v_existing
    from public.licences l
   where l.order_ref = v_order_ref
     and l.source in ('purchase', 'play_billing')
   limit 1;

  if found then
    return query select
      v_existing.id,
      v_existing.product_code,
      v_existing.starts_at,
      v_existing.ends_at,
      'idempotent_replay'::text,
      true;
    return;
  end if;

  v_now := now();
  select q.term_action, q.proposed_starts_at, q.proposed_ends_at
    into v_term_action, v_starts_at, v_ends_at
    from public.resolve_user_price(p_user, p_product_code, v_now) q;

  select exists (select 1 from public.profiles pr where pr.id = p_user) into v_has_profile;
  perform pg_catalog.set_config('app.audit_actor', case when v_has_profile then p_user::text else '' end, true);
  perform pg_catalog.set_config('app.audit_via', coalesce(nullif(pg_catalog.btrim(p_via), ''), 'checkout_webhook'), true);
  perform pg_catalog.set_config('app.audit_note', coalesce(nullif(pg_catalog.btrim(p_note), ''), 'order:' || v_order_ref), true);

  insert into public.licences (
    user_id, product_code, starts_at, ends_at, source, status, price_paid_pence, order_ref
  )
  values (
    p_user, p_product_code, v_starts_at, v_ends_at, p_source, 'active', p_amount_paid_pence, v_order_ref
  )
  on conflict (order_ref) where source in ('purchase', 'play_billing') and order_ref is not null do nothing
  returning id into v_new_id;

  if v_new_id is null then
    select l.id, l.product_code, l.starts_at, l.ends_at
      into v_existing
      from public.licences l
     where l.order_ref = v_order_ref
       and l.source in ('purchase', 'play_billing')
     limit 1;
    return query select
      v_existing.id,
      v_existing.product_code,
      v_existing.starts_at,
      v_existing.ends_at,
      'idempotent_replay'::text,
      true;
    return;
  end if;

  return query select v_new_id, p_product_code, v_starts_at, v_ends_at, v_term_action, false;
end;
$$;
revoke execute on function public.grant_purchase_licence(uuid, text, int, text, text, text, text) from public, anon, authenticated;
grant execute on function public.grant_purchase_licence(uuid, text, int, text, text, text, text) to service_role;

-- ── 7. Client-facing & AAL2-gated Admin RPCs ───────────────────────────────────────────────────
create or replace function public.get_my_pricing_quote()
returns table (
  product_code text,
  display_name text,
  duration_months smallint,
  rrp_pence int,
  sale_price_pence int,
  sale_ends_at timestamptz,
  locked_price_pence int,
  returning_price_pence int,
  resolved_price_pence int,
  winning_rule text,
  term_action text,
  proposed_starts_at timestamptz,
  proposed_ends_at timestamptz,
  user_state text,
  active_paid_ends_at timestamptz,
  last_paid_ends_at timestamptz,
  returning_window_ends_at timestamptz,
  upgrade_delta_pence int,
  evaluated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  return query
    select q.*
      from public.pricing_tiers t
      cross join lateral public.resolve_user_price(v_uid, t.product_code, now()) q
     order by t.sort_order asc;
end;
$$;
-- privilege-reason: get_my_pricing_quote Signed-in users read their own server-resolved pricing quotes without direct access to resolve_user_price
revoke execute on function public.get_my_pricing_quote() from public, anon;
grant execute on function public.get_my_pricing_quote() to authenticated, service_role;

create or replace function public.admin_preview_user_pricing(
  p_user uuid,
  p_at timestamptz default null
)
returns table (
  product_code text,
  display_name text,
  duration_months smallint,
  rrp_pence int,
  sale_price_pence int,
  sale_ends_at timestamptz,
  locked_price_pence int,
  returning_price_pence int,
  resolved_price_pence int,
  winning_rule text,
  term_action text,
  proposed_starts_at timestamptz,
  proposed_ends_at timestamptz,
  user_state text,
  active_paid_ends_at timestamptz,
  last_paid_ends_at timestamptz,
  returning_window_ends_at timestamptz,
  upgrade_delta_pence int,
  evaluated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.is_admin() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2') then
    raise exception 'admin_aal2_required' using errcode = '42501';
  end if;
  if p_user is null or not exists (select 1 from auth.users where id = p_user) then
    raise exception 'user_not_found';
  end if;

  return query
    select q.*
      from public.pricing_tiers t
      cross join lateral public.resolve_user_price(p_user, t.product_code, coalesce(p_at, now())) q
     order by t.sort_order asc;
end;
$$;
-- privilege-reason: admin_preview_user_pricing AAL2-verified admins preview deterministic pricing resolution for any user
revoke execute on function public.admin_preview_user_pricing(uuid, timestamptz) from public, anon;
grant execute on function public.admin_preview_user_pricing(uuid, timestamptz) to authenticated, service_role;

create or replace function public.admin_save_base_rrps(
  p_single_rrp_pence int,
  p_unlimited_rrp_pence int,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_uid uuid := auth.uid();
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  v_s_sale public.pricing_tier_sales%rowtype;
  v_u_sale public.pricing_tier_sales%rowtype;
  v_has_s_sale boolean := false;
  v_has_u_sale boolean := false;
  v_ret_discount int;
  v_before jsonb;
  v_after jsonb;
begin
  if not (public.is_admin() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2') then
    raise exception 'admin_aal2_required' using errcode = '42501';
  end if;
  if p_single_rrp_pence is null or p_single_rrp_pence not between 50 and 100000 then
    raise exception 'invalid_single_rrp';
  end if;
  if p_unlimited_rrp_pence is null or p_unlimited_rrp_pence not between 50 and 100000 then
    raise exception 'invalid_unlimited_rrp';
  end if;
  if p_unlimited_rrp_pence < p_single_rrp_pence then
    raise exception 'unlimited_rrp_below_single_rrp';
  end if;
  if v_note is not null and pg_catalog.char_length(v_note) > 500 then
    raise exception 'note_too_long';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('pricing_config_write'));

  select * into v_s_sale
    from public.pricing_tier_sales s
   where s.product_code = 'single_play_6mo'
     and s.cancelled_at is null
     and s.ends_at > v_now;
  v_has_s_sale := found;

  if v_has_s_sale and v_s_sale.sale_price_pence >= p_single_rrp_pence then
    raise exception 'active_single_sale_exceeds_new_rrp';
  end if;

  select * into v_u_sale
    from public.pricing_tier_sales s
   where s.product_code = 'unlimited_6mo'
     and s.cancelled_at is null
     and s.ends_at > v_now;
  v_has_u_sale := found;

  if v_has_u_sale then
    if v_u_sale.sale_price_pence >= p_unlimited_rrp_pence then
      raise exception 'active_unlimited_sale_exceeds_new_rrp';
    end if;
    if not public.pricing_floor_covers(
      greatest(v_u_sale.starts_at, v_now),
      v_u_sale.ends_at,
      v_u_sale.sale_price_pence,
      case when v_has_s_sale then v_s_sale.starts_at else null end,
      case when v_has_s_sale then v_s_sale.ends_at else null end,
      case when v_has_s_sale then v_s_sale.sale_price_pence else null end,
      p_single_rrp_pence
    ) then
      raise exception 'unlimited_sale_below_effective_single_floor';
    end if;
  end if;

  select c.returning_discount_pence into v_ret_discount
    from public.pricing_policy_config c
   where c.id = true;
  if v_ret_discount >= p_single_rrp_pence - 49 then
    raise exception 'returning_discount_exceeds_single_rrp_floor';
  end if;

  select coalesce(jsonb_agg(pg_catalog.to_jsonb(t) order by t.sort_order), '[]'::jsonb)
    into v_before
    from public.pricing_tiers t;

  perform pg_catalog.set_config('app.pricing_audit_logged', '1', true);

  update public.pricing_tiers
     set rrp_pence = case when product_code = 'single_play_6mo' then p_single_rrp_pence else p_unlimited_rrp_pence end,
         updated_at = v_now,
         updated_by = v_uid
   where product_code in ('single_play_6mo', 'unlimited_6mo');

  select coalesce(jsonb_agg(pg_catalog.to_jsonb(t) order by t.sort_order), '[]'::jsonb)
    into v_after
    from public.pricing_tiers t;

  insert into public.pricing_audit_log (actor, scope, action, before_state, after_state, note)
  values (v_uid, 'base_rrp', 'rrps_updated', v_before, v_after, v_note);

  return v_after;
end;
$$;
-- privilege-reason: admin_save_base_rrps AAL2-verified admins update base RRPs with floor and audit enforcement
revoke execute on function public.admin_save_base_rrps(int, int, text) from public, anon;
grant execute on function public.admin_save_base_rrps(int, int, text) to authenticated, service_role;

create or replace function public.admin_save_tier_sale(
  p_product_code text,
  p_sale_price_pence int,
  p_starts_london text,
  p_ends_london text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_uid uuid := auth.uid();
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  v_starts_raw text := nullif(pg_catalog.btrim(coalesce(p_starts_london, '')), '');
  v_ends_raw text := nullif(pg_catalog.btrim(coalesce(p_ends_london, '')), '');
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_tier public.pricing_tiers%rowtype;
  v_single_rrp int;
  v_other public.pricing_tier_sales%rowtype;
  v_has_other boolean := false;
  v_before jsonb;
  v_after jsonb;
  v_scope text;
begin
  if not (public.is_admin() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2') then
    raise exception 'admin_aal2_required' using errcode = '42501';
  end if;
  if p_product_code not in ('single_play_6mo', 'unlimited_6mo') then
    raise exception 'invalid_product_code';
  end if;
  if p_sale_price_pence is null or p_sale_price_pence not between 50 and 100000 then
    raise exception 'invalid_sale_price';
  end if;
  if v_ends_raw is null then
    raise exception 'sale_end_required';
  end if;
  if v_note is not null and pg_catalog.char_length(v_note) > 500 then
    raise exception 'note_too_long';
  end if;

  if v_starts_raw is null then
    v_starts_at := v_now;
  elsif v_starts_raw ~ '([Tt ][0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]+)?)?)([Zz]|[+-][0-9]{2}(:?[0-9]{2})?)$' then
    v_starts_at := v_starts_raw::timestamptz;
  else
    v_starts_at := (v_starts_raw::timestamp at time zone 'Europe/London');
  end if;

  if v_ends_raw ~ '([Tt ][0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]+)?)?)([Zz]|[+-][0-9]{2}(:?[0-9]{2})?)$' then
    v_ends_at := v_ends_raw::timestamptz;
  else
    v_ends_at := (v_ends_raw::timestamp at time zone 'Europe/London');
  end if;

  if v_ends_at <= v_starts_at or v_ends_at <= v_now then
    raise exception 'sale_end_must_be_future_and_after_start';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('pricing_config_write'));

  select * into v_tier from public.pricing_tiers t where t.product_code = p_product_code;
  if p_sale_price_pence >= v_tier.rrp_pence then
    raise exception 'sale_price_must_be_below_rrp';
  end if;

  select t.rrp_pence into v_single_rrp
    from public.pricing_tiers t
   where t.product_code = 'single_play_6mo';

  if p_product_code = 'unlimited_6mo' then
    select * into v_other
      from public.pricing_tier_sales s
     where s.product_code = 'single_play_6mo'
       and s.cancelled_at is null
       and s.ends_at > v_now;
    v_has_other := found;

    if not public.pricing_floor_covers(
      greatest(v_starts_at, v_now),
      v_ends_at,
      p_sale_price_pence,
      case when v_has_other then v_other.starts_at else null end,
      case when v_has_other then v_other.ends_at else null end,
      case when v_has_other then v_other.sale_price_pence else null end,
      v_single_rrp
    ) then
      raise exception 'unlimited_sale_below_effective_single_floor';
    end if;
  else
    select * into v_other
      from public.pricing_tier_sales s
     where s.product_code = 'unlimited_6mo'
       and s.cancelled_at is null
       and s.ends_at > v_now;
    v_has_other := found;

    if v_has_other and not public.pricing_floor_covers(
      greatest(v_other.starts_at, v_now),
      v_other.ends_at,
      v_other.sale_price_pence,
      v_starts_at,
      v_ends_at,
      p_sale_price_pence,
      v_single_rrp
    ) then
      raise exception 'active_unlimited_sale_depends_on_single_floor';
    end if;
  end if;

  select coalesce(pg_catalog.to_jsonb(s), '{}'::jsonb)
    into v_before
    from public.pricing_tier_sales s
   where s.product_code = p_product_code;
  if v_before is null then
    v_before := '{}'::jsonb;
  end if;

  perform pg_catalog.set_config('app.pricing_audit_logged', '1', true);

  insert into public.pricing_tier_sales (
    product_code, sale_price_pence, starts_at, ends_at, cancelled_at, updated_at, updated_by
  )
  values (
    p_product_code, p_sale_price_pence, v_starts_at, v_ends_at, null, v_now, v_uid
  )
  on conflict (product_code) do update
     set sale_price_pence = excluded.sale_price_pence,
         starts_at = excluded.starts_at,
         ends_at = excluded.ends_at,
         cancelled_at = null,
         updated_at = excluded.updated_at,
         updated_by = excluded.updated_by;

  select pg_catalog.to_jsonb(s)
    into v_after
    from public.pricing_tier_sales s
   where s.product_code = p_product_code;

  v_scope := case when p_product_code = 'single_play_6mo' then 'sale_single' else 'sale_unlimited' end;
  insert into public.pricing_audit_log (actor, scope, action, before_state, after_state, note)
  values (v_uid, v_scope, 'sale_saved', v_before, v_after, v_note);

  return v_after;
end;
$$;
-- privilege-reason: admin_save_tier_sale AAL2-verified admins schedule or start per-tier sales in Europe/London time
revoke execute on function public.admin_save_tier_sale(text, int, text, text, text) from public, anon;
grant execute on function public.admin_save_tier_sale(text, int, text, text, text) to authenticated, service_role;

create or replace function public.admin_end_tier_sale(
  p_product_code text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_uid uuid := auth.uid();
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  v_sale public.pricing_tier_sales%rowtype;
  v_u_sale public.pricing_tier_sales%rowtype;
  v_single_rrp int;
  v_before jsonb;
  v_after jsonb;
  v_scope text;
begin
  if not (public.is_admin() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2') then
    raise exception 'admin_aal2_required' using errcode = '42501';
  end if;
  if p_product_code not in ('single_play_6mo', 'unlimited_6mo') then
    raise exception 'invalid_product_code';
  end if;
  if v_note is not null and pg_catalog.char_length(v_note) > 500 then
    raise exception 'note_too_long';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('pricing_config_write'));

  select * into v_sale
    from public.pricing_tier_sales s
   where s.product_code = p_product_code;

  if not found or v_sale.cancelled_at is not null or v_sale.ends_at <= v_now then
    raise exception 'no_active_or_scheduled_sale';
  end if;

  if p_product_code = 'single_play_6mo' then
    select t.rrp_pence into v_single_rrp
      from public.pricing_tiers t
     where t.product_code = 'single_play_6mo';

    select * into v_u_sale
      from public.pricing_tier_sales s
     where s.product_code = 'unlimited_6mo'
       and s.cancelled_at is null
       and s.ends_at > v_now;

    if found and not public.pricing_floor_covers(
      greatest(v_u_sale.starts_at, v_now),
      v_u_sale.ends_at,
      v_u_sale.sale_price_pence,
      null,
      null,
      null,
      v_single_rrp
    ) then
      raise exception 'active_unlimited_sale_depends_on_single_floor';
    end if;
  end if;

  v_before := pg_catalog.to_jsonb(v_sale);
  perform pg_catalog.set_config('app.pricing_audit_logged', '1', true);

  update public.pricing_tier_sales
     set cancelled_at = v_now,
         updated_at = v_now,
         updated_by = v_uid
   where product_code = p_product_code;

  select pg_catalog.to_jsonb(s)
    into v_after
    from public.pricing_tier_sales s
   where s.product_code = p_product_code;

  v_scope := case when p_product_code = 'single_play_6mo' then 'sale_single' else 'sale_unlimited' end;
  insert into public.pricing_audit_log (actor, scope, action, before_state, after_state, note)
  values (v_uid, v_scope, 'sale_ended', v_before, v_after, v_note);

  return v_after;
end;
$$;
-- privilege-reason: admin_end_tier_sale AAL2-verified admins cancel active or scheduled tier sales safely
revoke execute on function public.admin_end_tier_sale(text, text) from public, anon;
grant execute on function public.admin_end_tier_sale(text, text) to authenticated, service_role;

create or replace function public.admin_save_pricing_policy(
  p_price_lock_enabled boolean,
  p_upgrade_delta_enabled boolean,
  p_returning_discount_pence int,
  p_returning_window_days int,
  p_eligible_sources text[],
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_uid uuid := auth.uid();
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  v_min_rrp int;
  v_before jsonb;
  v_after jsonb;
begin
  if not (public.is_admin() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2') then
    raise exception 'admin_aal2_required' using errcode = '42501';
  end if;
  if p_price_lock_enabled is null or p_upgrade_delta_enabled is null then
    raise exception 'invalid_policy_flags';
  end if;
  if p_returning_discount_pence is null or p_returning_discount_pence not between 0 and 10000 then
    raise exception 'invalid_returning_discount';
  end if;
  if p_returning_window_days is null or p_returning_window_days not between 1 and 3650 then
    raise exception 'invalid_returning_window';
  end if;
  if p_eligible_sources is null
     or cardinality(p_eligible_sources) < 1
     or not (p_eligible_sources <@ array['purchase', 'play_billing', 'reward']::text[]) then
    raise exception 'invalid_eligible_sources';
  end if;
  if v_note is not null and pg_catalog.char_length(v_note) > 500 then
    raise exception 'note_too_long';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('pricing_config_write'));

  select min(t.rrp_pence) into v_min_rrp from public.pricing_tiers t;
  if p_returning_discount_pence >= v_min_rrp - 49 then
    raise exception 'returning_discount_exceeds_single_rrp_floor';
  end if;

  select pg_catalog.to_jsonb(c) into v_before
    from public.pricing_policy_config c
   where c.id = true;

  perform pg_catalog.set_config('app.pricing_audit_logged', '1', true);

  update public.pricing_policy_config
     set price_lock_enabled = p_price_lock_enabled,
         price_lock_upgrade_delta_enabled = p_upgrade_delta_enabled,
         returning_discount_pence = p_returning_discount_pence,
         returning_window_days = p_returning_window_days,
         eligible_sources = p_eligible_sources,
         updated_at = v_now,
         updated_by = v_uid
   where id = true;

  select pg_catalog.to_jsonb(c) into v_after
    from public.pricing_policy_config c
   where c.id = true;

  insert into public.pricing_audit_log (actor, scope, action, before_state, after_state, note)
  values (v_uid, 'lock_returning_policy', 'policy_updated', v_before, v_after, v_note);

  return v_after;
end;
$$;
-- privilege-reason: admin_save_pricing_policy AAL2-verified admins update price-lock and returning-user rules
revoke execute on function public.admin_save_pricing_policy(boolean, boolean, int, int, text[], text) from public, anon;
grant execute on function public.admin_save_pricing_policy(boolean, boolean, int, int, text[], text) to authenticated, service_role;

-- ── 8. Post-conditions (fail loudly if any RLS, grant, seed or view security invariant drifts) ──
do $$
declare
  t text;
  v_rls boolean;
  v_anon_definers int;
  v_single_rrp int;
  v_unlim_rrp int;
  v_cfg record;
begin
  foreach t in array array['pricing_tiers', 'pricing_tier_sales', 'pricing_policy_config', 'pricing_audit_log']
  loop
    select relrowsecurity into v_rls
      from pg_class
     where oid = ('public.' || t)::regclass;
    if v_rls is distinct from true then
      raise exception '0048 post-condition: RLS not enabled on public.%', t;
    end if;

    if has_table_privilege('anon', 'public.' || t, 'insert')
       or has_table_privilege('anon', 'public.' || t, 'update')
       or has_table_privilege('anon', 'public.' || t, 'delete')
       or has_table_privilege('anon', 'public.' || t, 'truncate')
       or has_table_privilege('anon', 'public.' || t, 'references')
       or has_table_privilege('anon', 'public.' || t, 'trigger') then
      raise exception '0048 post-condition: anon holds write privileges on public.%', t;
    end if;

    if has_table_privilege('authenticated', 'public.' || t, 'insert')
       or has_table_privilege('authenticated', 'public.' || t, 'update')
       or has_table_privilege('authenticated', 'public.' || t, 'delete')
       or has_table_privilege('authenticated', 'public.' || t, 'truncate')
       or has_table_privilege('authenticated', 'public.' || t, 'references')
       or has_table_privilege('authenticated', 'public.' || t, 'trigger') then
      raise exception '0048 post-condition: authenticated holds write privileges on public.%', t;
    end if;
  end loop;

  if has_table_privilege('anon', 'public.pricing_policy_config', 'select')
     or has_table_privilege('anon', 'public.pricing_audit_log', 'select') then
    raise exception '0048 post-condition: anon must not hold SELECT on policy/audit tables';
  end if;

  if not has_table_privilege('anon', 'public.pricing_tiers', 'select')
     or not has_table_privilege('anon', 'public.pricing_tier_sales', 'select')
     or not has_table_privilege('anon', 'public.public_pricing_offers', 'select') then
    raise exception '0048 post-condition: anon missing SELECT on public pricing read surface';
  end if;

  if has_table_privilege('anon', 'public.public_pricing_offers', 'insert')
     or has_table_privilege('anon', 'public.public_pricing_offers', 'update')
     or has_table_privilege('anon', 'public.public_pricing_offers', 'delete')
     or has_table_privilege('authenticated', 'public.public_pricing_offers', 'insert')
     or has_table_privilege('authenticated', 'public.public_pricing_offers', 'update')
     or has_table_privilege('authenticated', 'public.public_pricing_offers', 'delete') then
    raise exception '0048 post-condition: public_pricing_offers must be read-only';
  end if;

  if not exists (
    select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relname = 'public_pricing_offers'
       and c.relkind = 'v'
       and coalesce(c.reloptions, array[]::text[]) @> array['security_invoker=true']
  ) then
    raise exception '0048 post-condition: public_pricing_offers missing security_invoker=true';
  end if;

  select count(*) into v_anon_definers
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.prosecdef = true
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_anon_definers > 0 then
    raise exception '0048 post-condition: % definer function(s) executable by anon', v_anon_definers;
  end if;

  if has_function_privilege('anon', 'public.resolve_user_price(uuid, text, timestamptz)', 'execute')
     or has_function_privilege('authenticated', 'public.resolve_user_price(uuid, text, timestamptz)', 'execute')
     or not has_function_privilege('service_role', 'public.resolve_user_price(uuid, text, timestamptz)', 'execute') then
    raise exception '0048 post-condition: resolve_user_price ACL wrong';
  end if;

  if has_function_privilege('anon', 'public.grant_purchase_licence(uuid, text, int, text, text, text, text)', 'execute')
     or has_function_privilege('authenticated', 'public.grant_purchase_licence(uuid, text, int, text, text, text, text)', 'execute')
     or not has_function_privilege('service_role', 'public.grant_purchase_licence(uuid, text, int, text, text, text, text)', 'execute') then
    raise exception '0048 post-condition: grant_purchase_licence ACL wrong';
  end if;

  if has_function_privilege('anon', 'public.get_my_pricing_quote()', 'execute')
     or not has_function_privilege('authenticated', 'public.get_my_pricing_quote()', 'execute')
     or has_function_privilege('anon', 'public.admin_preview_user_pricing(uuid, timestamptz)', 'execute')
     or not has_function_privilege('authenticated', 'public.admin_preview_user_pricing(uuid, timestamptz)', 'execute')
     or has_function_privilege('anon', 'public.admin_save_base_rrps(int, int, text)', 'execute')
     or not has_function_privilege('authenticated', 'public.admin_save_base_rrps(int, int, text)', 'execute')
     or has_function_privilege('anon', 'public.admin_save_tier_sale(text, int, text, text, text)', 'execute')
     or not has_function_privilege('authenticated', 'public.admin_save_tier_sale(text, int, text, text, text)', 'execute')
     or has_function_privilege('anon', 'public.admin_end_tier_sale(text, text)', 'execute')
     or not has_function_privilege('authenticated', 'public.admin_end_tier_sale(text, text)', 'execute')
     or has_function_privilege('anon', 'public.admin_save_pricing_policy(boolean, boolean, int, int, text[], text)', 'execute')
     or not has_function_privilege('authenticated', 'public.admin_save_pricing_policy(boolean, boolean, int, int, text[], text)', 'execute') then
    raise exception '0048 post-condition: client/admin RPC ACL wrong';
  end if;

  if has_function_privilege('anon', 'public.reject_pricing_audit_mutation()', 'execute')
     or has_function_privilege('authenticated', 'public.reject_pricing_audit_mutation()', 'execute')
     or has_function_privilege('anon', 'public.reject_pricing_config_delete()', 'execute')
     or has_function_privilege('authenticated', 'public.reject_pricing_config_delete()', 'execute')
     or has_function_privilege('anon', 'public.sync_pricing_tier_to_product()', 'execute')
     or has_function_privilege('authenticated', 'public.sync_pricing_tier_to_product()', 'execute')
     or has_function_privilege('anon', 'public.audit_pricing_config_fallback()', 'execute')
     or has_function_privilege('authenticated', 'public.audit_pricing_config_fallback()', 'execute')
     or has_function_privilege('anon', 'public.pricing_floor_covers(timestamptz, timestamptz, int, timestamptz, timestamptz, int, int)', 'execute')
     or has_function_privilege('authenticated', 'public.pricing_floor_covers(timestamptz, timestamptz, int, timestamptz, timestamptz, int, int)', 'execute') then
    raise exception '0048 post-condition: internal helper/trigger function ACL wrong';
  end if;

  select rrp_pence into v_single_rrp from public.pricing_tiers where product_code = 'single_play_6mo';
  select rrp_pence into v_unlim_rrp from public.pricing_tiers where product_code = 'unlimited_6mo';
  if v_single_rrp <> 999 or v_unlim_rrp <> 1499 then
    raise exception '0048 post-condition: unexpected seeded RRPs (single=%, unlim=%)', v_single_rrp, v_unlim_rrp;
  end if;

  select * into v_cfg from public.pricing_policy_config where id = true;
  if not found
     or v_cfg.returning_discount_pence <> 200
     or v_cfg.returning_window_days <> 180
     or v_cfg.price_lock_grace_days <> 0
     or v_cfg.paid_only is distinct from true then
    raise exception '0048 post-condition: pricing_policy_config seed mismatch';
  end if;

  if to_regclass('public.licences_purchase_order_ref_uidx') is null then
    raise exception '0048 post-condition: licences_purchase_order_ref_uidx missing';
  end if;
end $$;
