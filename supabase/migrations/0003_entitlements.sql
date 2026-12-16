-- Plus entitlement: only the payments webhook (service role) can change it.
alter table public.profiles add column plus_event_ms bigint not null default 0;

-- Applies a subscription state change. Out-of-order or replayed webhooks are ignored via event time.
create function public.apply_entitlement(p_user uuid, p_active boolean, p_event_ms bigint) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update profiles set is_plus = p_active, plus_event_ms = p_event_ms
   where id = p_user and p_event_ms > plus_event_ms;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.apply_entitlement(uuid, boolean, bigint) from public, anon, authenticated;
grant execute on function public.apply_entitlement(uuid, boolean, bigint) to service_role;

-- Lapsed Plus must not lock people out of what they already have, nor expose it:
--  * existing private lists stay private (and stay editable); they can be made public, not re-privated
--  * existing lists beyond the free limit stay; only creating/unarchiving a new one is blocked
create or replace function public.enforce_list_rules() returns trigger language plpgsql security definer set search_path = public as $$
declare plus boolean; active int;
begin
  select is_plus into plus from profiles where id = new.owner_id;
  plus := coalesce(plus, false);
  if new.visibility = 'private' and not plus and (tg_op = 'INSERT' or old.visibility <> 'private') then
    raise exception 'private lists require plus' using errcode = 'P0001', hint = 'premium';
  end if;
  -- a code seen while the list was public must not unlock it once it turns private
  if tg_op = 'UPDATE' and new.visibility = 'private' and old.visibility = 'public' then
    new.access_code := upper(substr(translate(encode(gen_random_bytes(6),'base64'),'+/=01OIl','XYZ23456'),1,6));
  end if;
  if not new.archived and (tg_op = 'INSERT' or old.archived) and not plus then
    select count(*) into active from lists where owner_id = new.owner_id and not archived and id <> new.id;
    if active >= 3 then raise exception 'free plan allows 3 active lists' using errcode = 'P0001', hint = 'limit'; end if;
  end if;
  return new;
end $$;
