-- WIP #255 P8.3: rules of migration 0057. Run by run_local.sh. Synthetic data only.
insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000009', 'review@example.invalid');
insert into public.profiles (id) values ('00000000-0000-4000-8000-000000000009') on conflict do nothing;
do $$
declare rid bigint;
begin
  insert into public.enhancement_requests (author_id, kind, title, goal, where_in_app, how_it_works, source)
  values ('00000000-0000-4000-8000-000000000009', 'script', 'It', 'Speaker names read as speech.', 'Android app',
          'Sent from the in-app report form (no further steps given).', 'app') returning id into rid;
  insert into public.script_reports (request_id, author_id, client_report_id, contract_version, consent_version,
    consent_use, consent_share, consent_at, page_count, state)
  values (rid, '00000000-0000-4000-8000-000000000009', '99999999-9999-4999-8999-999999999999', 1, 'script-report-1',
    true, true, now(), 1, 'received');
  update public.script_reports set reject_reasons = array['files_damaged'] where request_id = rid;
  update public.script_reports set purge_requested_at = now() where request_id = rid;
  update public.script_reports set purged_at = now() where request_id = rid;
  if not has_column_privilege('authenticated', 'public.script_reports', 'purged_at', 'select')
     or has_column_privilege('authenticated', 'public.script_reports', 'pending_outcome', 'select')
     or has_column_privilege('authenticated', 'public.script_reports', 'held_email', 'select')
     or has_column_privilege('authenticated', 'public.script_reports', 'purged_at', 'update') then
    raise exception '0057 grants wrong';
  end if;
end $$;
\echo script_review.sql: all checks passed
