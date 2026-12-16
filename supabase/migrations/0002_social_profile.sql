-- Social sign-in: seed the profile name from the provider (Google sends full_name / name).
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, name)
    values (new.id, left(coalesce(nullif(new.raw_user_meta_data->>'full_name',''), nullif(new.raw_user_meta_data->>'name',''), ''), 100))
    on conflict do nothing;
  insert into addresses(owner_id) values (new.id) on conflict do nothing;
  return new;
end $$;
