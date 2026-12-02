-- The live first application of canonical_student_analytics counted joined
-- result rows instead of distinct students per center. New databases already
-- receive the corrected source migration; this idempotent repair keeps the
-- existing project aligned without duplicating the full function body.
do $$
declare
  definition text;
begin
  select pg_get_functiondef('public.superadmin_analytics_snapshot()'::regprocedure)
    into definition;

  if position('count(*)::bigint as student_count' in definition) > 0 then
    definition := replace(
      definition,
      'count(*)::bigint as student_count',
      'count(distinct p.id)::bigint as student_count'
    );
    execute definition;
  end if;
end;
$$;
