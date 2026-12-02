-- ============================================================================
-- 0004_harden_function_search_paths.sql
-- Fixes the Supabase linter's "Function Search Path Mutable" WARN on the 3
-- functions from 0001/0002: an unset search_path lets a caller that can
-- create objects in a schema earlier in their search_path shadow/hijack an
-- unqualified reference inside the function body. None of these three
-- reference unqualified objects today, but pinning search_path is the
-- standard hardening regardless (defends future edits too).
-- ============================================================================
alter function public.set_updated_at() set search_path = '';
alter function public.auth_user_role() set search_path = '';
alter function public.auth_center_id() set search_path = '';
