-- ============================================================================
-- 0012_center_status_suspended.sql
-- SuperadminDashboard's "Suspend License" toggle assumed this status existed
-- (it didn't — that whole tab was operating on local-only fake state).
-- Added as its own statement per the enum-extension pattern used throughout
-- this migration set.
-- ============================================================================
alter type center_status add value 'suspended';
