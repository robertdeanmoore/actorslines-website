-- WIP #272 Slice 1: 1-to-many private admin intake dispatches (`public.inlet_dispatches`).
-- APPLIED 2026-12-01; the gate note that follows is history. Gated step: Holly review (RLS, grants, isolation) + Robert sign-off,
-- then the gated migration runner (Skills/applying-supabase-migration).
--
-- Security model (03-holly-security-intake.md):
--   * Separate admin-only table; NEVER add admin_prompt or linked_refs to
--     public.enhancement_requests or public.board_posts / public.board_posts_with_stats.
--   * RLS enabled with single admin policy (`public.is_admin()`). Submitters and anon have zero access.
--   * All privileges revoked from public, anon, authenticated; only select/insert/update granted
--     to authenticated (gated by `public.is_admin()`). Service role retains full access for `inlet`.
--   * Idempotent: safe to run twice.

create table if not exists public.inlet_dispatches (
  submission_id uuid primary key default gen_random_uuid(),
  request_id bigint not null references public.enhancement_requests (id) on delete cascade,
  kind text not null check (kind in ('defect', 'enhancement')),
  admin_prompt text not null check (char_length(btrim(admin_prompt)) > 0 and char_length(admin_prompt) <= 8000),
  payload_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(payload_snapshot) = 'object'),
  status text not null default 'pending' check (status in ('pending', 'acked', 'ingested', 'failed')),
  acked_at timestamptz,
  linked_refs text[] not null default '{}'::text[] check (coalesce(array_length(linked_refs, 1), 0) <= 20),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists inlet_dispatches_request_created_idx
  on public.inlet_dispatches (request_id, created_at desc);

create index if not exists inlet_dispatches_status_created_idx
  on public.inlet_dispatches (status, created_at asc);

alter table public.inlet_dispatches enable row level security;

revoke all on table public.inlet_dispatches from public, anon, authenticated;
grant select, insert, update on table public.inlet_dispatches to authenticated;

drop policy if exists inlet_dispatches_admin on public.inlet_dispatches;
create policy inlet_dispatches_admin
  on public.inlet_dispatches
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

do $$
declare
  v_rls boolean;
begin
  if to_regclass('public.inlet_dispatches') is null then
    raise exception '0044 post-condition: table public.inlet_dispatches missing';
  end if;

  select relrowsecurity into v_rls
    from pg_class
   where oid = 'public.inlet_dispatches'::regclass;
  if v_rls is distinct from true then
    raise exception '0044 post-condition: RLS not enabled on public.inlet_dispatches';
  end if;

  if has_table_privilege('anon', 'public.inlet_dispatches', 'select')
     or has_table_privilege('anon', 'public.inlet_dispatches', 'insert')
     or has_table_privilege('anon', 'public.inlet_dispatches', 'update')
     or has_table_privilege('anon', 'public.inlet_dispatches', 'delete')
     or has_table_privilege('anon', 'public.inlet_dispatches', 'truncate')
     or has_table_privilege('anon', 'public.inlet_dispatches', 'references')
     or has_table_privilege('anon', 'public.inlet_dispatches', 'trigger') then
    raise exception '0044 post-condition: anon holds privileges on public.inlet_dispatches';
  end if;

  if has_table_privilege('authenticated', 'public.inlet_dispatches', 'delete')
     or has_table_privilege('authenticated', 'public.inlet_dispatches', 'truncate')
     or has_table_privilege('authenticated', 'public.inlet_dispatches', 'references')
     or has_table_privilege('authenticated', 'public.inlet_dispatches', 'trigger') then
    raise exception '0044 post-condition: authenticated holds excess privileges on public.inlet_dispatches';
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'enhancement_requests'
       and column_name in ('admin_prompt', 'linked_refs')
  ) then
    raise exception '0044 post-condition: enhancement_requests must never have admin_prompt or linked_refs';
  end if;
end $$;
