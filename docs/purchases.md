# Plus purchases (RevenueCat)

Flow: app buys via StoreKit / Play Billing (through RevenueCat) -> RevenueCat sends a webhook -> edge function `revenuecat-webhook` calls `apply_entitlement` -> `profiles.is_plus` -> the app reads it. The phone never sets Plus itself; after a purchase it polls the server for up to 20 s.

## One-time setup
1. **Store products.** App Store Connect: a subscription group "Plus" with e.g. monthly and annual products. Play Console: matching subscriptions. Fill in the subscription metadata Apple requires (display name, price, review screenshot). Accept the Paid Apps agreement and add banking/tax info, or products will not load.
2. **RevenueCat.** Create a project, add the iOS and Android apps, import the products.
   - Entitlement with identifier exactly `plus`, attached to all Plus products.
   - Offering marked **current**, with Monthly / Annual packages.
   - Copy the public SDK keys into `.env` (`EXPO_PUBLIC_RC_IOS_KEY`, `EXPO_PUBLIC_RC_ANDROID_KEY`).
3. **Webhook.**
   ```bash
   supabase db push                                   # applies 0003_entitlements.sql
   supabase secrets set REVENUECAT_WEBHOOK_SECRET=$(openssl rand -hex 32)
   supabase functions deploy revenuecat-webhook --no-verify-jwt
   ```
   RevenueCat -> Integrations -> Webhooks: URL `https://<project-ref>.supabase.co/functions/v1/revenuecat-webhook`, Authorization header = the same secret value. Send a test event from the dashboard; the function should answer `ignored: test event`.
4. **Legal URLs.** Set `EXPO_PUBLIC_TERMS_URL` and `EXPO_PUBLIC_PRIVACY_URL`. Apple rejects subscription apps without them on the paywall.
5. Build with EAS (a development build, not Expo Go) and test with a sandbox Apple ID / Play license tester.

## Behavior to know
- Cancelling keeps Plus until the paid period ends; billing problems keep it through the grace period; expiry removes it.
- Webhooks can arrive late, twice, or out of order. `apply_entitlement` ignores anything not newer than the last event it applied.
- **When Plus lapses**, nothing is hidden or made public. Existing private lists stay private and editable; existing lists beyond 3 stay. The user just can't create new private lists or exceed 3 active lists. (This was the open question in `backend.md`; it is the safest default, changeable in `0003_entitlements.sql`.)
- Purchases are tied to the Supabase account (`Purchases.logIn(userId)`), so it follows the user across devices, and signed-out users are asked to sign in first.
- Sandbox purchases also grant Plus in production. That is deliberate so App Review can test; they expire within minutes.
- Not covered by the webhook: refunds revoked via `REFUND` events are treated as expiry only if RevenueCat sends an expiry time in the past; check this in sandbox before launch.

## Testing without store accounts
`npm test` covers the database rules and the webhook decision logic. The real StoreKit / Play Billing / RevenueCat round trip cannot be tested without your developer accounts.
