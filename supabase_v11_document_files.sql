-- ─── Document file storage ──────────────────────────────────────────────────
-- Adds a file_path column to personnel_documents and a private storage
-- bucket so uploaded files can actually be opened/downloaded.
-- Path layout: personnel-docs/{personnel_id}/{uuid}.{ext}

alter table public.personnel_documents
  add column if not exists file_path text;

insert into storage.buckets (id, name, public)
values ('personnel-docs', 'personnel-docs', false)
on conflict (id) do nothing;

-- Reads: same visibility rule as the personnel_documents table.
drop policy if exists "read doc files" on storage.objects;
create policy "read doc files" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'personnel-docs'
    and public.has_personnel_access((storage.foldername(name))[1], 'view')
  );

-- Writes: same manage rule as the personnel_documents table
-- (personnel.edit permission + edit access to that personnel record).
drop policy if exists "manage doc files" on storage.objects;
create policy "manage doc files" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'personnel-docs'
    and public.has_permission('personnel.edit')
    and public.has_personnel_access((storage.foldername(name))[1], 'edit')
  );

drop policy if exists "update doc files" on storage.objects;
create policy "update doc files" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'personnel-docs'
    and public.has_permission('personnel.edit')
    and public.has_personnel_access((storage.foldername(name))[1], 'edit')
  )
  with check (
    bucket_id = 'personnel-docs'
    and public.has_permission('personnel.edit')
    and public.has_personnel_access((storage.foldername(name))[1], 'edit')
  );

drop policy if exists "delete doc files" on storage.objects;
create policy "delete doc files" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'personnel-docs'
    and public.has_permission('personnel.edit')
    and public.has_personnel_access((storage.foldername(name))[1], 'edit')
  );
