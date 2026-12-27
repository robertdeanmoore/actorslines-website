-- WIP #255 P8.2: script problem reports (third request kind, 'script').
-- NOT YET APPLIED. Gated step: Holly review + Robert data-risk sign-off, then Skills/applying-supabase-migration.
-- Additive and idempotent. No existing row is changed. Numbered 0056: 0053 to 0055 belong to WIP #321.
-- Rules here are the last line of defence: whatever the website or a function does, a script report can never
-- take a support or enhancement route (no dispatch, no AI report, no board post, no ready_for_dev).

-- Same definition as 0055, so this file applies before or after it.
create or replace function public.is_admin_aal2()
returns boolean language sql stable set search_path = '' as $$
  select public.is_admin() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;
revoke execute on function public.is_admin_aal2() from public, anon;
grant execute on function public.is_admin_aal2() to authenticated, service_role;

-- 1. The request row ---------------------------------------------------------
alter table public.enhancement_requests drop constraint if exists enhancement_requests_kind_check;
alter table public.enhancement_requests
  add constraint enhancement_requests_kind_check check (kind in ('enhancement', 'support', 'script'));

-- A script title may be short (a play called "It"). Other kinds keep their limits exactly.
alter table public.enhancement_requests drop constraint if exists enhancement_requests_title_len;
alter table public.enhancement_requests
  add constraint enhancement_requests_title_len check (
    (kind = 'script' and char_length(title) between 1 and 120)
    or (kind <> 'script' and source = 'web' and char_length(title) between 5 and 80)
    or (kind <> 'script' and source = 'app' and char_length(title) between 3 and 120)
  );

create or replace function public.guard_script_request()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.kind is distinct from new.kind and (old.kind = 'script' or new.kind = 'script') then
    raise exception 'script_report: the kind cannot be changed' using errcode = '23514';
  end if;
  if new.kind = 'script' then
    if new.source <> 'app' or new.voice_note_only then
      raise exception 'script_report: app reports only, no voice note' using errcode = '23514';
    end if;
    if new.status::text not in ('submitted', 'closed') then
      raise exception 'script_report: status % is not allowed', new.status using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists enhancement_requests_guard_script on public.enhancement_requests;
create trigger enhancement_requests_guard_script
  before insert or update on public.enhancement_requests
  for each row execute function public.guard_script_request();

-- No dispatch, AI report, board post, plan, image or audio row may point at a script report.
create or replace function public.refuse_script_child()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.enhancement_requests r where r.id = new.request_id and r.kind = 'script') then
    raise exception 'script_report: not allowed in %', tg_table_name using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.refuse_script_child() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['inlet_dispatches', 'ai_reports', 'board_posts', 'plans', 'request_attachments'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_refuse_script', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.refuse_script_child()',
      t || '_refuse_script', t);
  end loop;
end $$;

-- 2. Tables ------------------------------------------------------------------
create table if not exists public.script_reports (
  request_id bigint primary key references public.enhancement_requests (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  client_report_id uuid not null,
  contract_version integer not null check (contract_version = 1),
  edition text check (edition is null or char_length(edition) <= 120),
  consent_version text not null check (consent_version in ('script-report-1')),
  consent_use boolean not null check (consent_use),
  consent_share boolean not null check (consent_share),
  consent_at timestamptz not null,
  state text not null default 'uploading' check (state in (
    'uploading', 'received', 'looking', 'scan_redo', 'fixed', 'cannot_support', 'withdrawn', 'closed_no_fix')),
  pending_outcome text check (pending_outcome is null or pending_outcome in ('scan_redo', 'fixed', 'cannot_support')),
  fixed_in_version text check (fixed_in_version is null or char_length(fixed_in_version) <= 40),
  -- What the member may read: the version, only once the outcome is 'fixed' (set by trigger).
  released_version text,
  reject_reasons text[] not null default '{}' check (reject_reasons <@ array[
    'dark', 'off_glass', 'blur', 'skew', 'personal_details', 'handwritten',
    'two_speakers', 'screenplay', 'alphabet', 'not_a_script', 'other']),
  email_received text not null default 'none' check (email_received in ('none', 'sent', 'failed')),
  email_outcome text not null default 'none' check (email_outcome in ('none', 'held', 'sent', 'failed')),
  page_count integer not null check (page_count between 1 and 10),
  flag_count integer not null default 0 check (flag_count >= 0),
  worst_page integer,
  received_at timestamptz not null default now(),
  handoff_at timestamptz,
  nas_received_at timestamptz,
  closed_at timestamptz,
  delete_by timestamptz not null default now() + interval '180 days',
  unique (author_id, client_report_id)
);

create table if not exists public.script_report_pages (
  request_id bigint not null references public.script_reports (request_id) on delete cascade,
  page_no integer not null check (page_no between 1 and 100000),
  printed_page text check (printed_page is null or char_length(printed_page) <= 12),
  page_checks jsonb not null default '{}'::jsonb check (jsonb_typeof(page_checks) = 'object'),
  primary key (request_id, page_no)
);

create table if not exists public.script_report_files (
  id bigint generated always as identity primary key,
  request_id bigint not null references public.script_reports (request_id) on delete cascade,
  role text not null check (role in ('page', 'preview', 'bundle')),
  page_no integer,
  mime text not null,
  declared_size integer not null check (declared_size > 0),
  storage_path text not null unique check (
    storage_path ~ '^script/[0-9]+/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|json)$'),
  status text not null default 'pending' check (status in ('pending', 'confirmed')),
  created_at timestamptz not null default now(),
  constraint script_report_files_shape check (
    (role = 'page' and mime = 'image/jpeg' and page_no is not null and declared_size <= 5242880)
    or (role = 'preview' and mime = 'image/jpeg' and page_no is not null and declared_size <= 204800)
    or (role = 'bundle' and mime = 'application/json' and page_no is null and declared_size <= 2097152))
);
create unique index if not exists script_report_files_one_idx
  on public.script_report_files (request_id, role, (coalesce(page_no, 0)));

-- Storage paths waiting for removal (rows already gone). No personal data.
create table if not exists public.script_file_deletions (
  storage_path text primary key,
  queued_at timestamptz not null default now()
);
-- C6: proof for the NAS that a report is gone, even after the account is. Number and time only; 12 months.
create table if not exists public.script_report_deletions (
  request_id bigint primary key,
  deleted_at timestamptz not null default now()
);
create table if not exists public.script_report_settings (
  id boolean primary key default true check (id),
  intake_open boolean not null default false
);
insert into public.script_report_settings (id) values (true) on conflict (id) do nothing;

-- 3. Triggers ----------------------------------------------------------------
-- delete_by: 180 days after receipt, or 90 days after closing, whichever is sooner.
create or replace function public.script_report_delete_by()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.released_version := case when new.state = 'fixed' then new.fixed_in_version end;
  new.delete_by := least(new.received_at + interval '180 days',
                         coalesce(new.closed_at + interval '90 days', new.received_at + interval '180 days'));
  return new;
end;
$$;
drop trigger if exists script_reports_delete_by on public.script_reports;
create trigger script_reports_delete_by before insert or update on public.script_reports
  for each row execute function public.script_report_delete_by();

create or replace function public.queue_script_file_deletion()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.script_file_deletions (storage_path) values (old.storage_path)
  on conflict (storage_path) do nothing;
  return old;
end;
$$;
revoke execute on function public.queue_script_file_deletion() from public, anon, authenticated;
drop trigger if exists script_report_files_queue_deletion on public.script_report_files;
create trigger script_report_files_queue_deletion before delete on public.script_report_files
  for each row execute function public.queue_script_file_deletion();

-- Fires for every delete path, including the account-deletion cascade.
create or replace function public.record_script_report_deletion()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.kind = 'script' then
    insert into public.script_report_deletions (request_id) values (old.id)
    on conflict (request_id) do nothing;
  end if;
  return old;
end;
$$;
revoke execute on function public.record_script_report_deletion() from public, anon, authenticated;
drop trigger if exists enhancement_requests_record_script_deletion on public.enhancement_requests;
create trigger enhancement_requests_record_script_deletion after delete on public.enhancement_requests
  for each row execute function public.record_script_report_deletion();

-- One member may not fill the website: at most 3 reports whose files may still be here, 2 of them unfinished.
-- A trigger under a per-member lock, so parallel submits cannot slip past a count made earlier.
create or replace function public.guard_script_report_cap()
returns trigger language plpgsql security definer set search_path = '' as $$
declare unfinished integer; waiting integer;
begin
  perform pg_advisory_xact_lock(hashtext('script_report:' || new.author_id::text));
  select count(*) filter (where state = 'uploading'), count(*) into unfinished, waiting
    from public.script_reports
   where author_id = new.author_id and state in ('uploading', 'received')
     and client_report_id <> new.client_report_id;
  if unfinished >= 2 or waiting >= 3 then
    raise exception 'script_report: too many reports waiting' using errcode = 'SR001';
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_script_report_cap() from public, anon, authenticated;
drop trigger if exists script_reports_cap on public.script_reports;
create trigger script_reports_cap before insert on public.script_reports
  for each row execute function public.guard_script_report_cap();

-- Bytes waiting on the website, in total and for one member. Real stored sizes are counted, not only what
-- the phone declared, and objects with no row (a late upload after a delete) are counted too.
create or replace function public.script_load(p_author uuid)
returns table (total_bytes bigint, user_bytes bigint)
language sql stable security definer set search_path = '' as $$
  with items as (
    select coalesce(f.request_id,
             case when o.name ~ '^script/[0-9]{1,18}/' then split_part(o.name, '/', 2)::bigint end) as rid,
           greatest(coalesce(f.declared_size, 0)::bigint, coalesce((o.metadata ->> 'size')::bigint, 0)) as bytes
      from public.script_report_files f
      full outer join (select name, metadata from storage.objects where bucket_id = 'script-reports') o
        on o.name = f.storage_path
  )
  select coalesce(sum(i.bytes), 0)::bigint,
         coalesce(sum(i.bytes) filter (where r.author_id = p_author), 0)::bigint
    from items i left join public.script_reports r on r.request_id = i.rid;
$$;
revoke execute on function public.script_load(uuid) from public, anon, authenticated;
grant execute on function public.script_load(uuid) to service_role;

-- 4. Access: clients read only; every write is the service role in an edge function. -------------
do $$
declare t text;
begin
  foreach t in array array['script_reports', 'script_report_pages', 'script_report_files',
                           'script_file_deletions', 'script_report_deletions', 'script_report_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
grant select on public.script_report_pages, public.script_report_files, public.script_report_settings to authenticated;
-- Column grant: an outcome Robert has not sent yet (pending_outcome, fixed_in_version) is not readable by a
-- client. Clients must name their columns; `select *` is refused. Admin screens read held values via a function.
grant select (request_id, author_id, client_report_id, contract_version, edition, consent_version, consent_use,
  consent_share, consent_at, state, released_version, reject_reasons, email_received, email_outcome, page_count,
  flag_count, worst_page, received_at, handoff_at, nas_received_at, closed_at, delete_by)
  on public.script_reports to authenticated;

drop policy if exists script_reports_read on public.script_reports;
create policy script_reports_read on public.script_reports for select to authenticated
  using (author_id = auth.uid() or public.is_admin_aal2());

drop policy if exists requests_script_aal2 on public.enhancement_requests;
create policy requests_script_aal2 on public.enhancement_requests
  as restrictive for all to authenticated
  using (kind <> 'script' or author_id = auth.uid() or public.is_admin_aal2());
drop policy if exists messages_script_aal2 on public.request_messages;
create policy messages_script_aal2 on public.request_messages
  as restrictive for all to authenticated
  using (exists (select 1 from public.enhancement_requests r where r.id = request_id));
drop policy if exists dev_notes_script_aal2 on public.dev_notes;
create policy dev_notes_script_aal2 on public.dev_notes
  as restrictive for all to authenticated
  using (exists (select 1 from public.enhancement_requests r where r.id = request_id));

drop policy if exists script_report_pages_admin_read on public.script_report_pages;
create policy script_report_pages_admin_read on public.script_report_pages for select to authenticated
  using (public.is_admin_aal2());
drop policy if exists script_report_files_admin_read on public.script_report_files;
create policy script_report_files_admin_read on public.script_report_files for select to authenticated
  using (public.is_admin_aal2());
drop policy if exists script_report_settings_admin_read on public.script_report_settings;
create policy script_report_settings_admin_read on public.script_report_settings for select to authenticated
  using (public.is_admin_aal2());

-- Private bucket. No insert, update or delete policy: uploads use signed URLs made by the service role.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('script-reports', 'script-reports', false, 5242880, array['image/jpeg', 'application/json'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists script_reports_admin_read on storage.objects;
create policy script_reports_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'script-reports' and public.is_admin_aal2());

do $$
declare t text;
begin
  if not exists (select 1 from storage.buckets where id = 'script-reports' and public = false) then
    raise exception '0056 post-condition: bucket script-reports missing or public';
  end if;
  if has_column_privilege('authenticated', 'public.script_reports', 'pending_outcome', 'select')
     or has_column_privilege('authenticated', 'public.script_reports', 'fixed_in_version', 'select')
     or has_table_privilege('authenticated', 'public.script_reports', 'select') then
    raise exception '0056 post-condition: held outcome readable by clients';
  end if;
  foreach t in array array['public.script_reports', 'public.script_report_pages', 'public.script_report_files',
                           'public.script_file_deletions', 'public.script_report_deletions', 'public.script_report_settings'] loop
    if has_table_privilege('anon', t, 'select') or has_table_privilege('anon', t, 'insert')
       or has_table_privilege('authenticated', t, 'insert') or has_table_privilege('authenticated', t, 'update')
       or has_table_privilege('authenticated', t, 'delete') then
      raise exception '0056 post-condition: grants wrong on %', t;
    end if;
    if not (select relrowsecurity from pg_class where oid = t::regclass) then
      raise exception '0056 post-condition: RLS off on %', t;
    end if;
  end loop;
end $$;
