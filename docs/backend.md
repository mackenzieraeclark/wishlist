# WishList backend design

## Goals
1. A list sent to someone works on **their** device, with or without an account.
2. Results (purchased / not purchased) flow back to the list owner.
3. Private lists are actually private; shipping addresses are only revealed to people holding the link.
4. Replace the on-device seams without rewriting screens: `src/lib/share.ts`, `resolveInbox` / `receive` in `src/store.ts`.

## Recommendation: Supabase (Postgres + Auth + Row Level Security + Edge Functions)
Why: one managed service gives auth (Apple, Google, email), a relational model that fits lists/items/orders, row-level security for the privacy rules, realtime for "someone just bought this", and edge functions for link previews and webhooks. No servers to run. Move to a custom service later if needed; the schema is plain Postgres.

## Data model
```
profiles        id (= auth.users.id), name, handle UNIQUE, avatar_url, is_plus bool
addresses       id, owner_id -> profiles, name, line1, line2, city, region, postal, country, phone
                (RLS: owner only. Never joined into public queries.)
brand_follows   user_id, brand_id            -- "connected" brands, shown on public profile
brands          id, name, domain, category, logo_url, feed_source
lists           id, owner_id, name, kind, visibility ('public'|'private'),
                access_code (null if public), archived bool, created_at
items           id, list_id, owner_id, title, brand, url, image_url, price_cents, currency,
                note, status ('wanted'|'purchased'|'declined'), archived bool,
                purchased_by_session, updated_at
shares          id, list_id, token (unguessable, 128-bit), created_at, revoked_at,
                address_snapshot jsonb   -- address frozen at send time
fulfilments     id, share_id, buyer_user_id null, buyer_label text null, created_at, completed_at
fulfilment_items fulfilment_id, item_id, outcome ('purchased'|'declined')
```
- Free-tier limit (3 active lists) is enforced in a Postgres trigger on `lists`, keyed on `profiles.is_plus`, so a modified client can't bypass it. Archived items/lists are never counted.
- `is_plus` is set only by the payments webhook (below), never by the client.

## Sharing and buyer flow (no account required)
1. Owner taps **Send list** -> `POST /functions/share {list_id}` creates a `shares` row with a random token and snapshots the address. Returns `https://wishlist.app/s/<token>`.
2. Buyer opens the link. With the app installed, a universal link opens it; otherwise the web page shows the same read-only list with an "Open in app" banner. Both call `GET /functions/shared/<token>`, which returns the list, items still `wanted` or `declined`, and the address snapshot. Private lists also require `?code=` and rate-limit wrong guesses.
3. Buyer removes items and checks out (see Checkout). `POST /functions/shared/<token>/fulfil {purchased:[ids], declined:[ids]}` writes `fulfilment_items` and updates `items.status`. Buyer identity is an anonymous Supabase session, so no sign-up is needed, but it can be claimed into an account later.
4. Owner's app subscribes to realtime changes on `items` for their lists, so Purchased/Not purchased updates live, and a push notification fires ("Mom bought 3 items").
5. Owner can revoke a share (`revoked_at`), which kills the link and the address snapshot becomes unreachable.

Idempotency: `fulfil` takes a client-generated key so a retry or double tap can't double-mark. Two buyers on one link: first writer wins per item (`UPDATE ... WHERE status='wanted'`), the second is told which items were already taken. This matters for baby showers and weddings. Add an optional "claimed by" step before checkout later to reduce duplicate gifts.

## Privacy and security rules (RLS)
- `lists`/`items`: owner full access. Public lists readable by anyone; private lists readable only via the shared-token function (service role), never by direct table select.
- `addresses`: owner only. Buyers only ever see `shares.address_snapshot`, delivered by the edge function.
- Tokens are 128-bit random; private codes are 6 chars (current app) so they are only accepted together with a valid token and are rate-limited per IP/token.
- Link preview runs in an edge function: it blocks private IP ranges and non-http(s) schemes (SSRF), caps size/time, and caches by URL. This also gets around sites that block mobile user agents. The client-side parser in `src/lib/linkPreview.ts` moves there unchanged.
- Account deletion deletes profile, addresses, lists, items (required by App Store rules).

## Checkout (the hard part)
Retailers don't offer an API to place an order on someone's behalf, so "one link, one payment" depends on a partner. Options, in order of effort:
1. **Now (current app):** per-brand hand-off to the brand site with address copy. Zero partners, but it is multiple carts.
2. **Affiliate/commerce APIs** (Rye, Shopify-based brands via storefront checkout, etc.): one cart across supported merchants, buyer pays once in-app; we get a fee or commission. Coverage is limited to supported merchants, and unsupported brands fall back to option 1. Needs a business/legal review (merchant of record, refunds, taxes, returns).
3. **Own checkout** acting as a reseller: highest control, highest liability. Not recommended for v1.
Recommend: ship option 1 on the backend first, then add option 2 behind a per-brand `checkout_mode` flag on `brands`.

## Product feed
`brands.feed_source` points at an affiliate product feed or retailer API; a scheduled function imports into a `products` table (brand_id, title, price_cents, image_url, url, updated_at). The feed endpoint ranks products from `brand_follows`. This replaces the placeholder `PRODUCTS` in `src/lib/catalog.ts`. Affiliate programs usually require approval per brand, so start with a few.

## Payments for Plus
RevenueCat (StoreKit + Play Billing) -> webhook to an edge function -> sets `profiles.is_plus`. Client reads entitlement but the server is the source of truth. If Plus lapses, private lists become public-or-hidden (the app currently makes them public; hiding is safer: decide before launch).

## Client migration
- Add `src/api/` with a typed client; keep zustand as a cache/optimistic layer, with Supabase as source of truth.
- First sign-in uploads existing on-device lists/items so nothing is lost.
- Replace `encodeShare/decodeShare` with token URLs; keep `SharedList` as the response type.
- Replace `resolveInbox` with the `fulfil` call; owner side listens via realtime.
- Add Sign in with Apple (required by App Store if any other social login exists) and Google.

## Build order
1. Project, schema, RLS, auth, profile + address sync.
2. Lists/items sync with offline queue; move free-limit trigger.
3. Share tokens, buyer web page + universal links, `fulfil`, realtime + push.
4. Link-preview function; brand catalog and product feed import.
5. RevenueCat + Plus entitlement.
6. Checkout partner integration.
7. Account deletion, reporting/abuse handling for public lists, privacy policy.

## Decisions needed from you
- Supabase vs. your own stack?
- Domain for universal links (e.g. wishlist.app)?
- Lapsed Plus: private lists become public or hidden?
- Which commerce partner/brands first for real checkout, or ship hand-off only at launch?
- Public profiles: discoverable by handle, or only via direct link?

## Status (built)
- `supabase/migrations/0001_init.sql`: schema, RLS, limits, share/fulfil RPCs, account deletion. Tested in `supabase/tests`.
- Buyers are served items with status `wanted` only. A declined item reappears for buyers when the owner relists it.
- Implemented as Postgres functions rather than edge functions (`create_share`, `get_shared`, `fulfil_share`): same behavior, testable, fewer moving parts. 
- Client: `src/api/` (email-code sign-in, sync engine, share calls). Local-only mode remains when no `.env` is set.
- Buyer web page: `web/` (static, tested in headless Chromium). Universal links need your domain; templates are in `web/.well-known`.
- Plus purchases: RevenueCat + `revenuecat-webhook` edge function + `apply_entitlement` (see `docs/purchases.md`).
- Push notifications: outbox table + `send-push` edge function + Expo push (see `docs/push.md`).
- Public profiles, report/block: `docs/profiles.md`.
- Link preview edge function + local proxy for the browser preview: `docs/link-preview.md`.
- Not built: payments, partner checkout, product feed import.
- Sync is last-writer-wins per row, with the server authoritative on pull. A device that signs in to an account that already has data adopts the server's data. A new account uploads what is on the device.
