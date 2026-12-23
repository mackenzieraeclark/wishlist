# Link previews (photo, title, price from a pasted URL)

`getPreview` (`src/api/preview.ts`) tries, in order:
1. **Browser preview:** the local proxy (`npm run web` starts it).
2. **Phone:** read the page directly. If that fails or finds nothing (many shops block apps), ask the server.
3. **Server:** the `link-preview` edge function, for signed-in users.
If nothing works the user fills in the details by hand, which the form always allows.

## Deploy the server function
```bash
supabase db push                                  # applies 0006_preview_quota.sql
supabase functions deploy link-preview            # leave JWT verification ON
```
Signed-in users only (the function checks a real user is behind the token, since the public anon key is also a valid JWT), 60 lookups per user per hour.

## Why this is locked down
The function fetches whatever URL a user types, so a careless version lets anyone make *our* server call internal systems (SSRF, e.g. cloud metadata at 169.254.169.254). `supabase/functions/_shared/safeFetch.ts` therefore, on **every hop including redirects**: allows only http(s) on ports 80/443; rejects credentials in URLs; rejects `localhost`, single-label and `.local/.internal` names; rejects private, loopback, link-local, multicast, CGNAT and reserved IPv4/IPv6 (including IPv4-mapped, NAT64 and 6to4 forms and numeric hosts like `http://2130706433`); resolves DNS and rejects the host if **any** answer is private. It also caps time (10 s), size (1.5 MB read), redirects (4) and requires an HTML response.

**Known limit:** the check resolves DNS, then `fetch` resolves it again, so a hostile DNS server could answer differently the second time (DNS rebinding). Deno's `fetch` cannot pin the resolved IP. The quota, auth requirement and the fact that only the title/image/price are returned (never the page body) limit the damage, but if you need to close it fully, run the function's fetch from a network with no route to your internal services, or behind an egress proxy that blocks private ranges.

## Keeping the copies in sync
The edge function can only import from `supabase/functions`, so `src/lib/linkPreview.ts` is copied to `supabase/functions/_shared/linkPreview.ts`. After editing the parser run `npm run gen:shared`; a test fails if they drift.

## Parser notes
Reads JSON-LD `Product` (name, image, brand, offers), then Open Graph / product meta tags. Attribute values are matched by their own quote type, so `content="Men's Hoody"` keeps its apostrophe. Prices accept `1,234.50` and `1.234,50`. JavaScript-rendered pages that put no product data in the HTML will come back empty; the user then types it in.
