create table public.support_requests (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check(kind in ('help','account_deletion')),
 message text not null check(length(message) between 10 and 4000),
 status text not null default 'open' check(status in ('open','resolved')),
 created_at timestamptz not null default now()
);
alter table public.support_requests enable row level security;
revoke all on public.support_requests from public,anon,authenticated;
grant select on public.support_requests to authenticated;
grant all on public.support_requests to service_role;
create policy support_own_read on public.support_requests for select to authenticated using(user_id=(select auth.uid()));
create index support_requests_owner on public.support_requests(user_id,created_at desc);
create index support_requests_open on public.support_requests(created_at) where status='open';
