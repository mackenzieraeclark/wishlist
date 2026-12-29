# Friends, photos and groups

Brands are **followed**. People are **connected**. Groups let several people share one list.
All of this needs an account (it is cloud-only); the tables have no client grants and are reached only through `security definer` functions in `supabase/migrations/0009_social.sql`. Every rule below is covered by `supabase/tests/db.test.ts`.

## Safety defaults (many users are teenagers)
- **Nobody can be searched or browsed.** You connect by typing someone's exact handle. A blocked user, a suspended user and a handle that does not exist all give the same answer.
- **Profile photos are private by default.** Visible to you, people you are connected with, and people in a group with you. Public only if the owner turns on "Show on my public profile" *and* the profile is public. Suspended or blocked users' photos are never served.
- **Photos are stored in Postgres** (a 256px JPEG, at most 120 KB, JPEG magic bytes checked), not in public storage, so there is no guessable URL. They are returned only by `get_avatars` / `get_public_profile`, which apply the rules above.
- **Moderators** see a photo only when they press "Show profile photo" on a report, and can remove it (this also switches off the public opt-in). Removal is written to the `mod_actions` audit log.
- **Blocking** ends a connection, hides both people from each other, and stops either joining a group the other is in.
- **No automated image scanning.** Photos are reviewed only when reported. Before launch, decide whether to add a scanning service (see the checklist), or remove photos for under-18s.
- **Rate limits:** 20 connection requests a day, 20 groups joined a day, 10 active groups owned, 30 people per group, 300 items per group.
- Deleting an account deletes its photo, connections, group memberships, wishes and any groups it owns.

## Groups
| Kind | Who adds items | Who buys | Notes |
|---|---|---|---|
| Shared list (roommates) | anyone | anyone | Even split of what was actually paid. WishList keeps the tally; money moves between people outside the app. |
| Registry (shower, wedding) | the organiser | any guest | One buyer per item; everyone sees what was bought. |
| Family | each person adds their own; the organiser (a parent) may add for anyone | anyone except the wisher | The wisher is never told whether their wish was bought. |
| Secret Santa | each person adds their own | only your drawn person's wishes are visible | Draw is a random cycle: nobody draws themselves, each person is drawn once. Only the giver can read their assignment, not even the organiser. A join, leave or removal voids the draw. |
| White elephant | each person adds ideas | anyone except the wisher | A pool of ideas for the swap. |

Joining: the organiser makes an invite link (14 days, 25 uses, revocable), or adds a friend they are already connected with. A link opens `/g/<token>` on the web (group name, kind, organiser and head-count only) and hands off to the app, where joining needs an account.

## App
- Profile → photo, "Friends and family" (`app/people.tsx`).
- Lists tab → Groups, New group (`app/group/new.tsx`), group screen (`app/group/[id].tsx`), join screen (`app/g.tsx`).
- Client calls: `src/api/social.ts`. Photo picking and resizing: `src/lib/avatar.ts`.

## Not built (decide before launch)
- Notifications for friend requests and group activity.
- Group chat or comments (deliberately left out: it is the main child-safety risk).
- Age gating. The app asks 13+ in the policy but does not check; consider an age prompt at sign-up.
- Real payment splitting (needs a payments partner and money-transmission review).
