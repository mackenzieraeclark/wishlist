# Notes for App Review

Paste into App Store Connect > App Review Information > Notes, and fill in the sign-in fields there.

**Sign-in (required): create this account first**
1. In Supabase > Authentication > Users > Add user: email `REPLACE-review-email`, password `REPLACE-a-long-random-password`, tick "Auto Confirm".
2. Put the same two values in App Store Connect's "Sign-in required" fields, and run `npm run check:release` to confirm this file has no placeholders left.
3. Add some sample lists to that account so the reviewer has something to see.

In the app: Profile tab > Sign in > **I have a password**. (Everyone else signs in with Sign in with Apple, Google, or an emailed code.)

> **What the app is**
> WishList is not a marketplace. Users save products from retailers' websites into lists and share a list by link. The person buying opens the retailer's own website to check out; we never take payment for goods. The only in-app purchase is the optional "WishList Plus" auto-renewing subscription (private lists, more than 3 active lists).
>
> **To test sharing:** open any list > Send list > copy the link and open it in Safari. It shows the list, the shipping address and a checkout link per brand, no account needed.
>
> **User-generated content and safety (Guideline 1.2):** People can publish a profile only by choosing a handle, and profiles are found only by exact handle or link (there is no search or public feed of users). Any profile can be reported or blocked from the ··· menu on its page (e.g. open `https://<your-domain>/u/<handle>` or the app's profile screen). Reports go to a moderation queue that staff review at least daily, and accounts that break the Terms are suspended. Contact: Profile > Help > Contact support.
>
> **Friends, photos and groups (1.2):** Users connect only by typing an exact handle (no search or browse). Profile photos are private by default (visible only to connected people and group members) and only public if the owner opts in. Groups are join-by-invite-link only, capped at 30 people, and have no chat or comments. Any user or profile can be reported or blocked from their profile; blocking removes the connection and hides both people from each other. Reports go to a moderation queue where staff can view and remove a photo, or suspend an account.
>
> **Account deletion (5.1.1(v)):** Profile > Account > Delete account. Deletes immediately.
>
> **Subscription:** Profile > Upgrade to Plus. Shows price, period, auto-renew terms, Restore Purchases, and links to Terms and Privacy.
