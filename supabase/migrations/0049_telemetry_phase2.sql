-- WIP #323: Actors Lines Telemetry Phase 2
--   * public.telemetry_device_settings: last-known/settled setting per (install_id, setting_key)
--   * public.semver_sort_key(text) + expression indexes for "From release X+" filtering
--   * public.upsert_device_settings(jsonb): atomic service_role upsert with occurred_at >= existing guard
--   * public.purge_usage_data(integer): extended to purge telemetry_device_settings > 12 months
--   * security_invoker = true admin RPCs: get_telemetry_versions, get_telemetry_summary, get_settled_settings

-- ── 1. Settled / last-known settings per device ───────────────────────────────
create table public.telemetry_device_settings (
  install_id    text not null check (char_length(install_id) <= 64),
  setting_key   text not null check (char_length(setting_key) <= 64),
  setting_value text not null check (char_length(setting_value) <= 64),
  app_version   text check (char_length(app_version) <= 32),
  occurred_at   timestamptz not null,
  updated_at    timestamptz not null default now(),
  primary key (install_id, setting_key)
);

create index telemetry_device_settings_updated_idx
  on public.telemetry_device_settings (updated_at);

create index telemetry_device_settings_kv_idx
  on public.telemetry_device_settings (setting_key, setting_value);

alter table public.telemetry_device_settings enable row level security;

revoke all on public.telemetry_device_settings from anon, public;
grant select on public.telemetry_device_settings to authenticated;

create policy telemetry_device_settings_admin_read
  on public.telemetry_device_settings
  for select
  using (public.is_admin());

-- ── 2. Semver sort key + expression indexes ───────────────────────────────────
create function public.semver_sort_key(v text)
returns int[]
language sql
immutable
strict
set search_path = ''
as $$
  select case
    when m is not null then array[m[1]::int, m[2]::int, m[3]::int]
    else null
  end
  from regexp_match(v, '^(\d+)\.(\d+)\.(\d+)') as m;
$$;

create index telemetry_events_semver_idx
  on public.telemetry_events (public.semver_sort_key(app_version));

create index telemetry_device_settings_semver_idx
  on public.telemetry_device_settings (public.semver_sort_key(app_version));

-- ── 3. Atomic service_role upsert with occurred_at guard ──────────────────────
create function public.upsert_device_settings(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n_upserted integer;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    return 0;
  end if;

  insert into public.telemetry_device_settings (
    install_id,
    setting_key,
    setting_value,
    app_version,
    occurred_at,
    updated_at
  )
  select
    r.install_id,
    r.setting_key,
    r.setting_value,
    r.app_version,
    r.occurred_at,
    now()
  from jsonb_to_recordset(p_rows) as r(
    install_id text,
    setting_key text,
    setting_value text,
    app_version text,
    occurred_at timestamptz
  )
  where r.install_id is not null
    and r.setting_key is not null
    and r.setting_value is not null
    and r.occurred_at is not null
  on conflict (install_id, setting_key) do update
    set setting_value = excluded.setting_value,
        app_version   = excluded.app_version,
        occurred_at   = excluded.occurred_at,
        updated_at    = now()
    where excluded.occurred_at >= public.telemetry_device_settings.occurred_at;

  get diagnostics n_upserted = row_count;
  return n_upserted;
end;
$$;

revoke execute on function public.upsert_device_settings(jsonb) from public, anon, authenticated;
grant execute on function public.upsert_device_settings(jsonb) to service_role;

-- ── 4. Extend 12-month retention purge to telemetry_device_settings ───────────
create or replace function public.purge_usage_data(p_batch integer default 5000)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  b integer := least(greatest(coalesce(p_batch, 5000), 1), 20000);
  cutoff timestamptz := now() - interval '12 months';
  n_events integer;
  n_reports integer;
  n_messages integer;
  n_devices integer;
  n_invites integer;
  n_device_settings integer;
begin
  delete from public.telemetry_events
   where id in (select id from public.telemetry_events where received_at < cutoff order by received_at limit b);
  get diagnostics n_events = row_count;

  delete from public.recognition_reports
   where id in (select id from public.recognition_reports where received_at < cutoff order by received_at limit b);
  get diagnostics n_reports = row_count;

  delete from public.request_messages
   where id in (
     select m.id from public.request_messages m
       join public.enhancement_requests r on r.id = m.request_id
      where r.closed_at is not null and r.closed_at < cutoff
      limit b);
  get diagnostics n_messages = row_count;

  delete from public.trusted_devices
   where id in (
     select id from public.trusted_devices
      where least(expires_at, coalesce(revoked_at, expires_at)) < now() - interval '30 days'
      limit b);
  get diagnostics n_devices = row_count;

  delete from public.invites
   where id in (
     select id from public.invites
      where least(expires_at, coalesce(accepted_at, expires_at)) < now() - interval '30 days'
      limit b);
  get diagnostics n_invites = row_count;

  delete from public.telemetry_device_settings
   where (install_id, setting_key) in (
     select install_id, setting_key
       from public.telemetry_device_settings
      where updated_at < cutoff
      order by updated_at
      limit b);
  get diagnostics n_device_settings = row_count;

  return jsonb_build_object(
    'batch', b,
    'telemetry_events', n_events,
    'recognition_reports', n_reports,
    'request_messages', n_messages,
    'trusted_devices', n_devices,
    'invites', n_invites,
    'telemetry_device_settings', n_device_settings
  );
end;
$$;

revoke execute on function public.purge_usage_data(integer) from public, anon, authenticated;
grant execute on function public.purge_usage_data(integer) to service_role;

-- ── 5. Security-invoker admin RPCs (is_admin() gated, zero raw install_ids) ───
create function public.get_telemetry_versions()
returns table (app_version text)
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct v.app_version
  from (
    select te.app_version
      from public.telemetry_events te
     where te.app_version is not null
       and public.is_admin()
    union
    select tds.app_version
      from public.telemetry_device_settings tds
     where tds.app_version is not null
       and public.is_admin()
  ) v
  order by public.semver_sort_key(v.app_version) desc nulls last, v.app_version desc;
$$;

revoke all on function public.get_telemetry_versions() from public, anon;
grant execute on function public.get_telemetry_versions() to authenticated;

create function public.get_telemetry_summary(
  p_min_version text default null,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with filtered as (
    select
      te.install_id,
      te.event_name,
      te.params,
      te.app_version,
      te.device_class,
      te.received_at
    from public.telemetry_events te
    where public.is_admin()
      and (p_min_version is null or public.semver_sort_key(te.app_version) >= public.semver_sort_key(p_min_version))
      and (p_from is null or te.received_at >= p_from)
      and (p_to is null or te.received_at <= p_to)
  ),
  ec as (
    select
      event_name,
      count(*)::bigint as total,
      count(distinct install_id)::bigint as installs,
      max(received_at) as last_seen
    from filtered
    group by event_name
  ),
  vc as (
    select
      event_name,
      coalesce(params ->> 'feature', params ->> 'key') as item,
      params ->> 'value' as value,
      count(*)::bigint as total,
      count(distinct install_id)::bigint as installs,
      (event_name = 'feature_used' and params ->> 'feature' = 'rehearsal') as is_legacy
    from filtered
    group by event_name, item, value, is_legacy
  ),
  ss as (
    select
      count(*) filter (where event_name = 'app_open')::bigint as app_opens,
      count(distinct install_id) filter (where event_name = 'app_open')::bigint as active_installs,
      count(*) filter (where event_name = 'session_end')::bigint as sessions,
      avg((params ->> 'duration_ms')::bigint)
        filter (where event_name = 'session_end' and params ? 'duration_ms' and (params ->> 'duration_ms') ~ '^\d+$') as avg_duration_ms,
      max((params ->> 'duration_ms')::bigint)
        filter (where event_name = 'session_end' and params ? 'duration_ms' and (params ->> 'duration_ms') ~ '^\d+$') as max_duration_ms
    from filtered
  ),
  vb as (
    select
      coalesce(app_version, 'Unknown') as app_version,
      count(distinct install_id)::bigint as installs,
      count(*)::bigint as events
    from filtered
    group by coalesce(app_version, 'Unknown')
    order by installs desc, events desc
    limit 12
  ),
  db as (
    select
      coalesce(device_class, 'Unknown') as device_class,
      count(distinct install_id)::bigint as installs,
      count(*)::bigint as events
    from filtered
    group by coalesce(device_class, 'Unknown')
    order by installs desc, events desc
    limit 12
  )
  select jsonb_build_object(
    'event_counts', coalesce((select jsonb_agg(row_to_json(ec)) from ec), '[]'::jsonb),
    'value_counts', coalesce((select jsonb_agg(row_to_json(vc)) from vc), '[]'::jsonb),
    'session_stats', (select row_to_json(ss) from ss),
    'version_breakdown', coalesce((select jsonb_agg(row_to_json(vb)) from vb), '[]'::jsonb),
    'device_breakdown', coalesce((select jsonb_agg(row_to_json(db)) from db), '[]'::jsonb)
  );
$$;

revoke all on function public.get_telemetry_summary(text, timestamptz, timestamptz) from public, anon;
grant execute on function public.get_telemetry_summary(text, timestamptz, timestamptz) to authenticated;

create function public.get_settled_settings(
  p_min_version text default null,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns table (
  setting_key text,
  setting_value text,
  installs bigint,
  total_devices bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with grouped as (
    select
      tds.setting_key,
      tds.setting_value,
      count(*)::bigint as installs
    from public.telemetry_device_settings tds
    where public.is_admin()
      and (p_min_version is null or public.semver_sort_key(tds.app_version) >= public.semver_sort_key(p_min_version))
      and (p_from is null or tds.updated_at >= p_from)
      and (p_to is null or tds.updated_at <= p_to)
    group by tds.setting_key, tds.setting_value
  )
  select
    g.setting_key,
    g.setting_value,
    g.installs,
    sum(g.installs) over (partition by g.setting_key)::bigint as total_devices
  from grouped g
  order by g.setting_key, g.installs desc, g.setting_value;
$$;

revoke all on function public.get_settled_settings(text, timestamptz, timestamptz) from public, anon;
grant execute on function public.get_settled_settings(text, timestamptz, timestamptz) to authenticated;
