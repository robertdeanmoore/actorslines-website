-- WIP #324 follow-up: allow voice-note-only requests to omit text detail fields.
-- APPLIED 2026-12-16; the gate note that follows is history. Gated step: Holly review + Robert sign-off, then Skills/applying-supabase-migration.
-- Idempotent: safe to run twice.

-- 1. Add voice_note_only flag to public.enhancement_requests
alter table public.enhancement_requests
  add column if not exists voice_note_only boolean not null default false;

-- 2. Drop existing CHECK constraints on goal, where_in_app, and how_it_works (named and unnamed)
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.enhancement_requests'::regclass
      and contype = 'c'
      and conname not in (
        'enhancement_requests_goal_len',
        'enhancement_requests_where_in_app_len',
        'enhancement_requests_how_it_works_len'
      )
      and (
        pg_get_constraintdef(oid) like '%char_length(goal)%'
        or pg_get_constraintdef(oid) like '%char_length(where_in_app)%'
        or pg_get_constraintdef(oid) like '%char_length(how_it_works)%'
      )
  loop
    execute format('alter table public.enhancement_requests drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.enhancement_requests
  drop constraint if exists enhancement_requests_goal_len,
  drop constraint if exists enhancement_requests_where_in_app_len,
  drop constraint if exists enhancement_requests_how_it_works_len,
  drop constraint if exists enhancement_requests_where_max,
  drop constraint if exists enhancement_requests_how_max;

-- 3. Recreate length CHECK constraints conditional on voice_note_only
--    title remains 5..80 (web) / 3..120 (app) via enhancement_requests_title_len.
alter table public.enhancement_requests
  add constraint enhancement_requests_goal_len check (
    (voice_note_only and (
      (source = 'web' and char_length(goal) between 0 and 2000)
      or (source = 'app' and char_length(goal) between 0 and 4000)
    ))
    or (not voice_note_only and (
      (source = 'web' and char_length(goal) between 30 and 2000)
      or (source = 'app' and char_length(goal) between 10 and 4000)
    ))
  ),
  add constraint enhancement_requests_where_in_app_len check (
    (voice_note_only and char_length(where_in_app) between 0 and 300)
    or (not voice_note_only and char_length(where_in_app) between 10 and 300)
  ),
  add constraint enhancement_requests_how_it_works_len check (
    (voice_note_only and char_length(how_it_works) between 0 and 2000)
    or (not voice_note_only and char_length(how_it_works) between 30 and 2000)
  );

-- Post-condition: verify column and constraints exist
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'enhancement_requests'
      and column_name = 'voice_note_only'
  ) then
    raise exception 'WIP #324 0051: enhancement_requests.voice_note_only missing';
  end if;
  if (
    select count(*) from pg_constraint
    where conrelid = 'public.enhancement_requests'::regclass
      and contype = 'c'
      and conname in (
        'enhancement_requests_goal_len',
        'enhancement_requests_where_in_app_len',
        'enhancement_requests_how_it_works_len'
      )
  ) <> 3 then
    raise exception 'WIP #324 0051: expected length constraints missing';
  end if;
end $$;
