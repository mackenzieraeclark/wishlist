# WishList

Expo / React Native (TypeScript) app for iOS and Android. Save products from any brand to wishlists, send a list to someone, and they buy everything from one screen.

## Run
```bash
npm install
npx expo start      # scan with Expo Go, or press i / a for a simulator
npm test            # link-preview parser tests
npm run typecheck
```

## Preview in a browser
```bash
npm run web      # opens http://localhost:8081, best viewed in a phone-sized window (devtools -> device toolbar)
```
Runs the same app on react-native-web, plus a small local helper (`scripts/preview-proxy.ts`) that fetches product pages for "Add by link", because browsers block pages from reading other sites. Everything local works: lists, brands, archive, add by link, purchaser preview. Differences from a phone: dialogs are in-page, "share" uses the browser share sheet or copies to the clipboard, and push, Apple sign-in and purchases are unavailable. The helper only listens on 127.0.0.1, only answers the local preview page, and refuses private addresses.

## Ship
```bash
npm i -g eas-cli && eas login
eas build --platform all --profile production
eas submit --platform all
```
You still need: app icon + splash (`assets/`, referenced in `app.json`), Apple/Google developer accounts, privacy policy URL, and store listings.

## What works today (all on-device, no backend)
- Lists: 3 active on Free, unlimited on Plus. Archive lists and items (unlimited). Restore to any list.
- Brands: search, follow, feed built from followed brands, brand pages, "Brands I like" on profile.
- Add by link: paste a URL, the app fetches the page and reads photo, title and price (JSON-LD, Open Graph, product meta). Falls back to manual entry.
- Send a list: shipping info entered once; purchaser view shows ship-to, remove items, total, per-brand checkout, copy address.
- Results: purchased shown above, "Not purchased" below with Relist / Archive.
- Private lists with access code (Plus).
- Friends and family (connect by exact handle), profile photos, and groups that share one list: roommates, registries, families, Secret Santa, white elephant. See `docs/social.md`.

## Backend
Supabase schema, RLS and share/fulfil functions are in `supabase/` (setup: `supabase/README.md`, design: `docs/backend.md`). Set `.env` to turn on sign-in, backup and real sharing; without it the app is local-only.

## Not built yet (needs decisions / services)
1. **Remaining backend work.** (Core is built.) Today a shared list travels inside the link and results only flow back on the same device. Needs accounts + `POST /lists/:id/share`, `GET /s/:code`, and a fulfilment callback. `src/lib/share.ts` and `resolveInbox` in `src/store.ts` are the seams. Private-list codes can only be enforced server-side.
2. **True one-link checkout.** Retailers have no open API to place an order on a buyer's behalf. Today each brand opens in an in-app browser with the address one tap away. A real unified cart needs a commerce partner (e.g. Shopify checkout APIs, Rye, affiliate networks) and per-brand coverage.
3. **Live product feeds.** Feed/brand products are placeholder samples in `src/lib/catalog.ts`.
4. **Payments for Plus** are wired (RevenueCat + webhook); setup in `docs/purchases.md`. Needs your store products and keys.
5. Universal links (needs a domain). Public profiles are built (`docs/profiles.md`, `docs/moderation.md`), and reports are worked through the `/mod` page, so someone must check it daily before launch. Push alerts are built; setup in `docs/push.md`.

## Store submission
See `docs/store/checklist.md` (what's done, known gaps, accounts to set up). `npm run check:release` lists every placeholder still to fill in. Listing text, privacy-form answers and App Review notes are in `docs/store/`.
