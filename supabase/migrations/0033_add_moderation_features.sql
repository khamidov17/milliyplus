-- Add suspended_at column to profiles table for account suspension
ALTER TABLE profiles ADD COLUMN suspended_at timestamp with time zone DEFAULT NULL;

-- Add resolved_at column to question_reports (0026 already created the table with the core schema)
ALTER TABLE question_reports ADD COLUMN IF NOT EXISTS resolved_at timestamp with time zone DEFAULT NULL;

-- SECURITY: Fix RLS policies for question_reports
-- Drop broken policies that used wrong schema/claims
DROP POLICY IF EXISTS "superadmin_read_reports" ON question_reports;
DROP POLICY IF EXISTS "superadmin_update_reports" ON question_reports;

-- Recreate with correct schema (use user_id not reported_by, use user_role claim not role)
CREATE POLICY "question_reports_select_superadmin_fix" ON question_reports
  FOR SELECT USING (
    exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'superadmin')
  );

CREATE POLICY "question_reports_update_superadmin_fix" ON question_reports
  FOR UPDATE USING (
    exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'superadmin')
  );

-- Add index for efficient lookups
CREATE INDEX IF NOT EXISTS idx_question_reports_resolved ON question_reports(resolved_at);
CREATE INDEX IF NOT EXISTS idx_profiles_suspended ON profiles(suspended_at);
