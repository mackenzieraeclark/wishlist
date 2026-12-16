# Supabase setup

1. Create a project at supabase.com.
2. **Schema:** SQL Editor -> run `migrations/0001_init.sql`, then `0002_social_profile.sql`. (Or with the CLI: `supabase link` then `supabase db push`.)
3. **Email codes:** Authentication -> Providers -> Email: on. Authentication -> Email Templates -> "Magic Link": include `{{ .Token }}` in the body so users get a 6-digit code (the app asks for the code, not a link).
4. **App keys:** Settings -> API. Copy the Project URL and the `anon` public key into `.env` (see `.env.example`). Never put the `service_role` key in the app.
5. `npx expo start`. With no `.env` the app still runs local-only.

## Social sign-in
Needs an EAS development or production build. Sign in with Apple does not work in Expo Go (the token is issued for Expo Go's bundle ID, not yours).

**Apple (iOS, native)** — required by App Store rule 4.8 because Google is offered.
1. Apple Developer: enable "Sign in with Apple" on the App ID `com.wishlist.app` (the `usesAppleSignIn` flag is already in `app.json`).
2. Supabase -> Authentication -> Providers -> Apple: enable, and under "Client IDs" add `com.wishlist.app`. (A Services ID and key are only needed if you later add Apple on web/Android.)

**Google (iOS + Android, browser flow)**
1. Google Cloud Console -> APIs & Services -> Credentials -> OAuth client ID, type **Web application**. Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
2. Supabase -> Providers -> Google: enable, paste the client ID and secret.
3. Supabase -> Authentication -> URL Configuration -> Redirect URLs: add `wishlist://auth-callback` (and `exp://**` while testing in Expo Go).

Accounts that share a verified email (e.g. Google and email code) are linked into one account by Supabase's default settings, so a user doesn't end up with two lists.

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
