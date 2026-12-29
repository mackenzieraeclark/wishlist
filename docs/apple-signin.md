# Sign in with Apple: account deletion

Apple requires apps that offer Sign in with Apple to **revoke the user's Apple token when they delete their account** (guideline 5.1.1(v)). This is built; it needs a key from your Apple Developer account and two deployed functions.

## How it works
1. The app signs in with Apple natively and Apple also returns a one-time **authorization code** (valid about 5 minutes).
2. The app sends that code to the `apple-link` function, which exchanges it with Apple for a long-lived **refresh token** and stores it in `apple_tokens` (server-only table; no app user can read it).
3. When the user taps **Delete account**, the app calls `delete-account`. That function revokes the refresh token with Apple, then deletes the account and everything attached to it.
4. If Apple can't be reached, the account is still deleted (the user is never trapped) and the problem is logged in the function's logs.

People who signed in with Apple *before* this shipped have no stored token, so there is nothing to revoke for them. That only matters if you already had live users.

## Set it up (once)
1. Apple Developer > Certificates, Identifiers & Profiles > **Keys** > **+** > tick **Sign in with Apple** > Configure > choose your app's primary App ID (`com.wishlist.app`) > Continue > Register. **Download the `.p8` file** (you can only do this once) and note the **Key ID**. Your **Team ID** is under Membership.
2. Set the secrets (the `.p8` contents are the private key; keep the file out of git):
```bash
supabase secrets set APPLE_TEAM_ID=ABCDE12345 APPLE_KEY_ID=ABC123DEFG APPLE_CLIENT_ID=com.wishlist.app
supabase secrets set APPLE_PRIVATE_KEY="$(cat AuthKey_ABC123DEFG.p8)"
```
3. Deploy:
```bash
supabase db push                          # adds the apple_tokens table (0008)
supabase functions deploy apple-link
supabase functions deploy delete-account  # leave JWT verification ON for both
```
4. Also enable the Apple provider in Supabase (Authentication > Providers > Apple) with your bundle ID in "Authorized Client IDs".

## Checking it works (on a real iPhone build)
Sign in with Apple, then look in Supabase > Table editor > `apple_tokens`: you should see a row for the user. Delete the account in the app: the row disappears, and in Apple ID settings (Sign in with Apple) the app is no longer listed. `delete-account` logs `Apple revoke failed` if anything goes wrong.

## Notes
- `APPLE_CLIENT_ID` is the **bundle ID** for the native flow (not a Services ID).
- The refresh token is a credential. Supabase encrypts the database at rest; if you want more, keep it in Supabase Vault instead.
- Tested here: the JWT signing, the Apple request format and the table's permissions (`supabase/functions/_shared/apple.test.ts`, `supabase/tests/db.test.ts`). Not tested here: talking to the real Apple servers.
