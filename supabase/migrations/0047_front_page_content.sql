-- WIP #282 P1: Front page editable sections table, RLS, and public image asset bucket.
-- Note: numbered 0047 because 0045 and 0046 already exist on origin/main.

create table public.front_page_sections (
  section_key text primary key check (
    section_key in ('hero', 'bento', 'screenshots', 'trust', 'kb_promo')
  ),
  content jsonb not null check (
    jsonb_typeof(content) = 'object' and pg_column_size(content) <= 32768
  ),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

revoke all on table public.front_page_sections from public, anon, authenticated;
grant select on table public.front_page_sections to anon, authenticated;
grant insert, update, delete on table public.front_page_sections to authenticated;

alter table public.front_page_sections enable row level security;

create policy "Public can view front page sections"
  on public.front_page_sections
  for select
  to anon, authenticated
  using (true);

create policy "Admin AAL2 can insert front page sections"
  on public.front_page_sections
  for insert
  to authenticated
  with check (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    and (updated_by is null or updated_by = auth.uid())
  );

create policy "Admin AAL2 can update front page sections"
  on public.front_page_sections
  for update
  to authenticated
  using (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  )
  with check (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    and (updated_by is null or updated_by = auth.uid())
  );

create policy "Admin AAL2 can delete front page sections"
  on public.front_page_sections
  for delete
  to authenticated
  using (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  );

-- Public storage bucket for front-page portrait screenshots (2 MB limit; PNG/JPEG/WebP only, no SVG).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'front-page-assets',
  'front-page-assets',
  true,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can read front page assets" on storage.objects;
create policy "Public can read front page assets"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'front-page-assets');

drop policy if exists "Admin AAL2 can upload front page assets" on storage.objects;
create policy "Admin AAL2 can upload front page assets"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'front-page-assets'
    and public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    and name ~ '^(hero|editShot|practiceShot)-[0-9]+\.(png|jpg|webp)$'
  );

drop policy if exists "Admin AAL2 can update front page assets" on storage.objects;
create policy "Admin AAL2 can update front page assets"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'front-page-assets'
    and public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  )
  with check (
    bucket_id = 'front-page-assets'
    and public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  );

drop policy if exists "Admin AAL2 can delete front page assets" on storage.objects;
create policy "Admin AAL2 can delete front page assets"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'front-page-assets'
    and public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  );

do $$
begin
  if not has_table_privilege('anon', 'public.front_page_sections', 'select')
     or has_table_privilege('anon', 'public.front_page_sections', 'insert')
     or has_table_privilege('anon', 'public.front_page_sections', 'update')
     or has_table_privilege('anon', 'public.front_page_sections', 'delete')
     or has_table_privilege('anon', 'public.front_page_sections', 'truncate')
     or has_table_privilege('anon', 'public.front_page_sections', 'references')
     or has_table_privilege('anon', 'public.front_page_sections', 'trigger') then
    raise exception '0047 post-condition: anon table privileges wrong - aborted';
  end if;

  if has_table_privilege('authenticated', 'public.front_page_sections', 'truncate')
     or has_table_privilege('authenticated', 'public.front_page_sections', 'references')
     or has_table_privilege('authenticated', 'public.front_page_sections', 'trigger') then
    raise exception '0047 post-condition: authenticated excess table privileges - aborted';
  end if;

  if not exists (
    select 1
    from storage.buckets
    where id = 'front-page-assets'
      and public = true
      and file_size_limit = 2097152
      and allowed_mime_types @> array['image/png', 'image/jpeg', 'image/webp']::text[]
      and not ('image/svg+xml' = any(allowed_mime_types))
  ) then
    raise exception '0047 post-condition: bucket front-page-assets config wrong - aborted';
  end if;
end $$;
