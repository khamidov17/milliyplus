-- Compatibility repair for the already-applied version of the previous
-- migration, whose case-sensitive replacement did not match PostgreSQL's
-- preserved lowercase SQL function body.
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
