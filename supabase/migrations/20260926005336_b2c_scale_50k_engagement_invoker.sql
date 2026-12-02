-- Reconstructed 2026-09-26 from the remote migration history (version
-- 20260926005336). Production applied this statement as its own migration;
-- locally it is also the last statement of
-- 20260926121000_b2c_scale_50k_mastery_order.sql. Idempotent.
alter function public.topic_engagement_stats() security invoker;
