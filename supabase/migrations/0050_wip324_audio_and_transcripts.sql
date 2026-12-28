-- WIP #324 Slice 1: audio/webm support, 10 MB audio cap, transcription columns, and expunge lifecycle.
-- APPLIED 2026-12-16; the gate note that follows is history. Gated step: Holly review + Robert sign-off, then Skills/applying-supabase-migration.
-- Idempotent: safe to run twice.

-- 1. New columns on public.request_attachments
alter table public.request_attachments
  add column if not exists transcript_text text;

alter table public.request_attachments
  add column if not exists audio_classification text;

alter table public.request_attachments
  add column if not exists transcribed_at timestamptz;

alter table public.request_attachments
  add column if not exists expunged_at timestamptz;

alter table public.request_attachments
  add column if not exists expunged_by uuid references auth.users (id) on delete set null;

-- 2. Replace old CHECK constraints (named and unnamed from 0040) with named Slice 1 constraints
do $$
declare
  c record;
begin
  -- Drop unnamed inline CHECKs from 0040 on status, declared_mime, storage_path, audio_classification
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.request_attachments'::regclass
      and contype = 'c'
      and conname not in (
        'request_attachments_kind_mime_agreement',
        'request_attachments_status_check',
        'request_attachments_status_confirmed_at',
        'request_attachments_expunged_at',
        'request_attachments_audio_classification_check',
        'request_attachments_declared_mime_check',
        'request_attachments_storage_path_check',
        'request_attachments_size_caps'
      )
      and (
        pg_get_constraintdef(oid) like '%status%'
        or pg_get_constraintdef(oid) like '%declared_mime%'
        or pg_get_constraintdef(oid) like '%storage_path%'
        or pg_get_constraintdef(oid) like '%audio_classification%'
      )
  loop
    execute format('alter table public.request_attachments drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.request_attachments
  drop constraint if exists request_attachments_status_check,
  drop constraint if exists request_attachments_status_confirmed_at,
  drop constraint if exists request_attachments_expunged_at,
  drop constraint if exists request_attachments_audio_classification_check,
  drop constraint if exists request_attachments_declared_mime_check,
  drop constraint if exists request_attachments_storage_path_check,
  drop constraint if exists request_attachments_size_caps;

alter table public.request_attachments
  add constraint request_attachments_status_check check (
    status in ('pending', 'confirmed', 'rejected', 'expunged')
  ),
  add constraint request_attachments_status_confirmed_at check (
    (status = 'confirmed' and confirmed_at is not null)
    or (status in ('pending', 'rejected') and confirmed_at is null)
    or (status = 'expunged')
  ),
  add constraint request_attachments_expunged_at check (
    (status = 'expunged') = (expunged_at is not null)
  ),
  add constraint request_attachments_audio_classification_check check (
    audio_classification is null or audio_classification in ('voice', 'non_voice', 'failed')
  ),
  add constraint request_attachments_declared_mime_check check (
    declared_mime in (
      'image/jpeg', 'image/png', 'image/webp',
      'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/mpeg', 'audio/webm'
    )
  ),
  add constraint request_attachments_storage_path_check check (
    storage_path ~ '^request/[0-9]+/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|m4a|aac|ogg|mp3|webm)$'
  ),
  add constraint request_attachments_size_caps check (
    (kind = 'image' and declared_size <= 5242880)
    or (kind = 'audio' and declared_size <= 10485760)
  );

-- 3. Partial queue index for NAS audio worker polling
create index if not exists request_attachments_audio_queue_idx
  on public.request_attachments (created_at asc)
  where kind = 'audio' and status = 'confirmed' and transcribed_at is null;

-- 4. Update storage bucket limits (10 MB audio, audio/webm allowed)
update storage.buckets
   set file_size_limit = 10485760,
       allowed_mime_types = array[
         'image/jpeg', 'image/png', 'image/webp',
         'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/mpeg', 'audio/webm'
       ]
 where id = 'request-attachments';

-- 5. Skip attachment_deletions queueing when already expunged (prevents purge_beta_data wedge)
create or replace function public.queue_attachment_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'expunged' then
    return old;
  end if;
  insert into public.attachment_deletions (storage_path)
  values (old.storage_path)
  on conflict (storage_path) do nothing;
  return old;
end;
$$;
revoke execute on function public.queue_attachment_deletion() from public, anon, authenticated;

-- Post-condition: verify schema & bucket updates
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'request_attachments'
      and column_name = 'expunged_by'
  ) then
    raise exception 'WIP #324 0050: request_attachments.expunged_by missing';
  end if;
  if not exists (
    select 1 from storage.buckets
    where id = 'request-attachments'
      and file_size_limit = 10485760
      and 'audio/webm' = any (allowed_mime_types)
  ) then
    raise exception 'WIP #324 0050: bucket request-attachments limits not updated';
  end if;
end $$;
