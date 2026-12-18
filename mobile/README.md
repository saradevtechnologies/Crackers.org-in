# crackers.org.in mobile app (Android + iOS)

One Expo (React Native) codebase for both stores. Customers and sellers log in here; admins use the website.
It talks to the same Supabase project as the website, and calls the website's `/api` routes for the few
things the database can't do alone (seller password lock-out, parcel scan rate limits, WhatsApp).

## What's in this first version

| Who | Login | Screens |
|---|---|---|
| Customer (retail and bulk) | Mobile number + SMS code; name asked once | Shop (product list), My orders, Account |
| Seller | Mobile number + SMS code, **or** email + password (same 5-wrong-tries lock as the website) | Orders (To do / On the way / Done), Account. Shops not yet approved see their status only |
| Admin | — | "Use the website" notice |

Parcel QR links (`https://crackers.org.in/d/<token>`) open in the app once app links are set up (below).

Next: product page, cart, checkout and UPI payment; order page; QR scanner; seller pack / dispatch / label;
push notifications.

## One-time setup (Windows is fine: no Mac needed)

1. **Install:** Node 20+ (you have it). In this folder: `npm install`.
2. **Environment:** copy `.env.example` to `.env.local` and fill in the website's Supabase URL and anon key.
   For local testing against `npm run dev` on your PC, set `EXPO_PUBLIC_SITE_URL` to your PC's LAN address,
   e.g. `http://192.168.1.20:3000` (the phone can't reach `localhost`).
3. **Expo account:** sign up at expo.dev, then `npx eas-cli@latest login` and `npx eas-cli@latest init`
   (adds the project id to `app.json`).
4. **Run on your phone:**
   - Android: `npx eas-cli@latest build --profile development --platform android`, install the APK, then `npx expo start`.
     Or install Android Studio and use its emulator: `npx expo run:android`.
   - iPhone: needs an Apple Developer account. `npx eas-cli@latest device:create` (register your iPhone),
     then `npx eas-cli@latest build --profile development --platform ios`, install, then `npx expo start`.
5. **Supabase:** Phone login already works the same as on the website. Nothing else to change for now.

## Building for the stores

```
npx eas-cli@latest build --platform all --profile production    # Android .aab + iOS .ipa
npx eas-cli@latest submit --platform all                        # upload to Play Console and App Store Connect
```

Set the production env vars on expo.dev (Project → Environment variables) or in `eas.json`, never the service
role key: everything `EXPO_PUBLIC_` is readable inside the app.

## App links (parcel QR opens the app)

Bundle id / package: `in.org.crackers.app`. Then in the website repo:
- `public/.well-known/assetlinks.json`: the SHA-256 from Play Console → Test and release → App integrity → App signing.
- `public/.well-known/apple-app-site-association`: replace `REPLACE_TEAMID` with your Apple Team ID.

`app.json` assumes the site is `crackers.org.in` (no `www`). Change `associatedDomains` and the Android
`intentFilters` host if it's different.

## Checks

```
npm run typecheck
npx expo-doctor
```
