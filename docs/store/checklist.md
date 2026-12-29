# Store submission checklist

Run `npm run check:release` any time: it lists every placeholder still to fill in.

## Already built (App Review things that usually get apps rejected)
- [x] Sign in with Apple offered next to Google (Guideline 4.8)
- [x] Delete account inside the app, which also revokes the Apple token once the Apple key is set up (5.1.1(v)) and a public delete-account page (Google Play requires one)
- [x] Report and block for user content; moderation queue and suspension (1.2)
- [x] Subscription screen: price and period, auto-renew wording, Restore Purchases, Terms and Privacy links (3.1.2)
- [x] The app works without an account (local lists), so sign-in isn't forced for basic use (5.1.1)
- [x] Support contact, Terms and Privacy reachable inside the app
- [x] Store screenshots (iPhone 6.9", Play phone), feature graphic: `store/`
- [x] Icon (opaque 1024), adaptive icon, splash, notification icon
- [x] Encryption export answer preset (`ITSAppUsesNonExemptEncryption: false`), privacy manifest entries
- [x] Review account sign-in (password option) for reviewers who can't receive email codes

## Known gaps. Decide before you submit
1. **Sign in with Apple token revocation.** Built (`docs/apple-signin.md`) but dormant until you create the Apple key, set the four secrets and deploy `apple-link` and `delete-account`. Until then account deletion still works but does not tell Apple.
2. **No automated content filter.** Apple's 1.2 asks for "a method for filtering objectionable material". We rely on report, block, exact-handle-only discovery and suspension. Say so in the review notes (done) and, if a reviewer pushes back, I can add a basic word filter to names and handles.
3. **Suspension is not a full ban.** See `docs/moderation.md`.
4. **Placeholders** in Terms, Privacy, config and well-known files, plus the lawyer read-through.
5. **Never tested on a real phone** (Apple/Google sign-in, push, purchases, universal links). Do a TestFlight / internal-track run through every flow first.

## Accounts and services you must set up
- [ ] Apple Developer Program ($99/yr), Google Play Console ($25 once). New *personal* Play accounts must run a closed test with 12+ testers for 14 days before they can release to production.
- [ ] Supabase project: `supabase db push`; deploy functions (`link-preview`, `revenuecat-webhook`, `send-push`, `apple-link`, `delete-account`); turn on the Apple and Google auth providers; add the webhook secrets (see `docs/purchases.md`, `docs/push.md`, `docs/link-preview.md`)
- [ ] RevenueCat: create the Plus product in App Store Connect and Play Console, then the entitlement and offering
- [ ] Domain: host `web/`; then fill `web/config.js`, the two `.well-known` files, and set `EXPO_PUBLIC_WEB_URL`, `EXPO_PUBLIC_TERMS_URL`, `EXPO_PUBLIC_PRIVACY_URL`, `EXPO_PUBLIC_SUPPORT_EMAIL` in your EAS build environment
- [ ] Decide on profile-photo safeguards before launch: automated image scanning (e.g. a moderation API) or no photos for under-18s, and an age prompt at sign-up (`docs/social.md`)
- [ ] Make yourself a moderator (`docs/moderation.md`) and plan who checks the queue daily

## Build and submit
```bash
npm i -g eas-cli && eas login
eas build --profile production --platform all
eas submit --profile production --platform ios      # needs ascAppId in eas.json
eas submit --profile production --platform android  # first upload must be done by hand in Play Console
```
Then fill in the listing from `docs/store/listing.md`, the privacy forms from `docs/store/privacy-answers.md`, and paste `docs/store/review-notes.md` into App Review Information.
