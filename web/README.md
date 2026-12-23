# Web pages: buyer page (`/s/<token>`) and public profiles (`/u/<handle>`)

Static site (no build step) for people who open a shared list without the app. Same server functions as the app (`get_shared`, `fulfil_share`), so buying, removing items, private codes, first-buyer-wins and retry safety behave identically.

## Deploy
1. Edit `config.js`: your Supabase URL and anon key (public by design), and store links once live.
2. Host the `web/` folder on any static host with rewrites of `/s/*` to `/s.html` and `/u/*` to `/u.html`:
   - **Vercel:** set root directory to `web` (`vercel.json` is included, with a strict CSP).
   - **Netlify / Cloudflare Pages:** publish `web`; `_redirects` is included. Copy the headers from `vercel.json`.
3. Point your domain at it (e.g. `wishlist.app`). Share links become `https://wishlist.app/s/<token>`.
4. In `vercel.json`, the CSP allows `https://*.supabase.co`. If you use a custom Supabase domain, add it to `connect-src`.

## Universal links (so the link opens the app when installed)
- iOS: fill in your Team ID in `.well-known/apple-app-site-association`, and add `"associatedDomains": ["applinks:wishlist.app"]` under `expo.ios` in `app.json`.
- Android: put the release key SHA-256 in `.well-known/assetlinks.json`, and add an intent filter for `https://wishlist.app/s` under `expo.android` in `app.json`.
- Both files must be served from `/.well-known/` without redirects.
- Then change `shareLink()` in `src/api/shares.ts` to return the https URL. The app already reads the token from `?t=`; add path-based parsing only if you want `/s/<token>` handled in-app.

## Test
`npm run test:web` drives the page in headless Chromium against a mocked Supabase, with the real CSP applied.

## Notes
- Items on the list are marked purchased on "I'm done". The page can't verify an order was actually placed on the brand's site (see `docs/backend.md`, Checkout).
- The page is `noindex` and sends no referrer, so share tokens don't leak to brand sites.

## Profile page
`/u/<handle>` is browse-only (no purchasing). `brands.js` is generated from the app catalog: after editing `src/lib/catalog.ts` run `npm run gen:web-brands` (a test fails if they drift). Add `EXPO_PUBLIC_WEB_URL=https://<your domain>` to the app's `.env` so shared links use the web pages. Universal-link files in `.well-known` already cover `/s/*` and `/u/*`; the Android intent filter should cover both paths too.
