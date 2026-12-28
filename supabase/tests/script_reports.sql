-- WIP #255 P8.2: rules of migration 0056, on a throwaway local Postgres. Run supabase/tests/run_local.sh.
-- Synthetic data only. Any failed check raises and stops psql (ON_ERROR_STOP).
create function pg_temp.refused(p_sql text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when check_violation or insufficient_privilege then return; end;
  raise exception 'NOT refused: %', p_sql;
end $$;
create function pg_temp.check_is(p_ok boolean, p_what text) returns void language plpgsql as $$
begin
  if p_ok is not true then raise exception 'check failed: %', p_what; end if;
end $$;

grant execute on function pg_temp.refused(text), pg_temp.check_is(boolean, text) to authenticated;
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000001', 'member@example.invalid'),
  ('00000000-0000-4000-8000-000000000002', 'other@example.invalid'),
  ('00000000-0000-4000-8000-000000000003', 'admin@example.invalid');
insert into public.profiles (id) select id from auth.users on conflict do nothing;
update public.profiles set role = 'admin' where id = '00000000-0000-4000-8000-000000000003';

insert into public.enhancement_requests (author_id, kind, title, goal, where_in_app, how_it_works, source, attachments_complete)
values ('00000000-0000-4000-8000-000000000001', 'script', 'It', 'Speaker names read as speech.', 'Android app',
        'Sent from the in-app report form (no further steps given).', 'app', false);
create temp view r as select id from public.enhancement_requests where kind = 'script';

insert into public.script_reports (request_id, author_id, client_report_id, contract_version, consent_version,
  consent_use, consent_share, consent_at, page_count)
select id, '00000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 1, 'script-report-1',
  true, true, now(), 1 from r;

-- both consent ticks are required
select pg_temp.refused('update public.script_reports set consent_share = false');
select pg_temp.refused('update public.script_reports set consent_use = false');

-- every other route is closed
select pg_temp.refused(format('insert into public.inlet_dispatches (request_id, kind, admin_prompt) values (%s, ''defect'', ''x'')', id)) from r;
select pg_temp.refused(format('insert into public.inlet_dispatches (request_id, kind, admin_prompt) values (%s, ''enhancement'', ''x'')', id)) from r;
select pg_temp.refused(format('insert into public.ai_reports (request_id, report_md, summary_draft) values (%s, ''x'', ''x'')', id)) from r;
select pg_temp.refused(format('insert into public.board_posts (request_id, summary) values (%s, ''x'')', id)) from r;
select pg_temp.refused(format('insert into public.plans (request_id, prompt) values (%s, ''x'')', id)) from r;
select pg_temp.refused(format('insert into public.request_attachments (request_id, owner_id, kind, declared_mime, declared_size, storage_path)
  values (%s, ''00000000-0000-4000-8000-000000000001'', ''audio'', ''audio/mp4'', 10, ''request/%s/11111111-1111-4111-8111-111111111111.m4a'')', id, id)) from r;
select pg_temp.refused('update public.enhancement_requests set status = ''ready_for_dev'' where kind = ''script''');
select pg_temp.refused('update public.enhancement_requests set status = ''published'' where kind = ''script''');
select pg_temp.refused('update public.enhancement_requests set status = ''planned'' where kind = ''script''');
select pg_temp.refused('update public.enhancement_requests set kind = ''support'' where kind = ''script''');

-- a normal request still works, and cannot be turned into a script report
insert into public.enhancement_requests (author_id, kind, title, goal, where_in_app, how_it_works, source)
values ('00000000-0000-4000-8000-000000000001', 'support', 'Crash on import', 'The app closed on import today.', 'Android app',
        'Sent from the in-app report form (no further steps given).', 'app');
select pg_temp.refused('update public.enhancement_requests set kind = ''script'' where kind = ''support''');
insert into public.inlet_dispatches (request_id, kind, admin_prompt)
  select id, 'defect', 'x' from public.enhancement_requests where kind = 'support';
select pg_temp.refused('update public.enhancement_requests set title = ''It'' where kind = ''support''');

-- delete_by: 180 days from receipt, pulled in to 90 days after closing
select pg_temp.check_is(delete_by = received_at + interval '180 days', 'delete_by open') from public.script_reports;
update public.script_reports set closed_at = received_at + interval '1 day';
select pg_temp.check_is(delete_by = received_at + interval '91 days', 'delete_by closed') from public.script_reports;
update public.script_reports set closed_at = received_at + interval '170 days';
select pg_temp.check_is(delete_by = received_at + interval '180 days', 'delete_by never past 180') from public.script_reports;

insert into public.script_report_pages (request_id, page_no) select id, 3 from r;
insert into public.script_report_files (request_id, role, page_no, mime, declared_size, storage_path)
select id, 'page', 3, 'image/jpeg', 100, 'script/' || id || '/22222222-2222-4222-8222-222222222222.jpg' from r;
select pg_temp.refused(format('insert into public.script_report_files (request_id, role, page_no, mime, declared_size, storage_path)
  values (%s, ''page'', 4, ''image/jpeg'', 6000000, ''script/%s/33333333-3333-4333-8333-333333333333.jpg'')', id, id)) from r;

-- the cap counts what is stored, not what was declared, and objects with no row
select pg_temp.check_is(total_bytes = 100 and user_bytes = 100, 'declared bytes')
  from public.script_load('00000000-0000-4000-8000-000000000001');
insert into storage.objects (bucket_id, name, metadata)
  select 'script-reports', storage_path, '{"size": 5000000}' from public.script_report_files;
insert into storage.objects (bucket_id, name, metadata)
  select 'script-reports', 'script/' || id || '/44444444-4444-4444-8444-444444444444.jpg', '{"size": 7}' from r;
select pg_temp.check_is(total_bytes = 5000007 and user_bytes = 5000007, 'actual bytes')
  from public.script_load('00000000-0000-4000-8000-000000000001');
select pg_temp.check_is(total_bytes = 5000007 and user_bytes = 0, 'other member bytes')
  from public.script_load('00000000-0000-4000-8000-000000000002');

-- a held outcome is not readable; the version shows only once the report is 'fixed'
update public.script_reports set pending_outcome = 'fixed', fixed_in_version = '4.12.0';
select pg_temp.check_is(released_version is null, 'version held') from public.script_reports;
set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001"}';
select pg_temp.refused('select pending_outcome from public.script_reports');
select pg_temp.refused('select fixed_in_version from public.script_reports');
select pg_temp.refused('select * from public.script_reports');
select pg_temp.check_is(state = 'uploading', 'named columns readable') from public.script_reports;
reset role;
update public.script_reports set state = 'fixed', pending_outcome = null;
select pg_temp.check_is(released_version = '4.12.0', 'version released') from public.script_reports;
update public.script_reports set state = 'uploading', fixed_in_version = null;

-- clients: author sees own report row only, never files; nobody but the service role writes
set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001"}';
select pg_temp.check_is(count(request_id) = 1, 'author reads own report') from public.script_reports;
select pg_temp.check_is(count(*) = 0, 'author cannot read file rows') from public.script_report_files;
select pg_temp.refused('update public.script_reports set state = ''fixed''');
select pg_temp.refused('delete from public.script_reports');
select pg_temp.refused('select * from public.script_report_deletions');
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002"}';
select pg_temp.check_is(count(request_id) = 0, 'other member sees nothing') from public.script_reports;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000003","aal":"aal1"}';
select pg_temp.check_is(count(*) = 0, 'admin without second factor sees no files') from public.script_report_files;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000003","aal":"aal2"}';
select pg_temp.check_is(count(*) = 1, 'admin with second factor reads files') from public.script_report_files;
reset role;

-- a script report's request, thread and notes need the second factor even while 0055 is unapplied
insert into public.request_messages (request_id, author_kind, author_id, body)
  select id, 'system', null, 'thread ' || kind from public.enhancement_requests;
insert into public.dev_notes (request_id, body) select id, 'note ' || kind from public.enhancement_requests;
create function pg_temp.sees(p_requests int, p_messages int, p_notes int, p_who text) returns void language plpgsql as $$
declare a int; b int; c int;
begin
  select count(*) into a from public.enhancement_requests where kind = 'script';
  select count(*) into b from public.request_messages where body = 'thread script';
  select count(*) into c from public.dev_notes where body = 'note script';
  if (a, b, c) <> (p_requests, p_messages, p_notes) then
    raise exception '% sees % request, % messages, % notes', p_who, a, b, c;
  end if;
end $$;
grant execute on function pg_temp.sees(int, int, int, text) to authenticated;
-- rows changed by a write made as the current role
create function pg_temp.changed(p_sql text) returns int language plpgsql as $$
declare n int;
begin
  execute p_sql; get diagnostics n = row_count; return n;
end $$;
grant execute on function pg_temp.changed(text) to authenticated;

select set_config('wip255.script_id', id::text, false) from r;
-- 0055 also hides ordinary requests from a password-only admin; without it they stay as they were
select set_config('wip255.aal1_support', case when qual like '%is_admin_aal2%' then '0' else '1' end, false)
  from pg_policies where schemaname = 'public' and tablename = 'enhancement_requests' and policyname = 'requests_select';
set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000003","aal":"aal1"}';
select pg_temp.sees(0, 0, 0, 'password-only admin');
select pg_temp.check_is(pg_temp.changed('update public.enhancement_requests set goal = ''changed by aal1'' where kind = ''script''') = 0, 'aal1 update');
select pg_temp.check_is(pg_temp.changed('delete from public.enhancement_requests where kind = ''script''') = 0, 'aal1 delete');
select pg_temp.refused(format('insert into public.request_messages (request_id, author_kind, author_id, body)
  values (%s, ''admin'', ''00000000-0000-4000-8000-000000000003'', ''reply'')', current_setting('wip255.script_id')));
select pg_temp.check_is(count(*) = current_setting('wip255.aal1_support')::int, 'aal1 support request') from public.enhancement_requests where kind = 'support';
select pg_temp.check_is(count(*) = current_setting('wip255.aal1_support')::int, 'aal1 support thread') from public.request_messages where body = 'thread support';
select pg_temp.check_is(count(*) = current_setting('wip255.aal1_support')::int, 'aal1 support note') from public.dev_notes where body = 'note support';
select pg_temp.check_is(pg_temp.changed('insert into public.request_messages (request_id, author_kind, author_id, body)
  select id, ''admin'', ''00000000-0000-4000-8000-000000000003'', ''support reply'' from public.enhancement_requests where kind = ''support''') = current_setting('wip255.aal1_support')::int, 'aal1 support reply');

set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000003","aal":"aal2"}';
select pg_temp.sees(1, 1, 1, 'aal2 admin');
select pg_temp.check_is(pg_temp.changed('update public.enhancement_requests set goal = goal where kind = ''script''') = 1, 'aal2 update');
select pg_temp.check_is(pg_temp.changed('insert into public.request_messages (request_id, author_kind, author_id, body)
  select id, ''admin'', ''00000000-0000-4000-8000-000000000003'', ''admin reply'' from public.enhancement_requests where kind = ''script''') = 1, 'aal2 reply');

set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001"}';
select pg_temp.sees(1, 1, 0, 'author');
select pg_temp.check_is(pg_temp.changed('insert into public.request_messages (request_id, author_kind, author_id, body)
  select id, ''user'', ''00000000-0000-4000-8000-000000000001'', ''my reply'' from public.enhancement_requests where kind = ''script''') = 1, 'author reply');
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002"}';
select pg_temp.sees(0, 0, 0, 'other member');
reset role;

-- at most 2 unfinished and 3 waiting reports per member
create function pg_temp.add_report(p_n int) returns void language plpgsql as $$
declare rid bigint;
begin
  insert into public.enhancement_requests (author_id, kind, title, goal, where_in_app, how_it_works, source)
  values ('00000000-0000-4000-8000-000000000001', 'script', 'It', 'Speaker names read as speech.', 'Android app',
          'Sent from the in-app report form (no further steps given).', 'app') returning id into rid;
  insert into public.script_reports (request_id, author_id, client_report_id, contract_version, consent_version,
    consent_use, consent_share, consent_at, page_count)
  values (rid, '00000000-0000-4000-8000-000000000001', ('55555555-5555-4555-8555-55555555555' || p_n)::uuid, 1,
    'script-report-1', true, true, now(), 1);
end $$;
select pg_temp.add_report(1);
do $$ begin
  begin perform pg_temp.add_report(2); exception when sqlstate 'SR001' then return; end;
  raise exception 'a third unfinished report was accepted';
end $$;
update public.script_reports set state = 'received';
select pg_temp.add_report(3);
update public.script_reports set state = 'received';
do $$ begin
  begin perform pg_temp.add_report(4); exception when sqlstate 'SR001' then return; end;
  raise exception 'a fourth waiting report was accepted';
end $$;
delete from public.enhancement_requests where id in
  (select request_id from public.script_reports where client_report_id::text like '5555%');
delete from public.script_report_deletions;

-- account deletion leaves a deletion record and queues the files
delete from auth.users where id = '00000000-0000-4000-8000-000000000001';
select pg_temp.check_is(count(*) = 0, 'report rows gone') from public.script_reports;
select pg_temp.check_is(count(*) = 1, 'deletion record written') from public.script_report_deletions;
select pg_temp.check_is(count(*) = 1, 'file path queued') from public.script_file_deletions;
-- 0058: a purge can only be answered if it was asked for.
do $$
begin
  if not has_column_privilege('authenticated', 'public.script_reports', 'purge_requested_at', 'select') then
    raise exception 'check failed: purge_requested_at not readable';
  end if;
  if has_column_privilege('authenticated', 'public.script_reports', 'nas_refusal', 'select') then
    raise exception 'check failed: nas_refusal must not be readable by clients';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'script_reports_purged_was_asked') then
    raise exception 'check failed: purge constraint missing';
  end if;
end $$;
\echo script_reports.sql: all checks passed
-- 0058: a purge can only be answered if it was asked for.
do $$
begin
  if not has_column_privilege('authenticated', 'public.script_reports', 'purge_requested_at', 'select') then
    raise exception 'check failed: purge_requested_at not readable';
  end if;
  if has_column_privilege('authenticated', 'public.script_reports', 'nas_refusal', 'select') then
    raise exception 'check failed: nas_refusal must not be readable by clients';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'script_reports_purged_was_asked') then
    raise exception 'check failed: purge constraint missing';
  end if;
end $$;
