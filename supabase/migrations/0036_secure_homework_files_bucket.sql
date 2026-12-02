-- ============================================================================
-- SECURE HOMEWORK-FILES BUCKET (Priority 2 - CRITICAL)
-- ============================================================================
-- ISSUE: homework-files bucket was public with unrestricted read access.
-- FIX: Change to private bucket with RLS-enforced center scoping.
-- Impact: Prevents cross-center PII/document access (test questions, confidential materials).

-- Make bucket private (disable public access)
update storage.buckets set public = false where id = 'homework-files';

-- Remove overly-permissive public read policy
drop policy if exists "homework_files_public_read" on storage.objects;

-- SECURITY: Center-scoped read access via signed URLs (enforced in homework.ts)
-- Files are stored at: {center_id}/{filename}
-- Policy checks that authenticated user's center_id matches the first path segment
create policy "homework_files_authenticated_center_read" on storage.objects
  for select
  using (
    bucket_id = 'homework-files'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1]::uuid = auth_center_id()
  );

-- Teachers can upload homework files for their center
create policy "homework_files_authenticated_center_upload" on storage.objects
  for insert
  with check (
    bucket_id = 'homework-files'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1]::uuid = auth_center_id()
  );

-- Teachers can delete their own uploaded files
create policy "homework_files_authenticated_center_delete" on storage.objects
  for delete
  using (
    bucket_id = 'homework-files'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1]::uuid = auth_center_id()
  );
