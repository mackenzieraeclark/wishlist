# Moderation

Users can report a profile (··· menu on `/u/<handle>` in the app). Reports land in a queue that staff work through at **`https://<your-web-domain>/mod`**. App Store guideline 1.2 expects you to act on reports promptly (aim for under 24 hours), so check the queue daily.

## Make someone a moderator
Moderators are added by hand, in the Supabase SQL editor. The app cannot grant the role to anyone.
```sql
-- 1. The person signs up in the app (or in the Supabase dashboard: Authentication > Users > Add user) with their work email.
-- 2. Then:
insert into moderators(user_id) select id from auth.users where email = 'person@yourcompany.com';
-- To remove:
delete from moderators where user_id = (select id from auth.users where email = 'person@yourcompany.com');
```
Sign-in at `/mod` is an emailed code. A signed-in account that is not on the list sees "not a moderator" and no data. Every action is checked again on the server.

## What a moderator sees and can do
- Per report: reason, reporter handle (or "a deleted account"), the reported person's name and handle, how many other reports they have, and their **public** lists with item titles. Never addresses, private lists or Plus status.
- **Dismiss** or **Mark actioned** closes that one report, with an optional note.
- **Suspend account** hides the profile from everyone, closes all that person's open reports as actioned, and stops them making the profile public again. (Needs a second tap to confirm.)
- **Restore account** lifts the suspension. It does *not* republish the profile; the person turns that on again themselves.
- Every action is written to `mod_actions` (who, what, when, note). It cannot be edited from the app.

## What suspension does not do (yet)
- It does not stop the person using the app privately, or sharing a list by link with people who already have it. It only removes them from public discovery. If you need a full ban, disable the user in Supabase (Authentication > Users > Ban user).
- It does not notify the reporter or the reported person.
- There is no appeal flow; restore from the queue's "Actioned" tab if someone writes to you.

## Deploy
```bash
supabase db push        # applies 0007_moderation.sql
```
Host `web/` as before (the `/mod` route is already in `vercel.json` and `_redirects`; the page is `noindex`).

## Tests
`supabase/tests/db.test.ts` covers the permission model (non-moderators, self-promotion, columns clients can't write), queue contents, resolving, suspending and restoring. `web/test/e2e.mjs` drives the page in a browser, including hostile report text.
