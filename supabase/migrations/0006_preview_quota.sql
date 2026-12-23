-- Rate limit for the link-preview function: it fetches arbitrary URLs for users, so cap how often each can ask.
create table public.link_preview_hits (
  user_id uuid not null references public.profiles(id) on delete cascade,
  at timestamptz not null default now()
);
create index link_preview_hits_idx on public.link_preview_hits(user_id, at desc);
alter table public.link_preview_hits enable row level security;
revoke all on public.link_preview_hits from anon, authenticated;

-- Returns true and records the hit if the user is under the limit; false otherwise. Service role only.
create function public.consume_preview_quota(p_user uuid, p_limit int default 60) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from link_preview_hits where at < now() - interval '1 day';
  select count(*) into n from link_preview_hits where user_id = p_user and at > now() - interval '1 hour';
  if n >= p_limit then return false; end if;
  insert into link_preview_hits(user_id) values (p_user);
  return true;
end $$;
revoke all on function public.consume_preview_quota(uuid, int) from public, anon, authenticated;
grant execute on function public.consume_preview_quota(uuid, int) to service_role;
