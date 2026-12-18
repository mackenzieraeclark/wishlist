# Push notifications

When a buyer taps "I'm done", the list owner gets: **"Someone shopped your list" / "Birthday: 3 bought, 1 not bought"**. Item names are deliberately never included, so a lock screen can't spoil a gift. Tapping it opens the list.

Flow: `fulfil_share` writes a row to `notifications` in the same transaction as the purchase -> a Database Webhook calls the `send-push` edge function -> it claims unsent rows, looks up the owner's device tokens, sends via Expo's push service, and deletes tokens Expo reports as dead (`DeviceNotRegistered`).

Because the row is written with the purchase, a push is never lost if the webhook or Expo is down: `send-push` drains *all* unsent rows each time it runs, and puts a batch back if Expo is unreachable. Retried purchases and purchases that change nothing queue no notification.

## Setup
1. **Expo project id.** `npx eas-cli init` (adds `extra.eas.projectId` to `app.json`). Without it, tokens can't be issued.
2. **Credentials.**
   - iOS: EAS manages the APNs key for you during `eas build` (needs the paid Apple Developer account).
   - Android: create a Firebase project, add an Android app with package `com.wishlist.app`, download `google-services.json` into the repo root, set `"android": { "googleServicesFile": "./google-services.json" }` in `app.json`, then upload the FCM V1 service-account key: `eas credentials` -> Android -> Google Service Account Key for Push Notifications.
3. **Database + function.**
   ```bash
   supabase db push                                    # applies 0004_push.sql
   supabase secrets set PUSH_WEBHOOK_SECRET=$(openssl rand -hex 32)
   supabase functions deploy send-push --no-verify-jwt
   ```
4. **Webhook.** Supabase dashboard -> Database -> Webhooks -> create: table `notifications`, event **Insert**, type "Supabase Edge Functions" (or HTTP request) pointing at `send-push`, with HTTP header `Authorization: Bearer <the same secret>`.
5. Optional: if you enable "Enhanced push security" in your Expo account, `supabase secrets set EXPO_ACCESS_TOKEN=<token>`.
6. Build with EAS (dev build). Remote push does **not** work in Expo Go or on simulators.

## Behavior
- Permission is requested once, right after the user first sends a list (not at launch), and can be toggled in Profile -> Notifications.
- Signing out removes this phone's token for that account. Signing in as someone else attaches the token to them, so people sharing a phone don't get each other's alerts.
- Deleting an account deletes its tokens and queued notifications.

## Backstop
If webhooks are flaky, add a pg_cron job or any scheduler that POSTs to `send-push` every minute with the same header; it's idempotent.

## Not covered
Real delivery (APNs/FCM) can't be tested without your credentials and a phone. Tested here: the database queueing, privacy of tokens, once-only claiming, and the message/ticket handling logic.
