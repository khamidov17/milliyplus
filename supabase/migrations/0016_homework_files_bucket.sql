-- ============================================================================
-- 0016_homework_files_bucket.sql
-- Stores the original PDF/Word file a teacher uploaded to create a homework
-- assignment (source_file_url on homework_assignments), so students can
-- also download the original alongside the AI-extracted questions.
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('homework-files', 'homework-files', true, 15728640, array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword'])
on conflict (id) do nothing;

create policy "homework_files_public_read" on storage.objects
  for select to public
  using (bucket_id = 'homework-files');
