-- WIP #321 (XREV F1, widened by Robert 2026-12-22): every admin page needs the authenticator code, on the server too.
-- Before this, a password-only admin session could read applicants, invites, licences and requests, grant a licence
-- or mint a code by calling the API directly. Same rule as 0043, 0047, 0048 and 0052.
-- Gated step: Holly review (RLS, SECURITY DEFINER) + Robert's named go. No row changes.
--
-- LOCKOUT RISK: there are no recovery codes. Apply this LAST, in this order:
--   1. website live (RequireAdmin asks for the code), 2. Robert passes the code step on an /admin page,
--   3. 0053, 0054 and the edge functions, 4. this file.
-- Lost authenticator afterwards: delete the factor in the Supabase dashboard, enrol again on /profile.
--
-- is_admin() itself is NOT changed: these stay on role only, by design:
--   profiles_update_own (own display name on /profile), comments_* (moderation on the member board, not an admin
--   page), products_read_active_or_admin (catalogue labels, not sensitive).
-- Service-role callers (edge functions, NAS workers) bypass RLS and are unaffected.

create or replace function public.is_admin_aal2()
returns boolean language sql stable set search_path = '' as $$
  select public.is_admin() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;
revoke execute on function public.is_admin_aal2() from public, anon;
grant execute on function public.is_admin_aal2() to authenticated, service_role;

-- ── 1. Policies. ALTER POLICY fails if a policy is missing, which aborts the whole file. ─────────────
alter policy "profiles_select_own" on public.profiles
  using (id = auth.uid() or public.is_admin_aal2());

alter policy "requests_select" on public.enhancement_requests
  using (author_id = auth.uid() or public.is_admin_aal2());
alter policy "requests_update_admin" on public.enhancement_requests using (public.is_admin_aal2());
alter policy "requests_delete_admin" on public.enhancement_requests using (public.is_admin_aal2());

alter policy "messages_select" on public.request_messages
  using (public.is_admin_aal2() or exists (
    select 1 from public.enhancement_requests r where r.id = request_id and r.author_id = auth.uid()));
alter policy "messages_insert" on public.request_messages
  with check (
    (author_kind = 'user' and author_id = auth.uid() and exists (
      select 1 from public.enhancement_requests r where r.id = request_id and r.author_id = auth.uid()))
    or (author_kind = 'admin' and public.is_admin_aal2()));

alter policy "reports_admin" on public.ai_reports using (public.is_admin_aal2());
alter policy "dev_notes_admin" on public.dev_notes using (public.is_admin_aal2());
alter policy "plans_admin" on public.plans using (public.is_admin_aal2());

alter policy "posts_admin_write" on public.board_posts with check (public.is_admin_aal2());
alter policy "posts_admin_update" on public.board_posts using (public.is_admin_aal2());
alter policy "posts_admin_delete" on public.board_posts using (public.is_admin_aal2());

alter policy "invites_admin" on public.invites using (public.is_admin_aal2());
alter policy "trusted_devices_admin" on public.trusted_devices using (public.is_admin_aal2());
alter policy "mfa_verify_attempts_admin" on public.mfa_verify_attempts using (public.is_admin_aal2());

alter policy telemetry_events_admin_read on public.telemetry_events using (public.is_admin_aal2());
alter policy recognition_reports_admin_read on public.recognition_reports using (public.is_admin_aal2());
alter policy recognition_reports_admin_update on public.recognition_reports
  using (public.is_admin_aal2()) with check (public.is_admin_aal2());
alter policy telemetry_device_settings_admin_read on public.telemetry_device_settings using (public.is_admin_aal2());

alter policy "licences_own_or_admin" on public.licences
  using (user_id = auth.uid() or public.is_admin_aal2());
alter policy "licence_audit_admin_only" on public.licence_audit using (public.is_admin_aal2());
alter policy "redemption_codes_admin_only" on public.redemption_codes using (public.is_admin_aal2());

alter policy notify_signups_admin_read on public.notify_signups using (public.is_admin_aal2());
alter policy beta_applications_admin_read on public.beta_applications using (public.is_admin_aal2());
alter policy beta_applications_admin_update on public.beta_applications
  using (public.is_admin_aal2()) with check (public.is_admin_aal2());
alter policy inlet_dispatches_admin on public.inlet_dispatches
  using (public.is_admin_aal2()) with check (public.is_admin_aal2());
alter policy request_attachments_admin_read on public.request_attachments using (public.is_admin_aal2());

drop policy if exists request_attachments_admin_read on storage.objects;
create policy request_attachments_admin_read on storage.objects
  for select to authenticated
  using (bucket_id = 'request-attachments' and public.is_admin_aal2());

-- ── 2. Admin RPCs. Bodies are those of 0018 (grant, revoke, search), 0045 (mint) and 0022 (entitlements_for);
--      only the caller check changes. create or replace keeps the owner and the 0035 grants. ────────────
create or replace function public.admin_grant_licence(
  p_user uuid, p_product text, p_starts timestamptz, p_ends timestamptz, p_note text default null
) returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_id bigint;
begin
  if public.is_admin_aal2() is not true then
    raise exception 'admin_aal2_required' using errcode = '42501';
  end if;
  if p_ends <= p_starts or p_ends <= now() then
    raise exception 'ends must be after starts and in the future';
  end if;

  perform set_config('app.audit_actor', auth.uid()::text, true);
  perform set_config('app.audit_via', 'admin_grant', true);
  perform set_config('app.audit_note', coalesce(p_note, ''), true);

  insert into public.licences (user_id, product_code, starts_at, ends_at, source, status)
  values (p_user, p_product, p_starts, p_ends, 'admin', 'active')
  returning id into v_id;

  return v_id;
end $$;

create or replace function public.admin_revoke_licence(p_licence_id bigint, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_status text;
begin
  if public.is_admin_aal2() is not true then
    raise exception 'admin_aal2_required' using errcode = '42501';
  end if;
  if char_length(coalesce(p_reason, '')) < 3 then
    raise exception 'a revoke reason of at least 3 characters is required';
  end if;

  select status into v_status from public.licences where id = p_licence_id;
  if v_status is null then
    raise exception 'licence not found';
  end if;
  if v_status = 'revoked' then
    raise exception 'already revoked -- grant a fresh licence instead of un-revoking';
  end if;

  perform set_config('app.audit_actor', auth.uid()::text, true);
  perform set_config('app.audit_via', 'admin_revoke', true);
  perform set_config('app.audit_note', p_reason, true);

  update public.licences
  set status = 'revoked', revoked_at = now(), revoked_reason = p_reason
  where id = p_licence_id;
end $$;

create or replace function public.admin_create_redemption_code(
  p_product text, p_expires timestamptz default null, p_max_uses int default 1
) returns text language plpgsql security definer set search_path = public as $$
declare
  v_alphabet text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; -- Crockford32, ambiguous glyphs removed
  v_plain text := '';
  v_bytes bytea;
  v_i int;
begin
  if public.is_admin_aal2() is not true then
    raise exception 'admin_aal2_required' using errcode = '42501';
  end if;

  v_bytes := extensions.gen_random_bytes(8);
  for v_i in 0..7 loop
    v_plain := v_plain || substr(v_alphabet, (get_byte(v_bytes, v_i) % 32) + 1, 1);
  end loop;
  v_plain := 'AL-' || substr(v_plain, 1, 4) || '-' || substr(v_plain, 5, 4);

  insert into public.redemption_codes (code_hash, code_hint, product_code, expires_at, max_uses, created_by)
  values (
    encode(extensions.digest(v_plain, 'sha256'), 'hex'),
    right(v_plain, 4),
    p_product, p_expires, p_max_uses, auth.uid()
  );

  return v_plain; -- plaintext returned exactly once -- only code_hash/code_hint are ever stored
end $$;

create or replace function public.admin_search_users(p_query text)
returns table (id uuid, email text, display_name text, role public.app_role)
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin_aal2() is not true then
    raise exception 'admin_aal2_required' using errcode = '42501';
  end if;
  return query
    select pr.id, u.email::text, pr.display_name, pr.role
    from public.profiles pr
    join auth.users u on u.id = pr.id
    where u.email ilike '%' || p_query || '%' or pr.display_name ilike '%' || p_query || '%'
    order by pr.created_at desc
    limit 20;
end $$;

create or replace function public.entitlements_for(p_user uuid)
returns table (ent jsonb, tier_label text, licence_ends_at_epoch_ms bigint) language plpgsql stable
security definer set search_path = public as $$
begin
  if not (coalesce(p_user = auth.uid(), false)
          or coalesce(public.is_admin_aal2(), false)
          or coalesce(auth.role() = 'service_role', false)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return query
    with winner as (
      select p.label, l.ends_at
      from public.licences l
      join public.products p on p.code = l.product_code
      where l.user_id = p_user and l.status = 'active' and l.ends_at > now()
      order by p.rank desc, l.ends_at desc
      limit 1
    )
    select
      public.effective_entitlements(p_user),
      coalesce((select w.label from winner w), 'Free'),
      (select (extract(epoch from w.ends_at) * 1000)::bigint from winner w);
end $$;

-- Grants restated (unchanged from 0035 and 0022) so the file is self-contained.
revoke execute on function public.admin_grant_licence(uuid, text, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.admin_grant_licence(uuid, text, timestamptz, timestamptz, text) to authenticated, service_role;
revoke execute on function public.admin_revoke_licence(bigint, text) from public, anon;
grant execute on function public.admin_revoke_licence(bigint, text) to authenticated, service_role;
revoke execute on function public.admin_create_redemption_code(text, timestamptz, integer) from public, anon;
grant execute on function public.admin_create_redemption_code(text, timestamptz, integer) to authenticated, service_role;
revoke execute on function public.admin_search_users(text) from public, anon;
grant execute on function public.admin_search_users(text) to authenticated, service_role;
revoke execute on function public.entitlements_for(uuid) from public, anon;
grant execute on function public.entitlements_for(uuid) to authenticated, service_role;

-- ── 3. Post-conditions: no role-only admin policy left outside the named exceptions, grants intact. ───────
do $$
declare
  r record;
begin
  for r in
    select schemaname, tablename, policyname from pg_policies
     where schemaname in ('public', 'storage')
       and coalesce(qual, '') || ' ' || coalesce(with_check, '') like '%is_admin()%'
       and coalesce(qual, '') || ' ' || coalesce(with_check, '') not like '%aal2%'
       and policyname not in ('profiles_update_own', 'comments_select', 'comments_admin_update',
                              'comments_admin_delete', 'products_read_active_or_admin')
  loop
    raise exception '0055 post-condition: role-only admin policy % on %.% - aborted',
      r.policyname, r.schemaname, r.tablename;
  end loop;

  for r in
    select f as fn from unnest(array[
      'public.is_admin_aal2()',
      'public.admin_grant_licence(uuid, text, timestamptz, timestamptz, text)',
      'public.admin_revoke_licence(bigint, text)',
      'public.admin_create_redemption_code(text, timestamptz, integer)',
      'public.admin_search_users(text)',
      'public.entitlements_for(uuid)']) as f
  loop
    if has_function_privilege('anon', r.fn, 'execute')
       or not has_function_privilege('authenticated', r.fn, 'execute') then
      raise exception '0055 post-condition: ACL wrong on % - aborted', r.fn;
    end if;
  end loop;
end $$;
