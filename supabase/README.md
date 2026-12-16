# Supabase setup

1. Create a project at supabase.com.
2. **Schema:** SQL Editor -> paste `migrations/0001_init.sql` -> Run. (Or with the CLI: `supabase link` then `supabase db push`.)
3. **Email codes:** Authentication -> Providers -> Email: on. Authentication -> Email Templates -> "Magic Link": include `{{ .Token }}` in the body so users get a 6-digit code (the app asks for the code, not a link).
4. **App keys:** Settings -> API. Copy the Project URL and the `anon` public key into `.env` (see `.env.example`). Never put the `service_role` key in the app.
5. `npx expo start`. With no `.env` the app still runs local-only.

## Testing Plus before payments exist
`is_plus` can only be set server-side. In the SQL Editor:
```sql
update public.profiles set is_plus = true where id = (select id from auth.users where email = 'you@example.com');
```
Sign out and back in (or relaunch) to pick it up.

## Tests
`npm test` runs the migration against an in-process Postgres (PGlite) with row-level security on, covering: free list limit, plus-only features, cross-user isolation, share/buyer flow, first-buyer-wins, idempotent retries, private-code lockout, revoke, account deletion.
PGlite is not Supabase: Auth, PostgREST, Realtime and the real roles are stubbed or absent, so also click through once against a real project.

## Before launch
- Custom SMTP (Supabase's built-in email is rate-limited and for testing).
- Rate limits / CAPTCHA on sign-in.
- Universal links: needs your domain (`apple-app-site-association`, `assetlinks.json`); share links are `wishlist://s?t=<token>` until then.
- Sign in with Apple (required by App Store if you add other social logins) and Google.
