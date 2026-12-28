-- WIP #321 DEF602: an admin can correct the details an applicant supplied, with an audit trail.
-- Gated step: Holly review (PII, new write path) + Robert's named go. Additive: no existing row changes on apply.
-- Take the beta_applications JSON export before the first real edit (Holly triage, condition 6).
-- Order: apply this BEFORE deploying beta-decide.
--
-- The browser gets no new write grant. The only write path is the beta-decide function (admin at aal2),
-- which calls beta_edit_application with the service role. The update and its audit rows are one transaction.
-- Retention: history rows hold applicant details, so they are deleted with the application (on delete cascade:
-- purge_beta_data and account deletion both remove them).

create table if not exists public.beta_application_edits (
  id bigint generated always as identity primary key,
  application_id bigint not null references public.beta_applications (id) on delete cascade,
  edited_at timestamptz not null default now(),
  edited_by uuid references auth.users (id) on delete set null,
  field text not null check (field in
    ('name', 'reason', 'email', 'google_email', 'town', 'actor_type', 'in_company', 'company_name')),
  old_value text,
  new_value text
);
create index if not exists beta_application_edits_app_idx
  on public.beta_application_edits (application_id, edited_at desc);

alter table public.beta_application_edits enable row level security;
revoke all on public.beta_application_edits from public, anon, authenticated;
grant select on public.beta_application_edits to authenticated;   -- the policy below limits it to admins at aal2
drop policy if exists beta_application_edits_admin_read on public.beta_application_edits;
create policy beta_application_edits_admin_read on public.beta_application_edits
  for select to authenticated
  using (public.is_admin() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');

-- Applies the supplied fields only. Returns {"result": "ok" | "unchanged" | "not_found" | "forbidden" | "duplicate",
-- "changed": [...], "invite_reset": bool, "group_reset": bool}. Table checks still apply (a bad value raises).
create or replace function public.beta_edit_application(p_id bigint, p_admin uuid, p_changes jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.beta_applications%rowtype;
  n public.beta_applications%rowtype;
  v_key text;
  v_old jsonb;
  v_new jsonb;
  v_changed text[] := '{}';
  v_invite_reset boolean := false;
  v_group_reset boolean := false;
begin
  -- Defence in depth: the edge function already checked, but a bad p_admin must not be recorded as the editor.
  if p_admin is null or not exists (select 1 from public.profiles where id = p_admin and role = 'admin') then
    return jsonb_build_object('result', 'forbidden');
  end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'object' then
    raise exception 'changes must be an object' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_changes) loop
    if v_key not in ('name', 'reason', 'email', 'google_email', 'town', 'actor_type', 'in_company', 'company_name') then
      raise exception 'field not editable' using errcode = '22023';
    end if;
  end loop;

  select * into a from public.beta_applications where id = p_id for update;
  if not found then return jsonb_build_object('result', 'not_found'); end if;

  n := a;
  if p_changes ? 'name'         then n.name         := p_changes ->> 'name'; end if;
  if p_changes ? 'reason'       then n.reason       := p_changes ->> 'reason'; end if;
  if p_changes ? 'email'        then n.email        := lower(p_changes ->> 'email'); end if;
  if p_changes ? 'google_email' then n.google_email := lower(p_changes ->> 'google_email'); end if;
  if p_changes ? 'town'         then n.town         := p_changes ->> 'town'; end if;
  if p_changes ? 'actor_type'   then n.actor_type   := p_changes ->> 'actor_type'; end if;
  if p_changes ? 'in_company'   then n.in_company   := (p_changes ->> 'in_company')::boolean; end if;
  if p_changes ? 'company_name' then n.company_name := p_changes ->> 'company_name'; end if;
  if n.in_company is false then n.company_name := null; end if;

  -- Answered here, not by the unique index, so the address is not quoted in the database error log. A race still
  -- hits beta_applications_live_email_idx (23505) and rolls everything back.
  if n.email <> a.email and a.status in ('pending', 'approved') and exists (
    select 1 from public.beta_applications b
     where b.email = n.email and b.status in ('pending', 'approved') and b.id <> p_id) then
    return jsonb_build_object('result', 'duplicate');
  end if;

  -- One audit row per field that really changes, compared on the row as it will be stored.
  v_old := to_jsonb(a);
  v_new := to_jsonb(n);
  foreach v_key in array array['name', 'reason', 'email', 'google_email', 'town', 'actor_type', 'in_company', 'company_name'] loop
    if (v_old ->> v_key) is distinct from (v_new ->> v_key) then
      v_changed := v_changed || v_key;
      insert into public.beta_application_edits (application_id, edited_by, field, old_value, new_value)
      values (p_id, p_admin, v_key, v_old ->> v_key, v_new ->> v_key);
    end if;
  end loop;
  if cardinality(v_changed) = 0 then return jsonb_build_object('result', 'unchanged'); end if;

  if 'email' = any (v_changed) then
    n.existing_user := exists (select 1 from public.profiles where email = n.email);
    -- No account yet: an open invite carries the old address, and the licence is matched on the address.
    -- Close it and clear the sent marks so Accept (replay) or Resend invite goes to the new address.
    if a.user_id is null then
      update public.invites set expires_at = now()
       where email = a.email and accepted_at is null and expires_at > now();
      v_invite_reset := a.invite_sent_at is not null;
      n.invite_sent_at := null;
      n.invite_expires_at := null;
      if a.status = 'approved' then n.decision_email_sent_at := null; end if;
    end if;
  end if;
  -- The Google Group membership and its email belong to the old Google address: both must be done again.
  if 'google_email' = any (v_changed) and (a.group_added or a.group_email_sent_at is not null) then
    v_group_reset := true;
    n.group_added := false;
    n.group_email_sent_at := null;
  end if;

  update public.beta_applications set
    name = n.name, reason = n.reason, email = n.email, google_email = n.google_email, town = n.town,
    actor_type = n.actor_type, in_company = n.in_company, company_name = n.company_name,
    existing_user = n.existing_user, invite_sent_at = n.invite_sent_at, invite_expires_at = n.invite_expires_at,
    decision_email_sent_at = n.decision_email_sent_at, group_added = n.group_added,
    group_email_sent_at = n.group_email_sent_at
  where id = p_id;

  return jsonb_build_object('result', 'ok', 'changed', to_jsonb(v_changed),
    'invite_reset', v_invite_reset, 'group_reset', v_group_reset);
end $$;

revoke execute on function public.beta_edit_application(bigint, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.beta_edit_application(bigint, uuid, jsonb) to service_role;

do $$
begin
  if has_function_privilege('anon', 'public.beta_edit_application(bigint, uuid, jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.beta_edit_application(bigint, uuid, jsonb)', 'execute')
     or not has_function_privilege('service_role', 'public.beta_edit_application(bigint, uuid, jsonb)', 'execute')
     or has_table_privilege('anon', 'public.beta_application_edits', 'select')
     or has_table_privilege('authenticated', 'public.beta_application_edits', 'insert')
     or has_table_privilege('authenticated', 'public.beta_application_edits', 'update')
     or has_table_privilege('authenticated', 'public.beta_application_edits', 'delete') then
    raise exception '0054 post-condition: beta edit ACL wrong - aborted';
  end if;
end $$;
