# Privacy form answers

These must match what the app really does (see `web/privacy.html`). If you add analytics, ads or a crash reporter later, update both.

**Tracking (Apple "used to track you"):** No. No advertising, no analytics, no data brokers. (So no App Tracking Transparency prompt is needed.)

## Apple "App Privacy" (all linked to the user's identity, none used for tracking)
| Data type | Collected | Purpose |
|---|---|---|
| Contact info: Email address | Yes | App functionality (sign-in) |
| Contact info: Name | Yes (optional, from Apple/Google or typed) | App functionality |
| Contact info: Physical address | Yes (optional) | App functionality (shown to people you send a list to) |
| Contact info: Phone number | Yes (optional, part of the address) | App functionality |
| User content: Photos or videos | Yes (optional profile photo) | App functionality. Not used for tracking. |
| Contacts (in-app): friends and group members | Yes, only people you choose to connect with | App functionality. We never read your phone contacts. |
| User content: Other user content | Yes (lists, items, notes) | App functionality |
| Identifiers: User ID | Yes | App functionality |
| Identifiers: Device ID | Yes (push token, only if notifications are on) | App functionality |
| Purchases: Purchase history | Yes (subscription status) | App functionality |
| Usage data, diagnostics, location, contacts, health, financial info, browsing history | No | n/a |

## Google Play "Data safety"
- Data collected and shared: **collected, not shared** with third parties for their own use. Service providers (Supabase, RevenueCat, Expo push) process it for us; Google treats that as "not shared".
- Same categories as above: Personal info (name, email, address, phone, user IDs), App activity / user-generated content, Device or other IDs (push token), Purchase history.
- Encrypted in transit: **Yes**. Users can request deletion: **Yes** (in app, and at the delete-account URL). Optional vs required: email/sign-in is required for cloud features; name, address, phone, notifications are optional.
- Data used for ads / analytics: **No**.

## Google Play content rating (IARC questionnaire)
User-generated content with reporting and blocking: yes. Violence, sex, gambling, drugs: no. Expect a rating around Teen / PEGI 12.
