-- Moderation: act on user reports (App Store guideline 1.2 expects timely action on reported content).
-- Moderators are listed by hand in SQL (see docs/moderation.md). Nobody can grant themselves the role from the app.
create table public.moderators (user_id uuid primary key references auth.users(id) on delete cascade, created_at timestamptz not null default now());
alter table public.moderators enable row level security;
revoke all on public.moderators from anon, authenticated;

alter table public.reports
  add column status text not null default 'open' check (status in ('open','dismissed','actioned')),
  add column resolved_by uuid references auth.users(id) on delete set null,
  add column resolved_at timestamptz,
  add column note text check (note is null or length(note) <= 500);
create index reports_open_idx on public.reports (created_at) where status = 'open';

-- Append-only log of every moderator action.
create table public.mod_actions (
  id bigint generated always as identity primary key,
  moderator uuid references auth.users(id) on delete set null,
  target uuid references public.profiles(id) on delete set null,
  action text not null check (action in ('dismiss','action','suspend','restore')),
  note text, created_at timestamptz not null default now()
);
alter table public.mod_actions enable row level security;
revoke all on public.mod_actions from anon, authenticated;

alter table public.profiles add column suspended_at timestamptz;   -- not in any client grant: only mod functions write it

create function public.is_moderator() returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from moderators where user_id = auth.uid());
$$;
create function public._require_moderator() returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from moderators where user_id = auth.uid()) then
    raise exception 'not a moderator' using errcode = '42501'; end if;
end $$;

-- A suspended profile can never be public, whatever the owner does.
create function public._suspended_stays_hidden() returns trigger language plpgsql as $$
begin if new.suspended_at is not null then new.profile_public := false; end if; return new; end $$;
create trigger profiles_suspended_hidden before insert or update on public.profiles
  for each row execute function public._suspended_stays_hidden();

-- Same as 0005 plus: suspended profiles read as "not found".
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
    'brands', coalesce((select jsonb_agg(brand_id order by brand_id) from brand_follows where user_id = p.id), '[]'::jsonb),
    'lists', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'kind', l.kind, 'items', coalesce((
        select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'brand', i.brand, 'url', i.url, 'imageUrl', i.image_url,
                                            'price', i.price, 'currency', i.currency, 'note', i.note) order by i.added_at desc)
          from (select * from items where list_id = l.id and not archived and status = 'wanted' order by added_at desc limit 50) i), '[]'::jsonb))
        order by l.created_at)
      from (select * from lists where owner_id = p.id and visibility = 'public' and not archived order by created_at limit 20) l), '[]'::jsonb));
end $$;

-- The queue, oldest first. A moderator sees what a stranger could see (name, handle, public lists), never addresses or private lists.
create function public.mod_list_reports(p_status text default 'open', p_limit int default 50) returns jsonb
language plpgsql security definer stable set search_path = public as $$
begin
  perform _require_moderator();
  if p_status not in ('open','dismissed','actioned') then raise exception 'bad status'; end if;
  return coalesce((select jsonb_agg(x order by (x->>'createdAt')) from (
    select jsonb_build_object(
      'id', r.id, 'createdAt', r.created_at, 'reason', r.reason, 'status', r.status, 'note', r.note, 'resolvedAt', r.resolved_at,
      'reporter', (select handle from profiles where id = r.reporter),
      'target', jsonb_build_object(
        'id', t.id, 'handle', t.handle, 'name', t.name, 'public', t.profile_public, 'suspended', t.suspended_at is not null,
        'reportsOpen', (select count(*) from reports where target = t.id and status = 'open'),
        'reportsTotal', (select count(*) from reports where target = t.id),
        'lists', coalesce((select jsonb_agg(jsonb_build_object('name', l.name, 'items', coalesce((
            select jsonb_agg(i.title order by i.added_at desc) from (select title, added_at from items where list_id = l.id and not archived order by added_at desc limit 12) i), '[]'::jsonb)))
          from (select * from lists where owner_id = t.id and visibility = 'public' and not archived order by created_at limit 10) l), '[]'::jsonb))
    ) x
    from reports r join profiles t on t.id = r.target
    where r.status = p_status
    order by r.created_at limit least(greatest(p_limit, 1), 200)) s), '[]'::jsonb);
end $$;

create function public.mod_resolve_report(p_id uuid, p_outcome text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r reports;
begin
  perform _require_moderator();
  if p_outcome not in ('dismissed','actioned') then raise exception 'bad outcome'; end if;
  update reports set status = p_outcome, resolved_by = auth.uid(), resolved_at = now(), note = left(nullif(trim(p_note), ''), 500)
    where id = p_id and status = 'open' returning * into r;
  if not found then raise exception 'report not open'; end if;
  insert into mod_actions(moderator, target, action, note) values (auth.uid(), r.target, case p_outcome when 'dismissed' then 'dismiss' else 'action' end, left(p_note, 500));
end $$;

-- Suspending hides the profile everywhere and closes the target's open reports as actioned. Restoring does NOT make the profile public again.
create function public.mod_set_suspended(p_target uuid, p_suspended boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_moderator();
  if p_target = auth.uid() then raise exception 'cannot moderate yourself'; end if;
  update profiles set suspended_at = case when p_suspended then now() else null end,
                      profile_public = case when p_suspended then false else profile_public end
    where id = p_target;
  if not found then raise exception 'no such user'; end if;
  if p_suspended then
    update reports set status = 'actioned', resolved_by = auth.uid(), resolved_at = now(), note = coalesce(note, left(nullif(trim(p_note), ''), 500))
      where target = p_target and status = 'open';
  end if;
  insert into mod_actions(moderator, target, action, note) values (auth.uid(), p_target, case when p_suspended then 'suspend' else 'restore' end, left(p_note, 500));
end $$;

revoke all on function public.is_moderator(), public._require_moderator(), public.mod_list_reports(text, int),
  public.mod_resolve_report(uuid, text, text), public.mod_set_suspended(uuid, boolean, text) from public;
grant execute on function public.is_moderator(), public.mod_list_reports(text, int),
  public.mod_resolve_report(uuid, text, text), public.mod_set_suspended(uuid, boolean, text) to authenticated;
grant select on public.moderators, public.mod_actions to service_role;
