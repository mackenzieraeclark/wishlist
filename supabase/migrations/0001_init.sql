-- WishList schema. Rules that matter (list limit, plus-only features, privacy) are enforced here,
-- not in the app, so a modified client cannot bypass them.
create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  handle text unique check (handle ~ '^[a-z0-9_.]{3,30}$'),
  is_plus boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.addresses (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  name text not null default '', line1 text not null default '', line2 text not null default '',
  city text not null default '', region text not null default '', postal text not null default '',
  country text not null default 'US', phone text not null default ''
);

create table public.brand_follows (
  user_id uuid not null references public.profiles(id) on delete cascade,
  brand_id text not null,
  primary key (user_id, brand_id)
);

create table public.lists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  kind text not null default 'general' check (kind in ('general','birthday','holiday','wedding','baby')),
  visibility text not null default 'public' check (visibility in ('public','private')),
  access_code text not null default upper(substr(translate(encode(gen_random_bytes(6),'base64'),'+/=01OIl','XYZ23456'),1,6)),
  archived boolean not null default false,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists(id) on delete cascade,
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  brand text not null default '',
  url text not null default '',
  image_url text,
  price numeric(12,2) check (price is null or price >= 0),
  currency text not null default 'USD',
  note text not null default '',
  status text not null default 'wanted' check (status in ('wanted','purchased','declined')),
  archived boolean not null default false,
  added_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index items_list_idx on public.items(list_id);

create table public.shares (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists(id) on delete cascade,
  token text not null unique default encode(gen_random_bytes(16),'hex'),
  address_snapshot jsonb not null,
  failed_attempts int not null default 0,
  last_failed_at timestamptz,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table public.fulfilments (
  id uuid primary key default gen_random_uuid(),
  share_id uuid not null references public.shares(id) on delete cascade,
  idempotency_key text not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  unique (share_id, idempotency_key)
);

-- ---------- triggers ----------
create function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger items_touch before update on public.items for each row execute function public.touch_updated_at();

create function public.enforce_list_rules() returns trigger language plpgsql security definer set search_path = public as $$
declare plus boolean; active int;
begin
  select is_plus into plus from profiles where id = new.owner_id;
  if new.visibility = 'private' and not coalesce(plus,false) then
    raise exception 'private lists require plus' using errcode = 'P0001', hint = 'premium';
  end if;
  -- a code seen while the list was public must not unlock it once it turns private
  if tg_op = 'UPDATE' and new.visibility = 'private' and old.visibility = 'public' then
    new.access_code := upper(substr(translate(encode(gen_random_bytes(6),'base64'),'+/=01OIl','XYZ23456'),1,6));
  end if;
  if not new.archived and (tg_op = 'INSERT' or old.archived) and not coalesce(plus,false) then
    select count(*) into active from lists where owner_id = new.owner_id and not archived and id <> new.id;
    if active >= 3 then raise exception 'free plan allows 3 active lists' using errcode = 'P0001', hint = 'limit'; end if;
  end if;
  return new;
end $$;
create trigger lists_rules before insert or update on public.lists for each row execute function public.enforce_list_rules();

-- items always carry their list's owner; stops writing into someone else's list
create function public.enforce_item_owner() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from lists where id = new.list_id and owner_id = new.owner_id) then
    raise exception 'list does not belong to owner';
  end if;
  return new;
end $$;
create trigger items_owner before insert or update of list_id, owner_id on public.items for each row execute function public.enforce_item_owner();

-- profile row appears on sign-up
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id) values (new.id) on conflict do nothing;
  insert into addresses(owner_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------- row level security ----------
alter table public.profiles enable row level security;
alter table public.addresses enable row level security;
alter table public.brand_follows enable row level security;
alter table public.lists enable row level security;
alter table public.items enable row level security;
alter table public.shares enable row level security;
alter table public.fulfilments enable row level security;

create policy profiles_read on public.profiles for select using (true);
create policy profiles_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

create policy addresses_owner on public.addresses for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy follows_read on public.brand_follows for select using (true);
create policy follows_write on public.brand_follows for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy lists_owner on public.lists for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
-- others may see public lists only, and never the access_code column (see grants)
create policy lists_public on public.lists for select using (visibility = 'public' and not archived);

create policy items_owner on public.items for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy items_public on public.items for select using (
  not archived and exists (select 1 from public.lists l where l.id = list_id and l.visibility = 'public' and not l.archived));

create policy shares_owner on public.shares for select using (exists (select 1 from public.lists l where l.id = list_id and l.owner_id = auth.uid()));
-- fulfilments: no policies = no direct access; only security-definer functions touch them

-- ---------- grants ----------
revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant update (name, handle) on public.profiles to authenticated;   -- is_plus is server-only
grant select, insert, update, delete on public.addresses to authenticated;
grant select on public.brand_follows to anon, authenticated;
grant insert, delete on public.brand_follows to authenticated;
grant select (id, owner_id, name, kind, visibility, archived, sent_at, created_at) on public.lists to anon;
grant select, insert, update, delete on public.lists to authenticated;
grant select on public.items to anon;
grant select, insert, update, delete on public.items to authenticated;
grant select on public.shares to authenticated;

-- ---------- share / buyer RPCs (callable without an account) ----------
create function public.create_share(p_list_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare a addresses; tok text;
begin
  if auth.uid() is null or not exists (select 1 from lists where id = p_list_id and owner_id = auth.uid()) then
    raise exception 'not found'; end if;
  select * into a from addresses where owner_id = auth.uid();
  if a.line1 = '' or a.postal = '' then raise exception 'shipping address required' using hint = 'address'; end if;
  insert into shares(list_id, address_snapshot)
    values (p_list_id, jsonb_build_object('name',a.name,'line1',a.line1,'line2',a.line2,'city',a.city,'region',a.region,'postal',a.postal,'country',a.country,'phone',a.phone))
    returning token into tok;
  update lists set sent_at = coalesce(sent_at, now()) where id = p_list_id;
  return tok;
end $$;

create function public.revoke_share(p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update shares s set revoked_at = now()
   where s.token = p_token and exists (select 1 from lists l where l.id = s.list_id and l.owner_id = auth.uid());
end $$;

-- Shared by get_shared / fulfil_share. Returns share id or a reason code.
create function public._check_share(p_token text, p_code text, out share_id uuid, out err text)
language plpgsql security definer set search_path = public as $$
declare s shares; l lists;
begin
  select * into s from shares where token = p_token for update;
  if not found or s.revoked_at is not null then err := 'not_found'; return; end if;
  select * into l from lists where id = s.list_id;
  if l.archived then err := 'not_found'; return; end if;
  if l.visibility = 'private' then
    if s.failed_attempts >= 10 and s.last_failed_at > now() - interval '15 minutes' then err := 'locked'; return; end if;
    if p_code is null or upper(trim(p_code)) <> l.access_code then
      update shares set failed_attempts = case when last_failed_at < now() - interval '15 minutes' then 1 else failed_attempts + 1 end,
                        last_failed_at = now() where id = s.id;
      err := case when p_code is null then 'code_required' else 'bad_code' end; return;
    end if;
    update shares set failed_attempts = 0 where id = s.id;
  end if;
  share_id := s.id;
end $$;

create function public.get_shared(p_token text, p_code text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c record; s shares; l lists; o profiles; items_json jsonb;
begin
  select * into c from _check_share(p_token, p_code);
  if c.err is not null then return jsonb_build_object('error', c.err); end if;
  select * into s from shares where id = c.share_id;
  select * into l from lists where id = s.list_id;
  select * into o from profiles where id = l.owner_id;
  select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'title',i.title,'brand',i.brand,'url',i.url,'imageUrl',i.image_url,
           'price',i.price,'currency',i.currency,'note',i.note) order by i.added_at), '[]'::jsonb)
    into items_json from items i where i.list_id = l.id and not i.archived and i.status = 'wanted';
  return jsonb_build_object('code', p_token, 'listName', l.name, 'ownerName', o.name, 'ownerHandle', coalesce(o.handle,''),
                            'ships', s.address_snapshot, 'items', items_json);
end $$;

-- First writer wins per item, so two buyers can't both claim a gift. Safe to retry with the same key.
create function public.fulfil_share(p_token text, p_code text, p_purchased uuid[], p_declined uuid[], p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c record; prior jsonb; res jsonb; bought uuid[]; declined uuid[]; taken uuid[];
begin
  if p_key is null or length(p_key) < 8 then raise exception 'idempotency key required'; end if;
  select * into c from _check_share(p_token, p_code);
  if c.err is not null then return jsonb_build_object('error', c.err); end if;
  select result into prior from fulfilments where share_id = c.share_id and idempotency_key = p_key;
  if prior is not null then return prior; end if;

  p_declined := array(select x from unnest(coalesce(p_declined,'{}')) x where x <> all (coalesce(p_purchased,'{}')));
  with u as (update items i set status = 'purchased' from shares s
              where s.id = c.share_id and i.list_id = s.list_id and i.id = any (coalesce(p_purchased,'{}')) and i.status = 'wanted' and not i.archived
              returning i.id) select coalesce(array_agg(id),'{}') into bought from u;
  with u as (update items i set status = 'declined' from shares s
              where s.id = c.share_id and i.list_id = s.list_id and i.id = any (p_declined) and i.status = 'wanted' and not i.archived
              returning i.id) select coalesce(array_agg(id),'{}') into declined from u;
  taken := array(select x from unnest(coalesce(p_purchased,'{}')) x where x <> all (bought));
  res := jsonb_build_object('purchased', to_jsonb(bought), 'declined', to_jsonb(declined), 'alreadyTaken', to_jsonb(taken));
  insert into fulfilments(share_id, idempotency_key, result) values (c.share_id, p_key, res);
  return res;
end $$;

create function public.delete_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.create_share(uuid), public.revoke_share(text), public._check_share(text,text),
  public.get_shared(text,text), public.fulfil_share(text,text,uuid[],uuid[],text), public.delete_account() from public;
grant execute on function public.create_share(uuid), public.revoke_share(text), public.delete_account() to authenticated;
grant execute on function public.get_shared(text,text), public.fulfil_share(text,text,uuid[],uuid[],text) to anon, authenticated;

-- realtime: owner's app hears when a buyer marks items
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.items;
  end if;
end $$;
