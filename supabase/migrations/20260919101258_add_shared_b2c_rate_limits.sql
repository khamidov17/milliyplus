-- Hashed keys only; all counters are owned by the API, never the browser.
create table public.api_rate_limits (
  key_hash text primary key,
  count integer not null,
  expires_at timestamptz not null
);
alter table public.api_rate_limits enable row level security;
revoke all on public.api_rate_limits from public,anon,authenticated;
grant select,insert,update,delete on public.api_rate_limits to service_role;
create index api_rate_limits_expiry on public.api_rate_limits(expires_at);
create or replace function public.consume_api_rate_limit(p_key text,p_limit integer,p_window integer)
returns integer language plpgsql security invoker set search_path=public,pg_temp as $$
declare n integer; expiry timestamptz; current_time timestamptz := clock_timestamp();
begin
  if p_limit<1 or p_window<1 or p_window>86400 or length(p_key)<>64 then raise exception 'invalid_limit'; end if;
  insert into public.api_rate_limits(key_hash,count,expires_at) values(p_key,1,current_time+make_interval(secs=>p_window))
  on conflict(key_hash) do update set
    count=case when api_rate_limits.expires_at<=current_time then 1 else least(api_rate_limits.count+1,p_limit+1) end,
    expires_at=case when api_rate_limits.expires_at<=current_time then current_time+make_interval(secs=>p_window) else api_rate_limits.expires_at end
  returning count,expires_at into n,expiry;
  -- Bounded opportunistic cleanup, including keys that are never visited again.
  if random()<0.01 then
    delete from public.api_rate_limits where key_hash in (select key_hash from public.api_rate_limits where expires_at<current_time limit 100);
  end if;
  if n>p_limit then return greatest(1,ceil(extract(epoch from expiry-current_time))::integer); end if;
  return 0;
end $$;
revoke all on function public.consume_api_rate_limit(text,integer,integer) from public,anon,authenticated;
grant execute on function public.consume_api_rate_limit(text,integer,integer) to service_role;
