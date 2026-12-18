-- Push notifications: device tokens + an outbox written in the same transaction as the purchase.
create table public.push_tokens (
  token text primary key,                       -- Expo push token, unique per app install
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null check (platform in ('ios','android')),
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens(user_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index notifications_unsent_idx on public.notifications(created_at) where sent_at is null;

alter table public.push_tokens enable row level security;
alter table public.notifications enable row level security;
create policy push_tokens_own on public.push_tokens for select using (user_id = auth.uid());
-- notifications: no policies; only the service role (edge function) and security-definer code touch it

revoke all on public.push_tokens, public.notifications from anon, authenticated;
grant select on public.push_tokens to authenticated;
grant select, delete, update on public.push_tokens, public.notifications to service_role;

-- A phone changes hands: the token moves to whoever is signed in now, so the previous owner stops getting pushes.
create function public.register_push_token(p_token text, p_platform text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_token !~ '^(Expo|Exponent)PushToken\[.+\]$' then raise exception 'invalid token'; end if;
  insert into push_tokens(token, user_id, platform) values (p_token, auth.uid(), p_platform)
  on conflict (token) do update set user_id = auth.uid(), platform = excluded.platform, updated_at = now();
end $$;

create function public.unregister_push_token(p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from push_tokens where token = p_token and user_id = auth.uid();
end $$;

-- Edge function calls this: marks rows sent as it claims them, so overlapping runs never double-send.
create function public.claim_notifications(p_limit int default 50) returns setof public.notifications
language plpgsql security definer set search_path = public as $$
begin
  delete from notifications where sent_at < now() - interval '30 days';
  return query
    update notifications n set sent_at = now()
     where n.id in (select id from notifications where sent_at is null order by created_at limit p_limit for update skip locked)
    returning n.*;
end $$;

revoke all on function public.register_push_token(text,text), public.unregister_push_token(text), public.claim_notifications(int) from public, anon, authenticated;
grant execute on function public.register_push_token(text,text), public.unregister_push_token(text) to authenticated;
grant execute on function public.claim_notifications(int) to service_role;

-- fulfil_share, now also telling the list owner. Content is deliberately generic (counts only, no item names)
-- so a lock screen never spoils a gift.
create or replace function public.fulfil_share(p_token text, p_code text, p_purchased uuid[], p_declined uuid[], p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c record; prior jsonb; res jsonb; bought uuid[]; declined uuid[]; taken uuid[]; lst lists;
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

  if cardinality(bought) + cardinality(declined) > 0 then
    select l.* into lst from lists l join shares s on s.list_id = l.id where s.id = c.share_id;
    insert into notifications(user_id, title, body, data) values (
      lst.owner_id,
      'Someone shopped your list',
      left(lst.name, 60) || ': ' || cardinality(bought) || ' bought' ||
        case when cardinality(declined) > 0 then ', ' || cardinality(declined) || ' not bought' else '' end,
      jsonb_build_object('type', 'fulfilment', 'listId', lst.id, 'bought', cardinality(bought), 'declined', cardinality(declined)));
  end if;
  return res;
end $$;
