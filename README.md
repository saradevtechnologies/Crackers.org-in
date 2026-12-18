# crackers.org.in — MVP

A marketplace for licensed Sivakasi firecracker sellers. Customers browse and order, licensed shop owners buy in bulk at bulk prices, sellers list products and dispatch by lorry parcel, and an admin verifies payments and approves sellers and bulk buyers.

**Stack:** Next.js 14 (App Router, TypeScript, Tailwind) · Supabase (Postgres, Auth, Storage, row-level security) · installable PWA.

---

## 1. Set up Supabase

1. Create a project at supabase.com (choose the **Mumbai** region).
2. Open **SQL Editor** and run each migration in order, pasting the whole file each time:
   1. `supabase/migrations/0001_init.sql`: tables, security rules, order functions, storage buckets, categories, default Delhi/Punjab blocks.
   2. `supabase/migrations/0002_hero_slides.sql`: home page hero carousel (*Admin → Home page slides*).
   3. `supabase/migrations/0003_bulk_buyers_and_auth.sql`: bulk buyers (replaces wholesale), phone sign-up, safer password reset. It runs in one transaction, so if it fails nothing changes.
   4. `supabase/migrations/0004_admin_tools.sql`: owner/staff admins, activity log, invoices, refunds, commission and weekly seller payouts. Existing admins become owners.
   5. `supabase/migrations/0005_invoice_issuer_and_payout_rule.sql`: invoices are issued in crackers.org.in's name, and payouts count only delivered orders.
   6. `supabase/migrations/0006_admin_speed_and_realtime.sql`: indexes for the admin queues, and live updates for the payments screen. Also check **Database → Publications → supabase_realtime** lists `orders` (the migration adds it; free plan is fine).
   7. `supabase/migrations/0007_account_security.sql`: locks the shop mobile, UPI and payout bank account (changes go through owner approval) and the mobile used for reset codes.
   8. `supabase/migrations/0008_first_password.sql`: removes a helper from an earlier version (safe to run, also done by 0009).
   9. `supabase/migrations/0009_delete_seller.sql`: lets owners delete a test seller completely (shop, products, files and login). Shops with orders or payouts can't be deleted.
   10. `supabase/migrations/0010_delete_seller_reason.sql`: optional reason when deleting a seller, kept in the activity log.
   11. `supabase/migrations/0011_seller_referrals.sql`: seller referrals and duplicate checks on shop registration.
   12. `supabase/migrations/0012_whatsapp_orders.sql`: order details on WhatsApp, delivery status and health check.
   13. `supabase/migrations/0013_business_details.sql`: business address and contact details.
   14. `supabase/migrations/0014_quick_order_photos.sql`: up to 3 product photos (1 required to list), pieces per box, offers, Hindi category names and speed indexes.
   15. `supabase/migrations/0015_seller_self_signup.sql`: self-registered shops must verify their email before an admin can approve them.
   16. `supabase/migrations/0016_contact.sql`: contact details in settings and the contact form messages table.
   17. `supabase/migrations/0017_customer_received.sql`: customers confirm they received their parcel, with WhatsApp reminders and automatic confirmation (needs the daily cron).
   18. `supabase/migrations/0018_realtime_more.sql`: live updates. Order pages, admin lists and the seller panel refresh by themselves when a payment is confirmed or a parcel moves on.
   19. `supabase/migrations/0019_remove_pickup_otp.sql`: removes the pickup OTP. Parcels are closed by the customer, an admin or the automatic rule.
   20. `supabase/migrations/0020_qr_delivery.sql`: QR delivery confirmation. Parcel labels with a QR code, a 4-digit handover code, WhatsApp reminders, auto-confirm, delivery problems and payout holds. Set `QR_TOKEN_SECRET` before shops print labels.
3. Do every step in **[Supabase dashboard setup for bulk buyers & OTP](#supabase-dashboard-setup-for-bulk-buyers--otp)** below. Phone login, invites and password resets don't work until you do.

## 2. Run the app

```bash
cp .env.example .env.local   # then fill in the values
npm install
npm run dev                  # http://localhost:3000
```

| Variable | What it is |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Same page. **Server only.** Bulk applications, invites, rate limits, step-up OTP, WhatsApp queue |
| `NEXT_PUBLIC_SITE_URL` | Your site, e.g. `https://crackers.org.in`. Used in invite/reset links and WhatsApp messages |
| `NEXT_PUBLIC_UPI_ID`, `NEXT_PUBLIC_UPI_NAME` | The UPI account customers pay to |
| `NEXT_PUBLIC_SUPPORT_PHONE` | Consignee phone for the LR; also shown in password emails and "link expired" pages |
| `WHATSAPP_MODE` | `manual` (default) or `cloud` |
| `NEXT_PUBLIC_OTP_EXPIRY_SECONDS` | Must match *SMS OTP expiry* in Supabase (recommended `300`). Used to tell "wrong code" from "expired code" |
| `RESET_PHONE_CHECK` | `true` adds a code on the registered mobile to seller, admin and bulk-buyer password resets (needs `OTP_SENDER`). Off by default: resets use the email code only. |
| `OTP_SENDER` | How the mobile reset code is sent: `console` (development only, prints to the server log), `whatsapp` or `msg91` |
| `WHATSAPP_AUTH_TEMPLATE_NAME` | Approved WhatsApp **authentication** template, for `OTP_SENDER=whatsapp` |
| `MSG91_AUTH_KEY`, `MSG91_OTP_TEMPLATE_ID` | For `OTP_SENDER=msg91` |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Optional Cloudflare Turnstile on the bulk application form. Leave empty to skip |
| `CRON_SECRET` | Any long random string. Protects `/api/cron/delivery` (7:30 IST delivery reminders and auto-confirm) and `/api/cron/daily-summary` (owners' 8 am WhatsApp summary). Vercel sends it automatically |
| `QR_TOKEN_SECRET` | At least 32 random characters (`openssl rand -base64 48`). Signs the parcel QR codes. **Never change it after labels are printed**: every printed QR would stop working. Development uses a fixed fallback |
| `REQUIRE_PHONE_FOR_ALL_RESETS` | `true` to require the phone code for seller/admin resets too. Default `false` (bulk buyers always need it) |

Checks:

```bash
npm run typecheck
npm test            # unit tests for the step-up OTP rules (hashing, expiry, attempts, resend)
npm run test:sql    # applies every migration to an in-memory Postgres (PGlite) and runs supabase/tests/*_test.sql
```

## 3. Make yourself admin

Customers sign up with their mobile number, so admins (and sellers who want an email login) are created in the dashboard:
**Authentication → Users → Add user → Create new user** (email + password, tick *Auto confirm*). Then run in the SQL editor:

```sql
update profiles set role = 'admin', admin_level = 'owner'
where id = (select id from auth.users where email = 'you@example.com');
```

Check it says **1 row** updated (0 means the email doesn't match a user). After that, add more admins from **Admin → Admins** (owner or staff) instead of SQL.

Log in at **/login/email** ("Seller or admin login" under the mobile form).

## 4. Try the full flow

1. **Seller:** sign in with a second mobile number (or an email user made in the dashboard) → *Account → Become a seller* → fill in GST, licence number, expiry and upload the licence. You get a random 5-digit Shop ID.
2. **Admin:** *Admin → Seller approvals* → view the licence → Approve.
3. **Seller:** *Shop settings* (set the minimum order) → *Products → Add product* or *Excel / CSV upload* (download the template first).
4. **Customer:** *Sign in* → mobile number → OTP → your name → add products → *Estimate* → *Continue* → delivery details → **Send enquiry** → scan the UPI QR → enter the 12-digit UTR (+ optional screenshot).
5. **Admin:** *Payments* → match the UTR with your bank statement → **Confirm and send to shops**. A WhatsApp update is queued for the customer.
6. **Seller:** *Orders* → Mark packed → Dispatch (transport, LR number, LR photo). The customer gets the LR number on WhatsApp.
7. **Seller:** after payment the shop gets a 4-digit **handover code** and prints the **parcel label** (*Orders → Print label*, A6 or thermal) with a QR code. Stick one on every box and write the handover code on the LR.
8. **Customer:** at the lorry office, scans the QR on the box with the phone camera (logged in with the order's mobile). That shop's part is marked delivered at once and the page shows the handover code to give the office. QR damaged? *Order page → QR not working?* sends a code to the order's mobile, then shows the handover code. They can also reply **DELIVERED ORD-10023** or **PROBLEM ORD-10023** on WhatsApp (cloud mode only).
   If nobody scans: WhatsApp reminders on day X and X + 2 after dispatch (default 4 and 6), and auto-confirm on day Y (default 8), never while a problem is open. Problems (not received, damaged, missing or wrong items, with a photo) can be reported up to 48 hours after delivery; they show in *Admin → Order tracking → Delivery problems*. A part counts for the seller's payout only 48 hours after delivery with no open problem. When every shop's part is delivered, the order completes and the customer sees sky shots and "Happy Diwali".

Bulk buyer flow:

1. **Shop owner:** *Sign up → I own a crackers shop* (`/bulk/apply`) → 3 steps (shop details, GSTIN + licence + documents, review) → gets an application number like `BLK-1001`. No login is created yet.
2. **Admin:** *Admin → Bulk buyers* → open the documents → **Approve**. Supabase emails a "Set your password" invite; a WhatsApp is queued.
3. **Shop owner:** opens the email → sets a password → logs in at `/login/bulk`. Product pages now show bulk prices.
4. **Shop owner:** fills the estimate to at least the bulk minimum (₹5,00,000 by default; *Admin → Settings*) → chooses **Bulk order** → checkout (prefilled from the application, GSTIN shown) → pays by NEFT/RTGS/IMPS to the bank details from *Admin → Settings* → enters the bank reference.
5. **Admin:** *Payments → Bank transfer* → checks the money arrived with that reference → confirms. The order then follows the normal seller flow, with a **BULK** badge and the buyer's GSTIN for the invoice.

## Supabase dashboard setup for bulk buyers & OTP

Do these once per Supabase project, in this order.

1. **Run `0003_bulk_buyers_and_auth.sql`** in the SQL editor (after 0001 and 0002).
2. **Authentication → Providers → Phone:** enable it and connect an SMS provider: Twilio, Vonage or Textlocal natively, or MSG91 through **Authentication → Hooks → Send SMS hook**. Set **SMS OTP expiry** to `300` seconds and put the same number in `NEXT_PUBLIC_OTP_EXPIRY_SECONDS`.
   **India:** register your sender ID and OTP template on the **DLT** portal through your SMS provider first. Without DLT approval, SMS to Indian numbers is silently dropped.
3. **Sender: Crackers.org.in <sales@crackers.org.in>.** Supabase's built-in mailer always sends as "Supabase Auth", only a few emails an hour, and only to your Supabase team members, so sellers never get it. Use a mail provider instead (Zoho Mail, Brevo, Resend or Google Workspace):
   - Add and verify the domain `crackers.org.in` with the provider: it gives you **SPF** and **DKIM** DNS records (add a **DMARC** record too). Without them the emails go to spam.
   - Put the provider's SMTP details in `.env.local` (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`; `SMTP_FROM_EMAIL` and `SMTP_FROM_NAME` default to `sales@crackers.org.in` and `Crackers.org.in`).
   - After it works, raise **Authentication → Rate limits → emails per hour**.
4. **Branded emails:** create a personal access token at <https://supabase.com/dashboard/account/tokens>, put it in `.env.local` as `SUPABASE_ACCESS_TOKEN` (never in Vercel), then run:
   ```bash
   npm run email:push -- --dry-run   # shows what will change
   npm run email:push                # installs it
   ```
   This installs the six designs in `supabase/templates/` (password reset, invite, magic link, confirm email, change email, re-authentication) with subjects like *"Your Crackers.org.in password reset code"*, your support number in the footer, the SMTP sender from step 3, and the redirect URLs from step 5. To do it by hand instead, paste each `.html` file into **Authentication → Email Templates** with the subject from `subjects.json`.
   Every email has a **6-digit code** and a **button**. People can type the code on the page they came from (it works on any phone or computer); the button opens a page with *Continue*, so email apps that pre-open links can't use it up.
5. **Authentication → URL Configuration:** set **Site URL** to `https://crackers.org.in` (email buttons use it) and add `https://crackers.org.in/**` and `http://localhost:3000/**` to **Redirect URLs** (`npm run email:push` adds them).
6. **Authentication → Sessions:** keep refresh tokens long-lived (the defaults are fine). Leave **"Single session per user"** and **inactivity timeouts** off, so people stay signed in on their phone.
7. **Authentication → Providers → Email → Password security:** enable **leaked password protection** if your plan allows it (the app already blocks common passwords and requires 8+ characters).
8. **Admin → Settings** on the site: enter the bank details (account number twice) and check the bulk minimum (default ₹5,00,000) **before** accepting bulk orders.
9. Pick an OTP sender for bulk-buyer password resets: `OTP_SENDER=whatsapp` (needs an approved WhatsApp *authentication* template with a copy-code button, name in `WHATSAPP_AUTH_TEMPLATE_NAME`) or `OTP_SENDER=msg91` (`MSG91_AUTH_KEY`, `MSG91_OTP_TEMPLATE_ID`). `console` refuses to run in production.

## How it works

### Roles and logins
- **Customers:** `/login` with mobile + SMS OTP (Supabase Phone Auth). The first login creates the account; we ask for a name once. No password, no email.
- **Bulk buyers:** apply at `/bulk/apply`; after approval they get an invite email, set a password, and log in at `/login/bulk` (email + password).
- **Sellers and admins:** `/login/email` (email + password), or a phone login if that's how they signed up. The role lives on the profile, not the login method.
- `profiles.role` (`customer` / `seller` / `admin`) and `profiles.account_type` (`customer` / `bulk`) can't be changed by users. New sign-ups are always `customer`, even if someone sends `account_type: 'bulk'` in the sign-up metadata.
- Bulk access is on only while the application is `approved` **and** the licence hasn't expired. Expired or suspended buyers can still log in, see a "Bulk prices are paused" banner, and renew from *My account*.
- After 5 wrong passwords in 15 minutes an email is paused for 15 minutes (never locked for good). Sessions stay signed in; there's no OTP on every visit.
- Password reset (`/forgot-password`): the email link goes through `/auth/confirm` → `/auth/reset-verify`. **Bulk buyers must also enter a 6-digit code sent to their registered mobile** (hashed, 10-minute expiry, 5 tries), so someone who gets into their email can't take over the account. Passwords: at least 8 characters, not on the common-password list, no other rules.

### Privacy (enforced in the database, not just the UI)
- Customers see only the seller's **Shop ID**. Business details are never sent to the browser.
- Sellers see only orders that the admin has confirmed, and for those only: customer name, town, PIN code, and the phone masked to the last 4 digits (`******6047`).
- Only the customer (or an admin, or the automatic rule) can mark a parcel delivered; the shop can't.
- Licences and payment screenshots are private files (owner + admin). Product and LR photos are public.

### Orders
- A cart with items from several shops becomes one **order** with one **sub-order per shop**. Each shop packs and ships its own part.
- All prices are recalculated on the server (`place_order(items, ship, order_type)`). Blocked PIN codes and states, shop minimum orders, stock and bulk eligibility are checked there too.
- `order_type = 'bulk'`: bulk price where the product has one (normal price otherwise), whole order ≥ the bulk minimum, paid by bank transfer (`payment_method = 'bank_transfer'`, 10–22 character reference). Retail orders are unchanged (UPI, 12-digit UTR).
- Bulk prices live in `product_bulk_prices`, which only active bulk buyers, the product's seller and admins can read. Pages don't even query it for anyone else.
- Order status: `payment_pending → payment_submitted → confirmed → completed` (or `rejected` / `cancelled`).
- Sub-order status: `awaiting_payment → confirmed → packed → dispatched → delivered` (or `cancelled` if the shop can't supply; admin refunds that part manually).

### WhatsApp
Every status change queues a message in the `notifications` table.
- **manual mode (free):** *Admin → WhatsApp outbox* shows each message with an **Open WhatsApp** button (pre-filled wa.me link). Send it from your business phone, then tap *Mark sent*.
- **cloud mode:** set `WHATSAPP_MODE=cloud`, `WHATSAPP_CLOUD_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and create an approved **utility** template (default name `order_update`) with 3 body variables: `{{1}}` name, `{{2}}` order number, `{{3}}` update text. Messages then send automatically after each action. Meta charges about ₹0.15 per message.

### Effects
`src/lib/effects.ts`: sparkle trail on the home banner, a sparkle burst on *Add*, one sky shot when payment is submitted, 5 when the customer first opens a confirmed order, 6 on completion. They're switched off for users with "reduce motion" on and scaled down on low-end phones.

### PWA
`src/app/manifest.ts` + `public/sw.js`: installable from Chrome ("Add to Home screen"). Replace the icons in `public/icons/` with your logo.

### Admin panel
- **Owner vs staff.** Owners see everything. Staff handle payments, orders, tracking, refunds, seller and bulk approvals. Settings, payouts, admins, the activity log and CSV exports are owner-only, enforced in the database too.
- **Dashboard (`/admin`):** a "Needs action" list (payments to verify, approvals, late dispatches, parcels not collected, refunds owed, unpaid orders, unsent WhatsApps), today's numbers, season totals, top shops and products, and one search box for order no. / phone / shop ID / BLK / LR / name.
- **Sellers:** *+ Add seller* creates an approved shop with a mobile (OTP) login, plus an email invite if you give an email. Approving needs the 4-item checklist; rejecting and suspending use preset reasons. The seller is told on WhatsApp either way. Each seller has a page with sales, average dispatch time, late dispatches, commission and payouts.
- **Order tracking (`/admin/tracking`):** Paid → Packed → Dispatched → Delivered, with late cards in red, *Nudge shop* (WhatsApp) and *Call shop*. "Late" thresholds are in Settings.
- **Payments (`/admin/payments`):** an inbox. List on the left, the selected payment on the right with the big amount, UTR (grouped in 4s, *Copy*), screenshot with zoom, customer, shops, and two checks to tick before **Confirm**. Confirming removes the row instantly, shows a toast and opens the next payment. Reject uses preset reasons. Keyboard: `J`/`K` move, `C` confirm, `R` reject, `/` search. On phones, tap a payment for a full-screen view with a fixed Confirm bar.
  - **Match bank statement:** load your bank's CSV statement. Each payment is marked *In statement* (UTR and amount found), *Amount differs* or *Not in statement*, and matched ones are pre-ticked. The file is read in your browser only and never uploaded.
  - **Select several → Confirm N:** bulk confirm with a final check. Any payment not matched in the statement must be acknowledged first. One by one remains the default.
  - **Live:** new payments show a "N new payments" pill; payments another admin handles disappear with a notice.
  - Duplicate-UTR warning, waiting-time colours (green < 2 h, amber < 6 h, red), tabs for *To verify / Not paid yet / Confirmed today*, UPI / bank filter, *Send reminder* for unpaid orders.
- **Refunds:** when a shop cancels after payment, the amount appears in *Refunds owed*. Send the money back, then *Mark refunded* with the reference, and the customer is told.
- **Invoices:** issued by **crackers.org.in** (name, GSTIN, address from *Admin → Settings → Invoice details*), one per shop part of an order, numbered `CRK/<FY>/00001` across the whole site. They're issued automatically when a payment is confirmed. The shop appears only by its shop ID, so customers never see seller business details. The link goes in the WhatsApp, and buyer, seller and admins can open and print it. **The layout is a sample design** (`src/app/invoice/[id]/page.tsx`, assumes 18% GST included in prices).
- **Payouts (owner, weekly):** a shop's part becomes payable only once it's **delivered** (the customer confirmed receipt, an admin marked it, or it was marked automatically). *Create this week's payouts* makes one payout per shop (sales − commission). Transfer the money, then *Mark paid* with the UTR, and the seller gets a WhatsApp. Commission is a default in Settings with optional per-shop rates, fixed on each order when it's placed. Sellers see their payouts at *Seller panel → Payouts* and add their bank account in *Shop settings*.
- **CSV exports:** orders, payments, invoices, payouts and refunds by date range.
- **Everywhere:** `Ctrl K` (or `/`) quick search for orders, phones, UTRs, shops, BLK and LR numbers, and pages. Proper confirm dialogs (bottom sheets on phones) instead of browser pop-ups, toasts after every action, placeholder layouts while pages load, and menu badges that load in the background so pages appear straight away. Shared pieces live in `src/components/admin/kit.tsx`, `src/components/Feedback.tsx` and `src/components/admin/client.tsx`.
- **Account security:**
  - **Passwords:** first-time sellers set theirs from the invite email (button or code) and go straight to their dashboard. *Forgot password* and *Change password* (dashboard menu) email a 6-digit code; typing it, or tapping the email's button, opens the new-password form. Only a browser that verified the email link or code in the last hour can set a password. To also require a code on the registered mobile for seller, admin and bulk-buyer resets, set `RESET_PHONE_CHECK=true` (needs `OTP_SENDER`).
  - Nobody can change their own mobile. Admins change a shop's mobile on the seller page; the old number gets a WhatsApp.
  - Sellers can't edit their payout bank account or UPI. They *request a change* in *Shop settings*; their registered WhatsApp is alerted, and an **owner** approves it in *Sellers → Payout accounts to verify* after calling the shop on its registered number. Payouts keep going to the old account until then.
- **Seller can't log in?** Open the seller in *Admin → Sellers*. The **Login** box shows the login email and mobile, and when they last logged in. **Email a login code** sends a fresh code; **Send setup link on WhatsApp** sends a one-time link to the shop's registered number. New sellers can also use *Seller login → New seller? Set up your password*.
- **Daily summary:** `vercel.json` calls `/api/cron/daily-summary` at 8:00 IST. Every owner with a mobile on their profile gets yesterday's sales and what's waiting. Set `CRON_SECRET` in Vercel.
- **Delivery (QR):** `vercel.json` calls `/api/cron/delivery` at 7:30 IST: reminders, then auto-confirm. Days are set in *Admin → Settings → Delivery (QR scan)*. Admins can confirm a parcel by hand (with a reason), print a **New QR** (the old one stops working) or **New QR + code**, and resolve problems; all of it goes to the activity log. Mobile app API: `POST /api/delivery/confirm {token}` and `POST /api/delivery/issue {sub_order_id, type, note, photo}` with `Authorization: Bearer <Supabase access token>`. Fill in `public/.well-known/assetlinks.json` and `apple-app-site-association` when an app exists, so `/d/*` links open in it.

## Things to change before launch
- **Wording:** `src/lib/copy.ts` holds "Send enquiry" etc. Change it once your lawyer confirms the model (platform sale vs. enquiry to the seller).
- **Who collects money:** today the customer pays the platform UPI (`NEXT_PUBLIC_UPI_ID`). To pay sellers directly instead, show each sub-order with the seller's `upi_id` in `PaymentPanel.tsx` and let sellers confirm payment.
- **Legal pages:** `src/app/(shop)/[info]/page.tsx` has placeholder Terms and Privacy text.
- **Logo:** search for `LOGO` placeholders in `Header.tsx` and `PanelShell.tsx`.
- **Bank details:** fill in *Admin → Settings* before accepting bulk orders.
- **Invoice details:** fill in your GSTIN and address in *Admin → Settings → Invoice details* before confirming the first payment.
- **Invoice design:** replace the sample layout in `src/app/invoice/[id]/page.tsx` (GST rate, wording, logo) once your accountant confirms the format.
- **Commission:** set the default in *Admin → Settings* before the first orders (it's fixed on each order when placed).
- **Blocked areas:** review *Admin → PIN code / state blocks* each season; local rules change every year.

## Project map
```
supabase/migrations/                database: 0001 schema, 0002 hero slides, 0003 bulk buyers + auth
supabase/tests/                     SQL tests (npm run test:sql) and Supabase stubs for them
src/lib/                            supabase clients, auth guards, estimate store, effects, UPI, WhatsApp,
                                    copy.ts (all wording, English + Tamil), bulk.ts (applications), otp-*.ts
src/components/                     header, product card, panel shell, UI pieces
src/app/(shop)/                     storefront: home, products, estimate, checkout, orders, account, sell,
                                    login (OTP / email / bulk), bulk/apply, bulk/status, forgot-password, auth/*
src/app/api/                        JSON routes for the mobile app (bulk apply/finalize/status/renewal-upload, admin approve)
src/app/seller/                     seller panel: dashboard, products, CSV import, orders, settings
src/app/admin/                      admin panel: payments, orders, sellers, bulk buyers, catalogue, blocks, outbox, slides, settings
```

## Deploy
Vercel (Mumbai region `bom1`) or any Node host: `npm run build && npm start`. Add the same environment variables there.
#   C r a c k e r s . o r g - i n  
 