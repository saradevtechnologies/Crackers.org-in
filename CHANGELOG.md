# Changelog

## Unreleased — Mobile app (setup)

- New `mobile/` folder: one Expo (React Native) app for Android and iOS. Customers log in with mobile + SMS code; sellers with mobile + SMS code or email + password; admins are told to use the website. First screens: product list, my orders, seller orders. See `mobile/README.md`.
- `POST /api/mobile/password-login`: email + password login for the app, with the website's lock-out (the logic moved to `src/lib/password-login.ts`, shared with the website). Admins get no session.

## Unreleased — QR delivery confirmation

Run `0020_qr_delivery.sql` after 0019, and set `QR_TOKEN_SECRET` (at least 32 random characters) in Vercel.

- **Parcel label:** when a payment is confirmed, each shop's part gets a 4-digit handover code and a label to print (*Seller → Orders → Print label*: A6, 4 per A4, or 100×150 mm thermal; box count; English, Tamil, Hindi). The QR holds only a random token (`/d/<token>`); the database stores only its hash. The handover code is never on the label: the shop writes it on the LR.
- **Customer scan:** scanning with the phone camera, logged in with the order's account, marks that shop's part delivered and shows the handover code for the lorry office. Other accounts only see "This parcel belongs to another account". Scanning twice is fine. Rate-limited per user and per IP.
- **QR damaged:** *QR not working?* on the order page sends a code to the order's mobile (3 a day), then shows the handover code and a *Confirm delivery* button.
- **WhatsApp replies:** customers can reply `DELIVERED ORD-10023` or `PROBLEM ORD-10023` (only from the order's mobile; cloud mode only).
- **Reminders and auto-confirm:** a new daily cron (`/api/cron/delivery`, 7:30 IST) reminds on day X and X + 2 after dispatch and auto-confirms on day Y (defaults 4 / 8), never with an open problem. Admin → Settings → *Delivery (QR scan)* replaces "Mark received automatically after" and "Not collected after".
- **Problems:** within 48 hours of delivery (setting) the customer can report not received, damaged, missing or wrong items, with a photo (private bucket `delivery-issues`). Admins see them under *Order tracking → Delivery problems* and resolve them with a note.
- **Payouts:** a part counts only 48 hours after delivery and never while a problem is open.
- **Admin:** *Confirm delivery* (with a reason), *New QR* / *New QR + code* (old QR stops working; the shop is told to reprint), delivered-via badges (QR, code, reply, support, auto). Everything is logged.
- **Messages** moved to one table (`message_templates`) with English wording; Tamil and Hindi can be added there.
- **Mobile app ready:** `POST /api/delivery/confirm` and `POST /api/delivery/issue` with a Supabase bearer token, and placeholder `.well-known` files for app links.
- Removed: the customer's *I received it* / *Not received yet* buttons from 0017 ("not received" is now a delivery problem). Old orders keep their history as `otp` / `button`.

## Unreleased — Pickup OTP removed

Run `0019_remove_pickup_otp.sql` after 0018.

- The 4-digit pickup OTP is gone: new orders don't create one, the dispatch message and order page no longer show it, and the shop's "Mark delivered" (OTP) button is removed. The shop and customer can't contact each other, so the shop could never get the code.
- A parcel is now closed only by the customer (*I received it*), an admin (*Mark delivered*), or automatically after the set number of days. The shop sees "Waiting for the customer to confirm".

## Unreleased — Live updates, lists, payment confirmation

Run `0018_realtime_more.sql` after 0017.

- Live updates: the customer's order page and orders list, the admin dashboard, orders, tracking, sellers, refunds and payouts, and the whole seller panel refresh by themselves (no reload) when an admin confirms a payment, a shop packs or dispatches, and so on. Realtime applies each table's RLS. Pages also refresh when the tab comes back into view.
- Order page: after "Update payment details" the QR code and form are replaced by a "Payment details received" summary (amount, UTR / reference, screenshot, time). "Change" reopens the form.
- Seller orders: each tab shows its count, plus search (customer, town, PIN, LR no.), Retail/Bulk and Placed (7/30/90 days) filters and pages of 25.
- Search, filters and pages on every seller and admin list: seller products, payouts, referrals; admin payments, bulk buyers, sellers, referred sellers, refunds, payouts, WhatsApp outbox, contact messages, activity log (who + type), catalogue review (listed/unlisted/green). Order tracking gets a text search and shows 30 cards per column with "Show all".
- Header: the search bar no longer pushes Shop / Quick order onto a second line after signing in.
- Account: removed the "Are you a licensed manufacturer?" card.
- UPI payment form: picking the payment screenshot fills in the UTR automatically (tesseract.js, read in the browser, loaded only when a screenshot is picked). The customer is asked to check it; typing the UTR by hand works exactly as before and is never overwritten. Bank transfer references stay manual.

## Unreleased — Customers confirm they received their parcel

Run `0017_customer_received.sql` after 0016.

- Customers tap **I received it** on their order page, so the shop doesn't need the pickup OTP (removed completely in 0019).
- If they forget: WhatsApp reminders 3 and 7 days after dispatch and a last notice the day before. After that the parcel is marked received automatically (default 14 days; Admin → Settings → "Mark received automatically after"). Reminders go out with the 8:00 daily summary cron.
- **Not received yet** stops the reminders and the automatic confirmation. It shows in red on Order tracking, the admin order page and the shop's orders. Admins can **Mark delivered** after checking (logged).
- The orders list shows "On the way · tap when received", and the dispatch message links to the order page.
- The shop gets a WhatsApp message when the customer, an admin or the automatic rule closes a parcel, because that's when it counts for their payout.

## Unreleased — Contact page, WhatsApp button, demo customer

Run `0016_contact.sql` after 0015.

- Contact page (`/contact`): call, WhatsApp, email, hours, a message form and a Google map. Details are edited in Admin → Settings → Contact details; messages are listed in Admin → Contact messages. The form is rate-limited.
- "Contact" in the header (an icon on phones).
- Floating WhatsApp button (bottom left) on shop pages, with an enquiry message that names the product on product pages.
- Product page: green tick and tooltip on "Licence verified", shown only for approved shops.
- Temporary demo access: with `DEMO_OTP_ENABLED=true`, the test customer's number (+91 90000 00001) logs in with a fixed code. Remove when SMS goes live (see `src/lib/demo-phone.ts`).

## Unreleased — Quick order, product photos, seller sign-up, Hindi

Run `0014_quick_order_photos.sql` after 0013, then `0015_seller_self_signup.sql`.

- Quick order (`/quick-order`): the whole price list on one page, grouped by category, with filters (shop, category, search, green, in stock, offers, sort), MRP, per-box and per-piece rates, a quantity stepper, a running total and each shop's minimum order. Checkout stays locked until every shop's minimum is met.
- Products: up to 3 photos (1 required before a product can be listed, enforced in the database), pieces per box and an offer line. Product pages show a photo gallery and the per-piece rate. Imported products stay hidden until they have a photo.
- Seller registration: public `/sell` page and `/sell/start`, the same form as Admin → Add seller. The shop is saved as pending and a verification email is sent; the link verifies the email and lets the seller set a password and log in. Admins can approve only after the email is verified ("Email not verified yet" badge, also enforced in the database). Products can be listed only after approval. Admin → Sellers → "Sign-up link & QR" for sharing.
- Login: an email with no account now just says so, with links to mobile login and shop registration.
- Quick order: the minimum-order notice moved from the top of the page into a pop-up shown when the inactive "Continue to checkout" button is tapped.
- Language: English and Hindi (Tamil removed). Customer pages, menus and category names are translated; admin and seller panels stay in English.
- Admin: shop filter on every CSV export; activity log no longer links to deleted sellers or orders (shows "deleted" instead of a 404).
- Speed: sessions are checked locally from the signed token (no Auth round trip per page) and missing foreign-key indexes were added.

## Unreleased — Business address and 2026 price list

Run `0013_business_details.sql` after 0012.

- Business details (CRACKERS.ORG.IN, Naranapuram, Sivakasi - 626189; 93839 99222 / 93803 00300; sales@crackers.org.in) live in `src/lib/business.ts`.
- Shown in the site footer and on a new `/contact` page; used as the invoice issuer (empty fields only, so edits in Admin → Settings are kept).
- `data/crackers-price-list-2026.csv`: the 267 products from the 2026 price list, ready for Seller → Products → Import. The price-list code is in each description; MRP = rate.

## Unreleased — Seller referrals, order details on WhatsApp, WhatsApp health check

Run `0011_seller_referrals.sql`, then `0012_whatsapp_orders.sql`, after 0010.

- Refer a seller (seller menu): the new shop confirms by email, an admin approves under Sellers → Referred, then the invite goes out. No shop or login exists before approval.
- Public shop registration checks mobile, email, GSTIN and licence number for duplicates.
- Checkout asks whether to send order details on WhatsApp (changeable in Account). Order pages always show a WhatsApp card; shops are told about each paid order.
- Admin → WhatsApp outbox: health checks, a test message with delivery status, and a warning on every admin page when WhatsApp needs attention.
- Messages are claimed before sending (no double sends), retried on temporary errors, and marked delivered or read through the webhook.

## Unreleased — Delete seller dialogs and login redirects

Run `supabase/migrations/0010_delete_seller_reason.sql` after 0009.

- Delete seller asks in two separate dialogs: an optional reason (kept in the activity log), then the Shop ID.
- Admins and sellers always land in their own dashboard after any login (password, mobile OTP, email link), and skip the login pages when already signed in. Links to a page inside their own dashboard still open that page.
- `safeNext` refuses control characters and backslashes (open-redirect hardening).

## Unreleased — Password flows fixed

Run `supabase/migrations/0009_delete_seller.sql` (it also removes the helper 0008 added).

- Fixed "This link has expired" after invite links, reset links and typed codes. Supabase marks every email sign-in the same way ("otp"), so the app couldn't tell an invite or reset apart and refused the password form. The server now records the verification itself when it checks the link or code, tied to that browser session for an hour.
- Typing the email code and then tapping the same email's button no longer says "expired".
- Flows: invite → Create your password → dashboard; Forgot password → email code → new password → dashboard; Change password (dashboard menu, or seller Shop settings) → email code → new password → dashboard. After setting a password, sellers land on /seller and admins on /admin.
- The mobile code on resets is now optional: `RESET_PHONE_CHECK=true` (needs `OTP_SENDER`).
- Dialogs: typing in a dialog's text box no longer jumps focus to the Close button.
- Delete seller: goes back to the sellers list after deleting; 0009 refreshes Supabase's API so the function is found straight away.

## Unreleased — Seller onboarding and email fixes

Run `supabase/migrations/0008_first_password.sql` after 0007, then `npm run email:push` (needs a Supabase access token with *project admin write*).

- Seller invites open straight onto "Set your password": no Continue tap, no email code, no mobile code. A login that has never had a password (invited seller, mobile-only seller) also skips the mobile code when setting one up from a reset email. Changing an existing password still needs the mobile code for sellers, admins and bulk buyers.
- Email login and Forgot password say "No user found." for emails with no login, and nothing is sent to them. Mobile login still signs up new customers.
- Money inputs (minimum orders, MRP, prices, bulk price, bulk minimum) show Indian commas while typing and select the whole amount on click.
- Add seller: minimum order starts at ₹5,000; email, mobile, GSTIN and licence number are checked against every existing shop as you type and again on save.
- `email:push`: also sets the code length to 6 digits (Supabase's new-project default is 8), raises the email limit to 100 an hour (Supabase's built-in mailer allows 2), skips a placeholder support phone, and no longer crashes Node on Windows when it finishes.
- Owners can delete a seller completely from the seller page (for test shops): shop, products, licence and photos, and the login, so the email and mobile can be reused. Type the shop ID to confirm. Refused for shops with orders, invoices or payouts. Run `supabase/migrations/0009_delete_seller.sql`.
- Tests: `supabase/tests/0008_test.sql`, `supabase/tests/0009_test.sql`, `src/lib/money-input.test.ts`.

## Unreleased — Account security

Run `supabase/migrations/0007_account_security.sql` after 0006. Set `OTP_SENDER` (whatsapp or msg91) in production.

- Password resets for sellers and admins now need a code on their registered mobile (bulk buyers already did). First-time seller/admin invites need it too. Seller/admin resets with no mobile on file are blocked until an admin adds one.
- Nobody can change their own reset mobile (`profiles.phone` is no longer user-editable).
- Shop mobile, UPI and payout bank account are no longer seller-editable. Bank/UPI changes are requests: the shop's WhatsApp is alerted, an owner approves after calling the shop, and payouts use the old account until then. New page *Sellers → Payout accounts to verify*, dashboard card and badge.
- Admins can change a shop's mobile (seller page) and owners an admin's mobile (Admins page); the old number is told on WhatsApp. All logged in the activity log.
- WhatsApp setup links sent by admins now also need the mobile code, so a link seen in the outbox is useless on its own.
- Tests: `supabase/tests/0007_test.sql` (17 checks), `src/lib/phone-gate.test.ts` (6 tests).

## Unreleased — Email login fixes

- **Fixed:** reset and invite links showed "This link has expired" with Supabase's default emails (the login arrives after `#`, which the server never sees). `/auth/finish` now reads it in the browser.
- **Codes instead of links:** *Forgot password* now emails a code and shows a box to type it, so it works on any device and isn't broken by email apps that pre-open links. `/auth/code` accepts codes from invite emails too.
- Email buttons open `/auth/open` with a *Continue* button; the one-time token is only used on that tap.
- Clearer "expired" page (why it happens, get a new code, or type a code). A 60-second resend timer, and "only the newest email works" shown everywhere.
- **Seller login help** on the admin seller page: login status, *Email a login code*, *Send setup link on WhatsApp* (rate-limited and logged in the activity log).
- Seller login page: *New seller? Set up your password*.
- **Branded emails** in `supabase/templates/` and `npm run email:push` to install them with the `Crackers.org.in <sales@crackers.org.in>` sender.
- Adding a seller whose login already existed no longer reports "invite sent" when the email failed.

## Unreleased — Premium admin panel

Run `supabase/migrations/0006_admin_speed_and_realtime.sql` after 0005.

- **Payments inbox:** list + detail layout, large amount and grouped UTR with copy, inline screenshot with zoom, two-tick check before confirming, instant removal with auto-advance, preset reject reasons, keyboard shortcuts (J/K/C/R), full-screen sheet on phones, live updates (Supabase Realtime) and duplicate-UTR warnings.
- **Bank statement matching** in the browser (CSV, never uploaded) with *In statement / Amount differs / Not in statement* tags and auto-ticked checks. Unit tests in `src/lib/statement-match.test.ts`.
- **Bulk confirm** ("Select several") with a final review; unmatched payments must be acknowledged.
- **Speed:** menu badges stream in after the page (no more 9 queries before every admin page), placeholder layouts instead of the full-screen spinner, actions update the screen instantly, screenshot links fetched only when opened, new indexes.
- **Ctrl K quick search** on every admin page; the Search page uses the same engine (now also finds UTRs).
- **New look** for both panels: grouped side menu with icons and current-page bar, slim top bar, phone bottom bar with live badges, page headers with summary strips, segmented tabs with counts, filter chips, status pills, stat cards, panels, empty states.
- **Dialogs and toasts everywhere:** every confirm/reason prompt in the admin and seller panels uses an in-page dialog (bottom sheet on phones), never the browser's `confirm()`.
- Redesigned: dashboard (greeting, "Needs action" cards, today, season card, top shops/products with bars), All orders (search, status/type chips, pagination, phone cards), order page (progress per shop, customer/payment panels, timeline), tracking board, sellers, bulk buyers, refunds, payouts, settings (sticky save bar), admins, activity, exports.

## Unreleased — Invoices in our name, payouts after delivery

Run `supabase/migrations/0005_invoice_issuer_and_payout_rule.sql` after 0004.

- **Payouts** include a shop's order only after it is **delivered** (was: dispatched). Still created once a week by an owner.
- **Invoices** are issued by **crackers.org.in**: business name, GSTIN, address, phone, email and number prefix come from *Admin → Settings → Invoice details*. One site-wide number per financial year (`CRK/2026-27/00001`). The supplying shop appears only by shop ID. Columns renamed: `seller_name/gstin/address` → `issuer_name/gstin/address`, plus `shop_id`.
- Confirming a payment still asks first and can't be undone (as agreed).

## Unreleased — Admin dashboard, payouts, invoices

Run `supabase/migrations/0004_admin_tools.sql` after 0003. Existing admins become **owners**. Set `CRON_SECRET` in Vercel.

### Added
- Admins and sellers land on their panel after logging in.
- **Owner / staff admins** (`profiles.admin_level`) and an **Admins** page to add admins by email or mobile, change access or remove it. The last owner can't be removed.
- **Dashboard** "Needs action" list, today's numbers, season totals, top shops and products, plus a global **search** page.
- **Add seller** (approved straight away; mobile OTP login plus an optional email invite, reusing existing logins), an approval checklist, preset reject/suspend reasons, WhatsApp to the seller on every status change, and a **seller detail** page.
- **Order tracking board** with late flags, *Nudge shop* and *Call shop*.
- Payments: duplicate-UTR warning and unpaid-order reminders.
- **Refunds owed** (created automatically when a shop cancels after payment) with *Mark refunded*.
- **Invoices** (sample design) issued on payment confirmation, per shop, numbered per shop and financial year. Linked from the customer, seller and admin order pages and from the WhatsApp message.
- **Commission** (default plus per-shop rate, fixed per order) and **weekly seller payouts** with *Mark paid* + UTR. Sellers get a *Payouts* page and a payout bank account in *Shop settings*.
- **Activity log** of admin actions; **CSV exports** (orders, payments, invoices, payouts, refunds).
- **Daily WhatsApp summary** to owners at 8:00 IST (`/api/cron/daily-summary`, `vercel.json`).
- Panel layout: grouped menu, current-page highlight, a folding menu and a bottom tab bar on phones.
- 28 more SQL checks (`npm run test:sql`, 63 in total).

### Changed
- Settings are owner-only (also in RLS). `admin_confirm_payment`, `admin_reject_payment` and `admin_set_seller_status` now log the action and send WhatsApp messages.

## Unreleased — Bulk buyers, OTP login, safer password reset

Run `supabase/migrations/0003_bulk_buyers_and_auth.sql` and follow **"Supabase dashboard setup for bulk buyers & OTP"** in the README before deploying.

### Added
- **Mobile OTP login** for customers (`/login`): +91 number → 6-digit SMS code → name on first login. Resend after 30 s, at most 3 resends per 10 minutes, with friendly wait times.
- **Sign-up chooser** (`/signup`): "Buying for home or family" (OTP) or "I own a crackers shop" (bulk application). The bulk minimum comes from settings.
- **Bulk buyers** (replace "wholesale"):
  - Public 3-step application `/bulk/apply`: draft saved on the device, documents uploaded through signed URLs to the private `bulk-docs` bucket, rate limits (3 per mobile and 10 per network per day), duplicate check, optional Cloudflare Turnstile, WhatsApp receipt.
  - Public status check `/bulk/status` (application number + mobile), and "apply again" after a rejection (`?resubmit=BLK-…`).
  - Admin review `/admin/bulk`: tabs, 10-minute document links, expired-licence badge, Approve (Supabase invite email, or reset email when the address already has a login), Resend invite (once per 2 min), Reject with preset reasons, Suspend / Reactivate, Approve renewal.
  - Bulk login `/login/bulk` that tells pending applicants where their application is.
  - Bulk prices: new `product_bulk_prices` table, readable only by active bulk buyers, the product's seller and admins. Shown on product cards and pages to bulk buyers only.
  - Estimate order-type choice (Bulk / Regular) with "Add ₹X more" progress; bulk checkout prefilled from the application with the GSTIN shown.
  - Bank transfer payment (NEFT/RTGS/IMPS): bank details with copy buttons, 10–22 character reference, optional receipt.
  - Licence renewal from *My account*; "Bulk prices are paused" banner when suspended, expired or under renewal.
  - `/admin/settings`: bulk minimum, bank details (account number entered twice), site URL.
- **Password flows:** `/auth/confirm` (email link landing), `/auth/link-expired`, `/auth/set-password` (8+ characters, common-password block, show/hide, live checklist), `/forgot-password` (same answer whether or not the email exists, 3 per hour), `/auth/reset-verify` with a **phone code for bulk buyers** (`step_up_otps`, sha256-hashed, 10 min, 5 tries, 30 s resend gap, 5 per hour). After a password change, other sessions are signed out and a WhatsApp alert is queued.
- 5 wrong passwords → 15-minute pause (not permanent) for email logins.
- **English / Tamil** wording in `src/lib/copy.ts` with `t()` and a header language toggle (cookie).
- **API routes for the mobile app:** `POST /api/bulk/apply`, `/api/bulk/finalize`, `/api/bulk/status` (public, CORS `*`), `/api/bulk/renewal-upload` and `/api/admin/bulk/approve` (bearer token).
- Admin payments: All / UPI / Bank transfer filter, BULK badge, bank-transfer confirm wording. Seller orders: BULK badge, buyer shop name and GSTIN.
- Seller product form, list and CSV import: **Bulk price** (CSV column `bulk_price`; `wholesale_price` is still accepted).
- Tests: `npm run test:sql` (migrations + 35 SQL checks on PGlite), `npm test` (step-up OTP rules).

### Changed
- `place_order(p_items, p_ship, p_order_type text default 'retail')` replaces the old boolean version.
- `submit_payment(p_order_id, p_ref, p_proof_path)`: the parameter is now `p_ref` (was `p_utr`). **Older app builds that call it with `p_utr` must be updated.**
- `handle_new_user()` ignores `account_type` in sign-up metadata and takes the phone from phone sign-ups.
- WhatsApp: `queue_message()` added; `queue_notification()` is now a wrapper. Neither can be called from the browser any more.
- Checkout prefills the phone from the login and no longer overwrites the profile phone.
- *My account*: phone is read-only; bulk buyers see shop, GSTIN, licence expiry, status and renewal.

### Removed
- Wholesale: `profiles.wholesale*`, `wholesale_status` type, `products.wholesale_price` / `wholesale_min_qty` (copied into `product_bulk_prices` first), `orders.is_wholesale` (→ `order_type = 'bulk'`), `request_wholesale`, `admin_set_wholesale`, `/admin/wholesale`, and the wholesale form on `/account`.
- Email + password sign-up for customers (`/signup` is now the chooser). Email login moved to `/login/email`.

### Security
- Bulk prices are no longer readable by anyone through the public `products` table.
- Bulk documents bucket has no browser upload policy; 8 MB and PDF/JPG/PNG limits are enforced by the bucket and on finalise.
- `find_user_by_email`, `queue_message` and `queue_notification` are service-role only.
