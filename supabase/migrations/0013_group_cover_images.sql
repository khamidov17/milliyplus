-- ============================================================================
-- 0013_group_cover_images.sql
-- Group cover photo for the Classroom-style "My Groups" tile grid. Uploaded
-- server-side (multer + service role) to a new public Storage bucket, same
-- pattern as telegramAvatar.ts's `avatars` bucket.
-- ============================================================================
alter table groups add column cover_image_url text null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('group-covers', 'group-covers', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "group_covers_public_read" on storage.objects
  for select to public
  using (bucket_id = 'group-covers');
