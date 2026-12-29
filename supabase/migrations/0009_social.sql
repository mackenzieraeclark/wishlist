-- Friends & family (connections), profile photos, and groups that share a list.
-- Everything here is reachable ONLY through the functions below; the tables have no client grants and RLS is on.
-- Defaults are chosen for safety (many users are teenagers): photos are private unless the owner opts in,
-- people are found by exact handle only, groups are join-by-invite-link only, and blocks are respected everywhere.

create function public._handle(p_handle text) returns text language sql immutable as $$ select ltrim(lower(trim(p_handle)), '@') $$;
create function public._blocked(a uuid, b uuid) returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from blocks where (blocker = a and blocked = b) or (blocker = b and blocked = a));
$$;

-- ================= connections (friends and family) =================
create table public.connections (
  requester uuid not null references public.profiles(id) on delete cascade,
  addressee uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (requester <> addressee)
);
create unique index connections_pair on public.connections (least(requester, addressee), greatest(requester, addressee));
alter table public.connections enable row level security;
revoke all on public.connections from anon, authenticated;

create function public._connected(a uuid, b uuid) returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from connections where status = 'accepted'
                   and ((requester = a and addressee = b) or (requester = b and addressee = a)));
$$;

-- blocking someone ends the connection
create function public._blocks_drop_connection() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from connections where (requester = new.blocker and addressee = new.blocked) or (requester = new.blocked and addressee = new.blocker);
  return new;
end $$;
create trigger blocks_drop_connection after insert on public.blocks for each row execute function public._blocks_drop_connection();

create function public.request_connection(p_handle text) returns text   -- 'sent' | 'connected'
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t uuid; c connections;
begin
  if me is null then raise exception 'not signed in'; end if;
  if (select handle from profiles where id = me) is null then raise exception 'set a handle first'; end if;
  select id into t from profiles where handle = _handle(p_handle) and suspended_at is null;
  if t is null or t = me or _blocked(me, t) then raise exception 'no such user' using errcode = 'P0002'; end if;  -- blocked reads the same as unknown
  select * into c from connections where least(requester, addressee) = least(me, t) and greatest(requester, addressee) = greatest(me, t);
  if found then
    if c.status = 'accepted' then return 'connected'; end if;
    if c.requester = t then   -- they already asked me: asking back accepts
      update connections set status = 'accepted', responded_at = now() where requester = t and addressee = me; return 'connected'; end if;
    return 'sent';
  end if;
  if (select count(*) from connections where requester = me and created_at > now() - interval '1 day') >= 20 then raise exception 'too many requests'; end if;
  insert into connections(requester, addressee) values (me, t);
  return 'sent';
end $$;

create function public.respond_connection(p_requester uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_accept then
    update connections set status = 'accepted', responded_at = now() where requester = p_requester and addressee = auth.uid() and status = 'pending';
  else
    delete from connections where requester = p_requester and addressee = auth.uid() and status = 'pending';
  end if;
  if not found then raise exception 'no such request'; end if;
end $$;

create function public.remove_connection(p_other uuid) returns void   -- unfriend, or cancel a request you sent
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from connections where (requester = auth.uid() and addressee = p_other) or (requester = p_other and addressee = auth.uid());
end $$;

create function public.my_connections() returns jsonb
language sql security definer stable set search_path = public as $$
  with me as (select auth.uid() as id),
  rel as (
    select case when c.requester = me.id then c.addressee else c.requester end as other,
           c.status, (c.requester = me.id) as mine
      from connections c, me where me.id in (c.requester, c.addressee)
  ), p as (
    select p.id, p.name, p.handle, rel.status, rel.mine from rel join profiles p on p.id = rel.other
     where p.suspended_at is null and not _blocked((select id from me), p.id)
  )
  select jsonb_build_object(
    'friends',  coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'handle', handle) order by name) from p where status = 'accepted'), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'handle', handle) order by name) from p where status = 'pending' and not mine), '[]'::jsonb),
    'outgoing', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'handle', handle) order by name) from p where status = 'pending' and mine), '[]'::jsonb));
$$;

-- ================= profile photos =================
alter table public.profiles add column avatar_public boolean not null default false;
grant update (avatar_public) on public.profiles to authenticated;
create table public.avatars (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  data bytea not null check (octet_length(data) between 100 and 120000),
  updated_at timestamptz not null default now()
);
alter table public.avatars enable row level security;
revoke all on public.avatars from anon, authenticated;

create function public.set_avatar(p_base64 text) returns void   -- a small JPEG (the app resizes to 256px)
language plpgsql security definer set search_path = public as $$
declare d bytea;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if length(p_base64) > 170000 then raise exception 'photo too large'; end if;
  begin d := decode(p_base64, 'base64'); exception when others then raise exception 'not a valid photo'; end;
  if octet_length(d) < 100 or substring(d from 1 for 3) <> '\xffd8ff'::bytea then raise exception 'photo must be a JPEG'; end if;
  insert into avatars(user_id, data) values (auth.uid(), d) on conflict (user_id) do update set data = excluded.data, updated_at = now();
end $$;
create function public.clear_avatar() returns void language sql security definer set search_path = public as $$
  delete from avatars where user_id = auth.uid();
$$;

create function public._share_group(a uuid, b uuid) returns boolean language sql security definer stable set search_path = public as $$
  select false;   -- replaced below once the group tables exist
$$;
create function public._can_see_avatar(viewer uuid, target uuid) returns boolean language plpgsql security definer stable set search_path = public as $$
declare p profiles;
begin
  select * into p from profiles where id = target;
  if not found then return false; end if;
  if viewer is not null and viewer = target then return true; end if;
  if p.suspended_at is not null then return false; end if;
  if viewer is not null and _blocked(viewer, target) then return false; end if;
  if p.avatar_public and p.profile_public and p.handle is not null then return true; end if;
  return viewer is not null and (_connected(viewer, target) or _share_group(viewer, target));
end $$;
create function public.get_avatars(p_ids uuid[]) returns table(id uuid, uri text)
language sql security definer stable set search_path = public as $$
  select a.user_id, 'data:image/jpeg;base64,' || translate(encode(a.data, 'base64'), E'\n', '')
    from avatars a where a.user_id = any (p_ids[1:100]) and _can_see_avatar(auth.uid(), a.user_id);
$$;

create or replace function public.my_profile() returns jsonb
language sql security definer stable set search_path = public as $$
  select jsonb_build_object('name', name, 'handle', coalesce(handle,''), 'is_plus', is_plus, 'profile_public', profile_public,
                            'avatar_public', avatar_public, 'has_avatar', exists (select 1 from avatars where user_id = profiles.id))
    from profiles where id = auth.uid();
$$;

-- the public profile may show the photo only if its owner opted in
create or replace function public.get_public_profile(p_handle text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p profiles; me uuid := auth.uid();
begin
  select * into p from profiles where handle = ltrim(lower(trim(p_handle)), '@');
  if not found or not p.profile_public or p.suspended_at is not null then return null; end if;
  if me is not null and exists (select 1 from blocks where (blocker = me and blocked = p.id) or (blocker = p.id and blocked = me)) then
    return null; end if;
  return jsonb_build_object(
    'name', p.name, 'handle', p.handle,
    'avatar', (select 'data:image/jpeg;base64,' || translate(encode(a.data, 'base64'), E'\n', '') from avatars a where a.user_id = p.id and p.avatar_public),
    'brands', coalesce((select jsonb_agg(brand_id order by brand_id) from brand_follows where user_id = p.id), '[]'::jsonb),
    'lists', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'kind', l.kind, 'items', coalesce((
        select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'brand', i.brand, 'url', i.url, 'imageUrl', i.image_url,
                                            'price', i.price, 'currency', i.currency, 'note', i.note) order by i.added_at desc)
          from (select * from items where list_id = l.id and not archived and status = 'wanted' order by added_at desc limit 50) i), '[]'::jsonb))
        order by l.created_at)
      from (select * from lists where owner_id = p.id and visibility = 'public' and not archived order by created_at limit 20) l), '[]'::jsonb));
end $$;

-- moderators can look at and remove a photo (the queue page shows it next to the report)
create function public.mod_avatar(p_target uuid) returns text
language plpgsql security definer stable set search_path = public as $$
begin
  perform _require_moderator();
  return (select 'data:image/jpeg;base64,' || translate(encode(data, 'base64'), E'\n', '') from avatars where user_id = p_target);
end $$;
create function public.mod_remove_avatar(p_target uuid, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_moderator();
  delete from avatars where user_id = p_target;
  update profiles set avatar_public = false where id = p_target;
  insert into mod_actions(moderator, target, action, note) values (auth.uid(), p_target, 'action', left('photo removed. ' || coalesce(p_note, ''), 500));
end $$;

-- ================= groups =================
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  kind text not null check (kind in ('shared','registry','family','secret_santa','white_elephant')),
  split_costs boolean not null default false,      -- roommates: show who paid and who owes whom
  hide_purchases boolean not null default false,   -- surprise: you can't see whether your own wishes were bought
  budget numeric(10,2) check (budget is null or budget >= 0),
  currency text not null default 'USD',
  event_date date,
  drawn_at timestamptz,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user on public.group_members(user_id);
create table public.group_items (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  added_by uuid references public.profiles(id) on delete set null,
  wish_for uuid references public.profiles(id) on delete cascade,     -- whose wish; null = for the whole group (roommates)
  title text not null check (length(title) between 1 and 200),
  brand text not null default '' check (length(brand) <= 100),
  url text not null default '' check (url = '' or url ~* '^https?://'),
  image_url text check (image_url is null or image_url ~* '^https?://'),
  price numeric(10,2) check (price is null or price >= 0),
  currency text not null default 'USD',
  note text not null default '' check (length(note) <= 300),
  added_at timestamptz not null default now(),
  status text not null default 'wanted' check (status in ('wanted','purchased')),
  purchased_by uuid references public.profiles(id) on delete set null,
  paid numeric(10,2) check (paid is null or paid >= 0),
  purchased_at timestamptz
);
create index group_items_group on public.group_items(group_id);
create table public.group_invites (
  token text primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  expires_at timestamptz not null default now() + interval '14 days',
  max_uses int not null default 25 check (max_uses between 1 and 100),
  uses int not null default 0,
  revoked boolean not null default false
);
create table public.group_assignments (
  group_id uuid not null references public.groups(id) on delete cascade,
  giver uuid not null references public.profiles(id) on delete cascade,
  receiver uuid not null references public.profiles(id) on delete cascade,
  primary key (group_id, giver), unique (group_id, receiver), check (giver <> receiver)
);
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_items enable row level security;
alter table public.group_invites enable row level security;
alter table public.group_assignments enable row level security;
revoke all on public.groups, public.group_members, public.group_items, public.group_invites, public.group_assignments from anon, authenticated;

create or replace function public._share_group(a uuid, b uuid) returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from group_members x join group_members y on x.group_id = y.group_id where x.user_id = a and y.user_id = b);
$$;
create function public._is_member(g uuid, u uuid) returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from group_members where group_id = g and user_id = u);
$$;
create function public._group_for_member(p_id uuid) returns groups language plpgsql security definer stable set search_path = public as $$
declare g groups;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into g from groups where id = p_id;
  if not found or not _is_member(p_id, auth.uid()) then raise exception 'no such group' using errcode = 'P0002'; end if;
  return g;
end $$;
create function public._group_for_owner(p_id uuid) returns groups language plpgsql security definer stable set search_path = public as $$
declare g groups;
begin
  g := _group_for_member(p_id);
  if g.owner_id <> auth.uid() then raise exception 'only the organiser can do that' using errcode = '42501'; end if;
  return g;
end $$;

create function public.create_group(p_name text, p_kind text, p_budget numeric default null, p_event_date date default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare id uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if (select count(*) from groups where owner_id = auth.uid() and not archived) >= 10 then raise exception 'too many groups'; end if;
  insert into groups(owner_id, name, kind, split_costs, hide_purchases, budget, event_date)
    values (auth.uid(), trim(p_name), p_kind, p_kind = 'shared', p_kind in ('family','secret_santa'), p_budget, p_event_date) returning groups.id into id;
  insert into group_members(group_id, user_id, role) values (id, auth.uid(), 'owner');
  return id;
end $$;

create function public.update_group(p_id uuid, p_name text, p_budget numeric, p_event_date date, p_archived boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _group_for_owner(p_id);
  update groups set name = trim(p_name), budget = p_budget, event_date = p_event_date, archived = p_archived where id = p_id;
end $$;
create function public.delete_group(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin perform _group_for_owner(p_id); delete from groups where id = p_id; end $$;

create function public.my_groups() returns jsonb language sql security definer stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'kind', g.kind, 'archived', g.archived, 'eventDate', g.event_date,
           'isOwner', g.owner_id = auth.uid(), 'memberCount', (select count(*) from group_members where group_id = g.id)) order by g.created_at desc), '[]'::jsonb)
    from groups g join group_members m on m.group_id = g.id where m.user_id = auth.uid();
$$;

create function public.get_group(p_id uuid) returns jsonb
language plpgsql security definer stable set search_path = public as $$
declare me uuid := auth.uid(); g groups; giftee uuid; n int; total numeric;
begin
  g := _group_for_member(p_id);
  select receiver into giftee from group_assignments where group_id = p_id and giver = me;
  select count(*) into n from group_members where group_id = p_id;
  select coalesce(sum(paid), 0) into total from group_items where group_id = p_id and status = 'purchased';
  return jsonb_build_object(
    'id', g.id, 'name', g.name, 'kind', g.kind, 'splitCosts', g.split_costs, 'hidePurchases', g.hide_purchases,
    'budget', g.budget, 'currency', g.currency, 'eventDate', g.event_date, 'archived', g.archived, 'isOwner', g.owner_id = me, 'me', me,
    'members', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'handle', p.handle, 'role', m.role) order by m.joined_at), '[]'::jsonb)
                  from group_members m join profiles p on p.id = m.user_id where m.group_id = p_id),
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                'id', i.id, 'title', i.title, 'brand', i.brand, 'url', i.url, 'imageUrl', i.image_url, 'price', i.price, 'currency', i.currency, 'note', i.note,
                'wishFor', i.wish_for, 'addedBy', i.added_by,
                -- surprise mode: the person the gift is for never learns whether it was bought
                'status', case when g.hide_purchases and i.wish_for = me then 'wanted' else i.status end,
                'purchasedBy', case when g.hide_purchases and i.wish_for = me then null else i.purchased_by end,
                'paid', case when g.hide_purchases and i.wish_for = me then null else i.paid end) order by i.added_at desc), '[]'::jsonb)
                from group_items i where i.group_id = p_id
                 and (g.kind <> 'secret_santa' or i.wish_for = me or (giftee is not null and i.wish_for = giftee))),
    'split', case when g.split_costs then jsonb_build_object('total', total, 'perPerson', round(total / n, 2), 'balances',
                (select jsonb_agg(jsonb_build_object('userId', m.user_id, 'paid', coalesce(s.paid, 0), 'net', round(coalesce(s.paid, 0) - total / n, 2)) order by m.joined_at)
                   from group_members m left join (select purchased_by, sum(paid) paid from group_items where group_id = p_id and status = 'purchased' group by 1) s
                     on s.purchased_by = m.user_id where m.group_id = p_id)) end,
    'santa', case when g.kind = 'secret_santa' then jsonb_build_object('drawn', g.drawn_at is not null,
                'giftee', (select jsonb_build_object('id', id, 'name', name, 'handle', handle) from profiles where id = giftee)) end);
end $$;

create function public.add_group_item(p_group uuid, p_title text, p_brand text, p_url text, p_image_url text, p_price numeric, p_currency text, p_note text, p_for uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g groups; target uuid; id uuid;
begin
  g := _group_for_member(p_group);
  if g.archived then raise exception 'this group is archived'; end if;
  if (select count(*) from group_items where group_id = p_group) >= 300 then raise exception 'this list is full'; end if;
  if g.kind = 'shared' then target := null;                                    -- roommates: items belong to the household
  elsif g.kind = 'registry' then
    if g.owner_id <> me then raise exception 'only the organiser adds to this list' using errcode = '42501'; end if;
    target := g.owner_id;
  else
    target := coalesce(p_for, me);
    if target <> me and g.owner_id <> me then raise exception 'you can only add your own wishes' using errcode = '42501'; end if;  -- the organiser (e.g. a parent) may add for others
    if target <> me and g.kind <> 'family' then raise exception 'you can only add your own wishes' using errcode = '42501'; end if;
    if not _is_member(p_group, target) then raise exception 'not a member'; end if;
  end if;
  insert into group_items(group_id, added_by, wish_for, title, brand, url, image_url, price, currency, note)
    values (p_group, me, target, trim(p_title), coalesce(p_brand, ''), coalesce(p_url, ''), nullif(p_image_url, ''), p_price, coalesce(nullif(p_currency, ''), 'USD'), coalesce(p_note, ''))
    returning group_items.id into id;
  return id;
end $$;

create function public.remove_group_item(p_item uuid) returns void
language plpgsql security definer set search_path = public as $$
declare i group_items; g groups;
begin
  select * into i from group_items where id = p_item;
  if not found then return; end if;
  g := _group_for_member(i.group_id);
  if auth.uid() not in (coalesce(i.added_by, g.owner_id), coalesce(i.wish_for, g.owner_id), g.owner_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  delete from group_items where id = p_item;
end $$;

-- Mark an item bought (with what you paid, for cost splitting), or undo it.
create function public.set_group_item_bought(p_item uuid, p_bought boolean, p_paid numeric default null) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); i group_items; g groups;
begin
  select * into i from group_items where id = p_item;
  if not found then raise exception 'no such item'; end if;
  g := _group_for_member(i.group_id);
  if g.kind <> 'shared' and i.wish_for = me then raise exception 'you cannot mark your own wish as bought' using errcode = '42501'; end if;
  if g.kind = 'secret_santa' and not exists (select 1 from group_assignments where group_id = g.id and giver = me and receiver = i.wish_for) then
    raise exception 'that is not your person' using errcode = '42501'; end if;
  if p_bought then
    if i.status = 'purchased' and i.purchased_by is distinct from me then raise exception 'already bought'; end if;
    update group_items set status = 'purchased', purchased_by = me, paid = coalesce(p_paid, i.price), purchased_at = now() where id = p_item;
  else
    if i.status = 'purchased' and i.purchased_by is distinct from me and g.owner_id <> me then raise exception 'only the buyer can undo this' using errcode = '42501'; end if;
    update group_items set status = 'wanted', purchased_by = null, paid = null, purchased_at = null where id = p_item;
  end if;
end $$;

-- ---- invites and membership ----
create function public.create_group_invite(p_group uuid, p_max_uses int default 25) returns text
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  perform _group_for_owner(p_group);
  t := translate(encode(gen_random_bytes(18), 'base64'), '+/', '-_');
  insert into group_invites(token, group_id, created_by, max_uses) values (t, p_group, auth.uid(), least(greatest(p_max_uses, 1), 100));
  return t;
end $$;
create function public.revoke_group_invites(p_group uuid) returns void language plpgsql security definer set search_path = public as $$
begin perform _group_for_owner(p_group); update group_invites set revoked = true where group_id = p_group; end $$;

-- What someone sees before deciding to join. Works without an account; reveals no member list or items.
create function public.preview_group_invite(p_token text) returns jsonb
language sql security definer stable set search_path = public as $$
  select jsonb_build_object('groupName', g.name, 'kind', g.kind, 'ownerName', o.name,
           'memberCount', (select count(*) from group_members where group_id = g.id), 'full', (select count(*) from group_members where group_id = g.id) >= 30)
    from group_invites i join groups g on g.id = i.group_id join profiles o on o.id = g.owner_id
   where i.token = p_token and not i.revoked and i.expires_at > now() and i.uses < i.max_uses and not g.archived and o.suspended_at is null;
$$;

create function public._member_cap_ok(p_group uuid) returns boolean language sql security definer stable set search_path = public as $$
  select (select count(*) from group_members where group_id = p_group) < 30;
$$;

create function public.join_group(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); inv group_invites; g groups;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into inv from group_invites where token = p_token for update;
  if not found or inv.revoked or inv.expires_at <= now() then raise exception 'this invite is not valid any more'; end if;
  select * into g from groups where id = inv.group_id;
  if g.archived then raise exception 'this invite is not valid any more'; end if;
  if _is_member(g.id, me) then return g.id; end if;
  if inv.uses >= inv.max_uses then raise exception 'this invite is not valid any more'; end if;
  if not _member_cap_ok(g.id) then raise exception 'this group is full'; end if;
  if exists (select 1 from group_members m where m.group_id = g.id and _blocked(me, m.user_id)) then raise exception 'you cannot join this group'; end if;
  if (select count(*) from group_members where user_id = me and joined_at > now() - interval '1 day') >= 20 then raise exception 'too many groups joined today'; end if;
  if g.kind = 'secret_santa' and g.drawn_at is not null then raise exception 'the draw has already happened'; end if;
  insert into group_members(group_id, user_id) values (g.id, me);
  update group_invites set uses = uses + 1 where token = p_token;
  return g.id;
end $$;

-- The organiser can add people they are already connected with, without a link.
create function public.add_group_member(p_group uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g groups;
begin
  g := _group_for_owner(p_group);
  if not _connected(auth.uid(), p_user) then raise exception 'you can only add people you are connected with'; end if;
  if (select suspended_at from profiles where id = p_user) is not null then raise exception 'no such user'; end if;
  if _is_member(p_group, p_user) then return; end if;
  if not _member_cap_ok(p_group) then raise exception 'this group is full'; end if;
  if exists (select 1 from group_members m where m.group_id = p_group and _blocked(p_user, m.user_id)) then raise exception 'you cannot add this person'; end if;
  if g.kind = 'secret_santa' and g.drawn_at is not null then raise exception 'the draw has already happened'; end if;
  insert into group_members(group_id, user_id) values (p_group, p_user);
end $$;

create function public._drop_member(p_group uuid, p_user uuid) returns void language plpgsql security definer set search_path = public as $$
declare g groups;
begin
  select * into g from groups where id = p_group;
  delete from group_members where group_id = p_group and user_id = p_user;
  delete from group_items where group_id = p_group and wish_for = p_user;           -- their wishes go with them
  if g.drawn_at is not null then                                                      -- the draw is no longer valid: the organiser draws again
    delete from group_assignments where group_id = p_group; update groups set drawn_at = null where id = p_group; end if;
end $$;
create function public.leave_group(p_group uuid) returns void language plpgsql security definer set search_path = public as $$
declare g groups;
begin
  g := _group_for_member(p_group);
  if g.owner_id = auth.uid() then raise exception 'the organiser cannot leave; delete the group instead'; end if;
  perform _drop_member(p_group, auth.uid());
end $$;
create function public.remove_group_member(p_group uuid, p_user uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  perform _group_for_owner(p_group);
  if p_user = auth.uid() then raise exception 'use delete group'; end if;
  perform _drop_member(p_group, p_user);
end $$;

-- Secret Santa: a random cycle through the members, so nobody draws themselves and everyone is drawn once.
-- Only each giver can read their own assignment (get_group); the organiser cannot see anyone else's.
create function public.draw_secret_santa(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g groups; ids uuid[]; n int;
begin
  g := _group_for_owner(p_group);
  if g.kind <> 'secret_santa' then raise exception 'not a secret santa group'; end if;
  select array_agg(user_id order by random()) into ids from group_members where group_id = p_group;
  n := array_length(ids, 1);
  if n < 3 then raise exception 'you need at least 3 people to draw'; end if;
  delete from group_assignments where group_id = p_group;
  for k in 1..n loop
    insert into group_assignments(group_id, giver, receiver) values (p_group, ids[k], ids[k % n + 1]);
  end loop;
  update groups set drawn_at = now() where id = p_group;
end $$;

revoke all on function
  public._handle(text), public._blocked(uuid, uuid), public._connected(uuid, uuid), public._blocks_drop_connection(),
  public._share_group(uuid, uuid), public._can_see_avatar(uuid, uuid), public._is_member(uuid, uuid), public._group_for_member(uuid), public._group_for_owner(uuid),
  public._member_cap_ok(uuid), public._drop_member(uuid, uuid),
  public.request_connection(text), public.respond_connection(uuid, boolean), public.remove_connection(uuid), public.my_connections(),
  public.set_avatar(text), public.clear_avatar(), public.get_avatars(uuid[]), public.mod_avatar(uuid), public.mod_remove_avatar(uuid, text),
  public.create_group(text, text, numeric, date), public.update_group(uuid, text, numeric, date, boolean), public.delete_group(uuid), public.my_groups(), public.get_group(uuid),
  public.add_group_item(uuid, text, text, text, text, numeric, text, text, uuid), public.remove_group_item(uuid), public.set_group_item_bought(uuid, boolean, numeric),
  public.create_group_invite(uuid, int), public.revoke_group_invites(uuid), public.preview_group_invite(text), public.join_group(text),
  public.add_group_member(uuid, uuid), public.leave_group(uuid), public.remove_group_member(uuid, uuid), public.draw_secret_santa(uuid) from public;
grant execute on function
  public.request_connection(text), public.respond_connection(uuid, boolean), public.remove_connection(uuid), public.my_connections(),
  public.set_avatar(text), public.clear_avatar(), public.mod_avatar(uuid), public.mod_remove_avatar(uuid, text),
  public.create_group(text, text, numeric, date), public.update_group(uuid, text, numeric, date, boolean), public.delete_group(uuid), public.my_groups(), public.get_group(uuid),
  public.add_group_item(uuid, text, text, text, text, numeric, text, text, uuid), public.remove_group_item(uuid), public.set_group_item_bought(uuid, boolean, numeric),
  public.create_group_invite(uuid, int), public.revoke_group_invites(uuid), public.join_group(text),
  public.add_group_member(uuid, uuid), public.leave_group(uuid), public.remove_group_member(uuid, uuid), public.draw_secret_santa(uuid) to authenticated;
grant execute on function public.get_avatars(uuid[]), public.preview_group_invite(text) to anon, authenticated;
