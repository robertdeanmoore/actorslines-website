-- Tutorial slots: 10 fixed slots for in-app tutorial videos.
-- P01 draft: DDL, swap RPC and seed only. RLS policies and table grants
-- are added in the frontier security step (P02).

create table public.tutorial_slots (
  slot_number smallint primary key check (slot_number between 1 and 10),
  video_id text check (video_id is null or video_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null default '' check (char_length(btrim(title)) <= 120),
  description text not null default '' check (char_length(description) <= 500),
  duration text not null default '' check (char_length(btrim(duration)) <= 16),
  vertical boolean not null default true,
  is_active boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  constraint tutorial_slots_content_check check (
    (video_id is null and is_active = false)
    or (video_id is not null and btrim(title) <> '' and btrim(duration) <> '')
  )
);

create function public.swap_tutorial_slots(slot_a smallint, slot_b smallint)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  a_video public.tutorial_slots.video_id%type;
  a_title public.tutorial_slots.title%type;
  a_description public.tutorial_slots.description%type;
  a_duration public.tutorial_slots.duration%type;
  a_vertical public.tutorial_slots.vertical%type;
  a_active public.tutorial_slots.is_active%type;
begin
  if slot_a is null or slot_b is null
     or slot_a < 1 or slot_a > 10
     or slot_b < 1 or slot_b > 10
     or slot_a = slot_b then
    raise exception 'invalid_slots';
  end if;

  if not (public.is_admin() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2') then
    raise exception 'admin_aal2_required' using errcode = '42501';
  end if;

  -- Capture slot_a's content, then copy b->a and a->b atomically.
  select video_id, title, description, duration, vertical, is_active
  into a_video, a_title, a_description, a_duration, a_vertical, a_active
  from public.tutorial_slots
  where slot_number = slot_a
  for update;

  if not found then
    raise exception 'slot_not_found';
  end if;

  update public.tutorial_slots as a
  set video_id = b.video_id,
      title = b.title,
      description = b.description,
      duration = b.duration,
      vertical = b.vertical,
      is_active = b.is_active,
      updated_at = now(),
      updated_by = auth.uid()
  from public.tutorial_slots as b
  where a.slot_number = slot_a
    and b.slot_number = slot_b;

  if not found then
    raise exception 'slot_not_found';
  end if;

  update public.tutorial_slots
  set video_id = a_video,
      title = a_title,
      description = a_description,
      duration = a_duration,
      vertical = a_vertical,
      is_active = a_active,
      updated_at = now(),
      updated_by = auth.uid()
  where slot_number = slot_b;
end;
$$;

revoke all on function public.swap_tutorial_slots(smallint, smallint) from public, anon;
grant execute on function public.swap_tutorial_slots(smallint, smallint) to authenticated;

insert into public.tutorial_slots
  (slot_number, video_id, title, description, duration, vertical, is_active)
values
  (1, 'PE52nhpydiI', 'Introduction to the scene list', 'An introduction to the scene list.', '2:45', true, true),
  (2, null, '', '', '', true, false),
  (3, null, '', '', '', true, false),
  (4, null, '', '', '', true, false),
  (5, null, '', '', '', true, false),
  (6, null, '', '', '', true, false),
  (7, null, '', '', '', true, false),
  (8, null, '', '', '', true, false),
  (9, null, '', '', '', true, false),
  (10, null, '', '', '', true, false)
on conflict (slot_number) do nothing;

-- ── P02: Table grants & RLS (AAL2 required for admin reads/writes) ──────────
revoke all on table public.tutorial_slots from public, anon, authenticated;
grant select on table public.tutorial_slots to anon, authenticated;
grant insert, update, delete on table public.tutorial_slots to authenticated;

alter table public.tutorial_slots enable row level security;

create policy "Public can view active tutorial slots"
  on public.tutorial_slots
  for select
  to anon, authenticated
  using (is_active = true and video_id is not null);

create policy "Admin AAL2 can view all tutorial slots"
  on public.tutorial_slots
  for select
  to authenticated
  using (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  );

create policy "Admin AAL2 can insert tutorial slots"
  on public.tutorial_slots
  for insert
  to authenticated
  with check (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  );

create policy "Admin AAL2 can update tutorial slots"
  on public.tutorial_slots
  for update
  to authenticated
  using (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  )
  with check (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  );

create policy "Admin AAL2 can delete tutorial slots"
  on public.tutorial_slots
  for delete
  to authenticated
  using (
    public.is_admin()
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  );

do $$
begin
  if not has_table_privilege('anon', 'public.tutorial_slots', 'select')
     or has_table_privilege('anon', 'public.tutorial_slots', 'insert')
     or has_table_privilege('anon', 'public.tutorial_slots', 'update')
     or has_table_privilege('anon', 'public.tutorial_slots', 'delete')
     or has_table_privilege('anon', 'public.tutorial_slots', 'truncate')
     or has_table_privilege('anon', 'public.tutorial_slots', 'references')
     or has_table_privilege('anon', 'public.tutorial_slots', 'trigger') then
    raise exception '0043 post-condition: anon table privileges wrong - aborted';
  end if;

  if has_table_privilege('authenticated', 'public.tutorial_slots', 'truncate')
     or has_table_privilege('authenticated', 'public.tutorial_slots', 'references')
     or has_table_privilege('authenticated', 'public.tutorial_slots', 'trigger') then
    raise exception '0043 post-condition: authenticated excess table privileges - aborted';
  end if;

  if has_function_privilege('anon', 'public.swap_tutorial_slots(smallint, smallint)', 'execute')
     or not has_function_privilege('authenticated', 'public.swap_tutorial_slots(smallint, smallint)', 'execute') then
    raise exception '0043 post-condition: swap_tutorial_slots ACL wrong - aborted';
  end if;
end $$;
