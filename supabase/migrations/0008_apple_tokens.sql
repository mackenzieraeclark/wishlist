-- Sign in with Apple refresh tokens, kept only so we can revoke them with Apple when the account is deleted.
-- Server-only: RLS is on with no policies and clients have no grants. Only edge functions (service_role) touch it.
create table public.apple_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  refresh_token text not null,
  created_at timestamptz not null default now()
);
alter table public.apple_tokens enable row level security;
revoke all on public.apple_tokens from anon, authenticated;
grant select, insert, update, delete on public.apple_tokens to service_role;
