-- Reconstructed 2026-09-26 from the remote migration history (version
-- 20260805103743, recorded remotely as "0033_fix_garbled_pi_option"), which
-- was applied to production without a file in this repo. Kept under its
-- remote timestamp because 0033 is already taken locally by
-- 0033_add_moderation_features.sql.
--
-- Content fix for one mathematics question whose option A had a garbled pi.
-- A no-op on databases without that question; idempotent otherwise.
update questions
set options = jsonb_set(
  options,
  '{0,text}',
  '"$$x^(2π) − y^(2π)$$"'
)
where id = 'mathematics_md_7_6' and options->0->>'id' = 'A';
