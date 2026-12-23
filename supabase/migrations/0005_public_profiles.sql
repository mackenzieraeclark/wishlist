-- Public profiles. Strangers get ONE audited read path (get_public_profile); direct table reads are closed.
-- Discovery is by exact handle or link only: there is no search or listing of people.
alter table public.profiles add column profile_public boolean not null default true;
alter table public.profiles add constraint handle_not_reserved check (
  handle is null or handle not in ('admin','support','wishlist','help','api','www','app','root','about','terms','privacy','official','team'));

-- Item links end up in other people's browsers: only http(s).
alter table public.items add constraint items_url_http check (url = '' or url ~* '^https?://');
alter table public.items add constraint items_image_http check (image_url is null or image_url ~* '^https?://');

-- ---- close the old broad reads ----
drop policy profiles_read on public.profiles;
create policy profiles_own on public.profiles for select using (id = auth.uid());
revoke select on public.profiles from anon, authenticated;
grant select (id, name, handle, profile_public) on public.profiles to authenticated;  -- is_plus stays private (see my_profile)
grant update (profile_public) on public.profiles to authenticated;

drop policy follows_read on public.brand_follows;
create policy follows_own on public.brand_follows for select using (user_id = auth.uid());
revoke select on public.brand_follows from anon;

drop policy lists_public on public.lists;
drop policy items_public on public.items;
revoke select on public.lists, public.items from anon;

-- ---- blocks and reports (App Store 1.2: user content needs report + block) ----
create table public.blocks (
  blocker uuid not null references public.profiles(id) on delete cascade,
  blocked uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked), check (blocker <> blocked)
);
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid references public.profiles(id) on delete set null,
  target uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (length(reason) between 1 and 500),
  created_at timestamptz not null default now()
);
alter table public.blocks enable row level security;
alter table public.reports enable row level security;
create policy blocks_own on public.blocks for select using (blocker = auth.uid());
revoke all on public.blocks, public.reports from anon, authenticated;
grant select on public.blocks to authenticated;
grant select on public.reports to service_role;

-- ---- RPCs ----
create function public.my_profile() returns jsonb
language sql security definer stable set search_path = public as $$
  select jsonb_build_object('name', name, 'handle', coalesce(handle,''), 'is_plus', is_plus, 'profile_public', profile_public)
    from profiles where id = auth.uid();
$$;

create function public.handle_available(p_handle text) returns boolean
language sql security definer stable set search_path = public as $$
  select auth.uid() is not null
     and p_handle ~ '^[a-z0-9_.]{3,30}$'
     and p_handle not in ('admin','support','wishlist','help','api','www','app','root','about','terms','privacy','official','team')
     and not exists (select 1 from profiles where handle = p_handle and id <> auth.uid());
$$;

-- Returns null for: unknown handle, hidden profile, or either side having blocked the other (indistinguishable on purpose).
create function public.get_public_profile(p_handle text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p profiles; me uuid := auth.uid();
begin
  select * into p from profiles where handle = ltrim(lower(trim(p_handle)), '@');
  if not found or not p.profile_public then return null; end if;
  if me is not null and exists (select 1 from blocks where (blocker = me and blocked = p.id) or (blocker = p.id and blocked = me)) then
    return null; end if;
  return jsonb_build_object(
    'name', p.name, 'handle', p.handle,
    'brands', coalesce((select jsonb_agg(brand_id order by brand_id) from brand_follows where user_id = p.id), '[]'::jsonb),
    'lists', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'kind', l.kind, 'items', coalesce((
        select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'brand', i.brand, 'url', i.url, 'imageUrl', i.image_url,
                                            'price', i.price, 'currency', i.currency, 'note', i.note) order by i.added_at desc)
          from (select * from items where list_id = l.id and not archived and status = 'wanted' order by added_at desc limit 50) i), '[]'::jsonb))
        order by l.created_at)
      from (select * from lists where owner_id = p.id and visibility = 'public' and not archived order by created_at limit 20) l), '[]'::jsonb));
end $$;

create function public.block_user(p_handle text) returns void
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into t from profiles where handle = ltrim(lower(trim(p_handle)), '@');
  if t is null or t = auth.uid() then return; end if;
  insert into blocks(blocker, blocked) values (auth.uid(), t) on conflict do nothing;
end $$;

create function public.unblock_user(p_handle text) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from blocks where blocker = auth.uid() and blocked = (select id from profiles where handle = ltrim(lower(trim(p_handle)), '@'));
end $$;

create function public.my_blocks() returns table(handle text, name text)
language sql security definer stable set search_path = public as $$
  select p.handle, p.name from blocks b join profiles p on p.id = b.blocked where b.blocker = auth.uid() order by b.created_at desc;
$$;

create function public.report_user(p_handle text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into t from profiles where handle = ltrim(lower(trim(p_handle)), '@');
  if t is null or t = auth.uid() then return; end if;
  if (select count(*) from reports where reporter = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many reports'; end if;
  insert into reports(reporter, target, reason) values (auth.uid(), t, left(trim(p_reason), 500));
end $$;

revoke all on function public.my_profile(), public.handle_available(text), public.get_public_profile(text),
  public.block_user(text), public.unblock_user(text), public.my_blocks(), public.report_user(text, text) from public;
grant execute on function public.get_public_profile(text) to anon, authenticated;
grant execute on function public.my_profile(), public.handle_available(text), public.block_user(text),
  public.unblock_user(text), public.my_blocks(), public.report_user(text, text) to authenticated;
