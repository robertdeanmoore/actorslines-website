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

select pg_temp.check_is(public.script_waiting_bytes() = 100, 'waiting bytes');

-- clients: author sees own report row only, never files; nobody but the service role writes
set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001"}';
select pg_temp.check_is(count(*) = 1, 'author reads own report') from public.script_reports;
select pg_temp.check_is(count(*) = 0, 'author cannot read file rows') from public.script_report_files;
select pg_temp.refused('update public.script_reports set state = ''fixed''');
select pg_temp.refused('delete from public.script_reports');
select pg_temp.refused('select * from public.script_report_deletions');
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002"}';
select pg_temp.check_is(count(*) = 0, 'other member sees nothing') from public.script_reports;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000003","aal":"aal1"}';
select pg_temp.check_is(count(*) = 0, 'admin without second factor sees no files') from public.script_report_files;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000003","aal":"aal2"}';
select pg_temp.check_is(count(*) = 1, 'admin with second factor reads files') from public.script_report_files;
reset role;

-- account deletion leaves a deletion record and queues the files
delete from auth.users where id = '00000000-0000-4000-8000-000000000001';
select pg_temp.check_is(count(*) = 0, 'report rows gone') from public.script_reports;
select pg_temp.check_is(count(*) = 1, 'deletion record written') from public.script_report_deletions;
select pg_temp.check_is(count(*) = 1, 'file path queued') from public.script_file_deletions;
\echo script_reports.sql: all checks passed
