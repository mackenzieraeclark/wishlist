# Public profiles

`wishlist.app/u/<handle>` (and `wishlist://u/<handle>`) shows a person's name, the brands they like, and their **public** lists with the items still wanted. Visitors can open an item on the brand's site, and in the app can **Save** it to one of their own lists (like pinning to a board). No purchasing happens on a profile.

## Privacy model (deliberate, because users include teenagers)
- **Exact handle or link only.** There is no search, browse, "suggested people" or listing of users anywhere, and `get_public_profile` does no prefix/fuzzy matching.
- **One read path.** Strangers cannot query tables. `profiles`, `lists`, `items` and `brand_follows` are readable only by their owner; everything public goes through `get_public_profile`, which returns only: name, handle, brand ids, public non-archived lists, and `wanted` non-archived items. It never returns Plus status, access codes, addresses, purchased/declined items, private lists, or archived things.
- **Hide switch.** Profile -> "Profile is public/hidden". Hidden = nobody can open it. Lists you send directly still work.
- **Unknown, hidden and blocked all look identical** (`null`), so the endpoint doesn't confirm that a handle exists.
- Handles: 3-30 of `a-z 0-9 _ .`, unique, reserved words (`admin`, `support`, ...) refused.
- Item links are `http(s)` only, enforced by database constraint and again in both clients, since they open in other people's browsers.
- Not built on purpose: follows, comments, messages, photos. Add them only with moderation tooling.

## Report and block (App Store guideline 1.2)
Profile screen -> ··· -> **Report** (reason list) or **Block**. Blocking hides each side's profile from the other, both ways; unblock under Profile -> Blocked.
Reports land in `public.reports` (service role only). **You need a moderation routine before launch**: Apple expects you to act on reports within 24 hours. Minimum: a Supabase dashboard saved query, e.g.
```sql
select r.created_at, r.reason, t.handle as reported, t.name from reports r join profiles t on t.id = r.target order by r.created_at desc;
```
To take a profile down today, delete the account (`delete from auth.users where id = '...';`). Setting `profile_public = false` is not a real takedown, because the owner can switch it back on. A `suspended` flag that `get_public_profile` respects is the natural next step if you want softer enforcement.
Reports are capped at 20 per user per day.
Also required for the store listing: a working support contact and a published privacy policy and terms that prohibit abuse.

## Links
Share links use `EXPO_PUBLIC_WEB_URL` when set (`https://<domain>/s/<token>`, `/u/<handle>`), which work for people without the app and offer "Open in app". Without it the app falls back to `wishlist://` links that only work if the app is installed.
The web profile page can't show rich link previews in messaging apps (static page, no server rendering); add edge/SSR OG tags later if you want those.

## Also changed in this migration
`0005_public_profiles.sql` closed two leaks that predated profiles: every profile row (including `is_plus`) was readable by anyone, and public lists were directly readable including purchased status. The app reads its own entitlement through `my_profile()`.
