# Store listing drafts

Copy these into App Store Connect and Play Console. Character limits are the stores' own. Check the app name is free before you commit to it; if "WishList" is taken, try "WishList: Gift Lists" or similar.

## Apple App Store
- **Name (30):** WishList
- **Subtitle (30):** Lists anyone can buy from
- **Promotional text (170):** Save products from any brand, send one link, and see what's been bought. No more duplicate gifts, no more guessing sizes.
- **Keywords (100, comma-separated, no spaces):** wishlist,registry,gift,birthday,wedding,baby,holiday,shopping,list,share,brands
- **Category:** Lifestyle (secondary: Shopping)
- **Support URL:** your site's support or contact page (can be `https://<your-domain>/privacy` until you have one, but a page with the support email is better)
- **Privacy Policy URL:** `https://<your-domain>/privacy`
- **Age rating:** answer the questionnaire honestly; expect **13+** or **12+** (user-generated content and links to outside websites; no purchases inside the app other than the subscription). The Terms say 13+.

**Description**
> Keep running lists for birthdays, holidays, weddings, baby showers and more, and share them with the people who love you.
>
> Save products from any brand. Connect your favorite brands and see what's new from them in your feed. Found something at a shop we don't list? Paste the link and WishList grabs the photo and price.
>
> Send one link. The person buying opens it with or without the app, sees what you want and where it ships, and checks out brand by brand on each retailer's own website. Your shipping details are entered once. They can remove anything they won't buy, and you see what's been bought.
>
> • Lists for any occasion, kept tidy: bought items move up, unbought items below, with a one-tap relist
> • Archive lists and items without losing them
> • Public profile with your favorite brands and public lists (found only by your exact handle)
> • Free: up to 3 active lists
> • WishList Plus: private lists protected by a code, and more than three active lists
>
> WishList isn't a store. Purchases are made on the retailer's own website.
>
> Plus renews automatically unless cancelled at least 24 hours before the end of the period. Manage it in your account settings. Terms: <your-domain>/terms · Privacy: <your-domain>/privacy

**What's New (v1.0):** First release.

## Google Play
- **App name (30):** WishList
- **Short description (80):** Keep wish lists for any occasion and share them with one link.
- **Full description:** reuse the App Store description above (limit 4000).
- **Category:** Lifestyle
- **Contact email:** your support email. **Privacy policy:** `https://<your-domain>/privacy`
- **Account deletion URL (required):** `https://<your-domain>/delete-account`
- **Target audience:** 13 and over. Do not select "children".
- **Ads:** none.

## Artwork (generated, in `store/`)
- `store/ios/1…5-*.png`: iPhone 6.9" screenshots, 1320 × 2868. Upload these to the 6.9" slot; App Store Connect scales them for smaller iPhones.
- `store/android/1…5-*.png`: Play phone screenshots, 1080 × 2160.
- `store/feature-graphic.png`: Play feature graphic, 1024 × 500. The Play icon (512 × 512) is `assets/icon.png` resized.
- Regenerate with `scripts/gen-store-screenshots.mjs` (instructions at the top of the file). Edit the headlines or demo data there.

**Be aware before you submit:**
- These are the real app rendered in a desktop browser with demo data and framed with a headline. Fonts differ slightly from a real iPhone, and the pictures on the items are abstract grey placeholders, not product photos. Apple requires screenshots to show the real app; framed renders are normally accepted, but screenshots taken in the Xcode Simulator from a real build are the safest, and real product photos look better.
- They show retailer names (Patagonia, LEGO and so on) as example list items. That is how the app is used, but if a reviewer questions it, switch to made-up brand names.
- There is no iPad set because the app is iPhone-only (`supportsTablet: false`).
