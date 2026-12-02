-- ============================================================================
-- FIX: ALLOW TEACHERS TO READ THEIR CENTER'S TIER INFO
-- ============================================================================

drop policy if exists "center_tiers_select_admin" on center_subscription_tiers;

-- Teachers, center_admin, and superadmin can read their own center's tier info
create policy "center_tiers_select_owner" on center_subscription_tiers
  for select
  using (
    exists (
      select 1 from profiles p
      where p.id = auth.uid()
        and p.role in ('teacher', 'center_admin', 'superadmin')
        and (p.center_id = center_id or p.role = 'superadmin')
    )
  );

-- RLS for rate_limit_events: teachers can read events for their own center (for monitoring)
drop policy if exists "rate_limit_events_select_superadmin" on rate_limit_events;

create policy "rate_limit_events_select_owner" on rate_limit_events
  for select
  using (
    exists (
      select 1 from profiles p
      where p.id = auth.uid()
        and p.role in ('teacher', 'center_admin', 'superadmin')
        and (
          (p.role = 'superadmin')
          or (p.role in ('teacher', 'center_admin') and p.center_id = rate_limit_events.center_id)
        )
    )
  );
