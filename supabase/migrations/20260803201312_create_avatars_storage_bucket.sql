-- Reconstructed 2026-09-26 from the remote migration history
-- (supabase_migrations.schema_migrations, version 20260803201312), which was
-- applied to production without a file in this repo. Matches the live bucket
-- and policy. Idempotent, so replaying it on a database that already has the
-- bucket is harmless.
--
-- Public bucket for Telegram profile photos fetched by
-- src/server/lib/telegramAvatar.ts.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatars_public_read'
  ) then
    create policy "avatars_public_read" on storage.objects
      for select to public
      using (bucket_id = 'avatars');
  end if;
end $$;
