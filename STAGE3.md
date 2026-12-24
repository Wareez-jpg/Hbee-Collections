# Hosted unpaid checkout

> Historical rollout and local practice notes. The current preview uses real Auth and restricts business writes. Hbee-dev is production. Follow the [README](README.md) for isolated setup and [handover](DEVELOPER_HANDOVER.md) for current delivery rules. Never replay old migrations.

Vercel Preview (stage3/orders) and Production use Hbee-dev. Keep Vercel authentication enabled. Use fictional buyer details. No payments, reservations, customer mail or shipping. The owner receives a Resend alert linked to /#admin/orders/<reference>. Sign in with an approved Supabase account and refresh Orders to see new records.

Server-only Vercel secrets are HBEE_CHECKOUT_SECRET, RESEND_API_KEY and HBEE_ORDER_EMAIL. Never prefix these with VITE_. Only VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are browser settings. Apply the orders, owner_alerts and preview_checkout migrations in order after product setup. Provision the SHA-256 digest of the random server secret in hbee_checkout.settings separately. GET /api/checkout checks configuration and rejects an empty bag internally without sending mail. This does not verify inbox delivery.

The hosted preview does not use tests/place-order.sql. Delivery remains unquoted. Existing preview orders cannot ship. The dashboard shows Resend acceptance or failure separately from the order. If a notification fails, check the order and Resend logs before retrying. There is no automatic background mail worker on Vercel.

# Stage 3 on your PC

Use `npm run dev` for the [shared catalogue](http://127.0.0.1:5195/). Sign in at /#admin with your Supabase account. Checkout previews guest details, reviews the bag against current stock and prices, then keeps a receipt in this tab only. Contact details stay in memory. No order is submitted, stock reserved, email sent or payment taken. Use fictional details. The original starter slideshow is available until the owner replaces it.

## Isolated practice orders

Start in C:\Development\HBEE\Hbee-Collections on branch stage3/orders.

```powershell
npm.cmd run dev:practice
```

Use [the shop](http://127.0.0.1:5186/#shop), [the 390px preview](http://127.0.0.1:5186/phone.html) and [the owner dashboard](http://127.0.0.1:5186/#admin).
The local test login is owner@example.test with the disposable fixture password `disposable-test`. It has no access to Hbee-dev. No keys or .env changes are needed. The shop, admin, guest checkout, tracking and email previews share one local database. The older stage3 and tracking commands are aliases for dev:practice. Use only fictional details. The sample order reserves two of the four necklaces.

## Personal welcome

Sign in and select Edit name or Add your name on the main dashboard. Save the name you want to see. The PC test account starts as Wareez. Each Supabase account can save its own greeting in its profile when running the connected version. Changing the greeting never grants or removes access.

## Try a complete order

Practice records stay in the dashboard. The shop hides names marked as demo, sample or test. With no published stock, Shop All shows Hbee’s collection guide. The default test delivery area is also hidden.

1. Use a published piece with a photo, confirmed price and available stock. Select Add to bag, then Checkout.
2. Use fictional contact details for a local check. Only active delivery areas with non-placeholder names appear. If there are none, the shop offers delivery enquiries and keeps order submission unavailable.
3. Choose Save order. The receipt opens the saved order’s private tracking page. Use Copy tracking link and reopen it in a second tab. Compare its reference with the one under Orders & delivery. Tap Refresh if the dashboard was already open.
4. Select the order. Start processing, add an optional tracking reference, mark shipped and mark delivered. Customer confirmations are disabled during testing.
5. Try cancelling a different order before shipping. Its units return to stock. Review and republish previously sold-out pieces manually. Items in order history can be archived but cannot be deleted.
6. In Delivery settings, add or change a test area and fee. Uncheck availability to hide it. Previous orders retain their original details.

Orders, photos, stock, delivery settings and tracking links survive restarts. The database lives in `C:\Development\HBEE\Hbee-local-data` beside the project. Keep this folder private. Stop the server before copying it for backup. The first start creates one sample order. Sign in again after restarting. Use fictional details only. The local server uses ports 5186 and 5187 and ignores .env.local. Use Ctrl+C in its terminal to stop it.

The local server accepts ten checkout attempts per rolling minute across all tabs. The limit resets when the server stops. A hosted checkout needs its own shared limit and another concurrent purchase test against independent database connections.

## Files and checks

- main.jsx controls the bag and confirmation screen. Orders.jsx contains checkout, order history and delivery settings. orders.css handles layout.
- supabase/migrations/20261217000600_orders.sql follows the five Stage 2 migrations. It defines protected order records, delivery areas and status transitions. This change has not been applied to hosted Supabase.
- tests/place-order.sql runs only in the local fixture. It validates stock and totals, snapshots prices and reserves stock once per attempt. Never install this fixture on hosted Supabase.
- tests/local.mjs supplies the local customer and admin API. tests/orders.mjs exercises the database rules.

```powershell
npm.cmd test
npm.cmd run build
git status --short
```

After a separate approval to migrate Hbee-dev, the optional local owner view can be enabled with VITE_ORDER_ADMIN=true in .env.local and npm.cmd run dev. This view would edit the configured database. Leave it unset for isolated tests. The production build keeps Stage 3 hidden.

## Before accepting real orders

Confirm delivery areas, fees, market and provider. Add a protected server checkout and payment verification before enabling real stock changes. Test verified and repeated payment notifications separately. This build cannot mark orders paid. The optional local email test below uses Resend’s test sender.

## Resend owner alerts on your PC

Normal stage3 runs stay offline. For real **test emails** use only the Resend account holder’s inbox until a domain is verified.

1. Open C:\Users\waree\.hbee\resend.env in VS Code. Keep this file outside the repository. Never add a VITE_ prefix or put the sending key into browser code.
2. Set HBEE_ORDER_EMAIL to the email you use to sign in to Resend. Set RESEND_API_KEY to a sending-only key from https://resend.com/api-keys. Save the file.
3. Run npm.cmd run email:check to validate the format locally. This does not authenticate with Resend.
4. Run npm.cmd run email:test to start a sample dashboard and send one linked test email. Leave it running and open View order details on this PC. Sign in with the local test account above. Restarting erases the order and sends another sample. This server blocks extra checkouts.
5. For automatic alerts instead, stop the sample server with Ctrl+C and run npm.cmd run stage3:email. Use http://127.0.0.1:5232/#shop and http://127.0.0.1:5232/#admin. Port 5186 remains offline. Use only sample products, names and addresses.
6. Complete a test checkout. Wait a few seconds, then use Refresh in Orders & delivery and open the order. Accepted means Resend accepted the request. Only the receiving inbox can confirm delivery. Check Resend logs for errors. No customer emails are sent.

Only the owner receives the reference, product names, quantities, delivery fee and total. Customer details stay in the dashboard. The email queue is part of the disposable database and resets on server shutdown. Keep the server running while awaiting retries. Retries use one key per order and stop after four attempts or before Resend’s 24-hour window expires. Cancelled orders are skipped if still queued.

The new migration 20261218000100_owner_alerts.sql follows 20261217000600_orders.sql. Neither has been applied remotely. A hosted release still needs persistent order creation, a scheduled server worker, verified sender domain, approved recipient and separate production testing. Do not deploy the disposable server.

The customer success template in server/customerConfirmation.mjs is offline. Connect it only to a future server-verified payment record, with a unique notification per paid order. The local owner link must be switched to the approved hosted admin origin before release.

## Customer tracking on this PC

With npm.cmd run dev:practice running, open http://127.0.0.1:5186/#admin. Use the disposable account above. Open the sample order and choose View customer tracking in a second tab. Start processing, then mark it shipped with a sample courier reference. Refresh status on the customer page or wait 30 seconds. The link gives anyone holding it access to that order summary for up to 90 days. Keep it private. Links from the previous temporary version expire when that old server stops. The separate email test commands still use disposable data.

Preview customer emails shows five sample messages. No emails leave this preview. The payment and refund scenarios illustrate future verified events. Connecting automatic customer emails still requires a trusted payment source, a durable sending queue and an approved sender.

The third local migration is 20261218000200_tracking.sql. It follows the owner alerts migration. All three remain local.

## Business overview and local inbox

Open Orders & delivery, then Overview. Total orders excludes test orders. Completed sales and best sellers use paid, delivered orders only. Sales revenue uses the delivery date on the device and the merchandise subtotal before delivery fees. Weeks start on Monday. Inventory includes non-archived drafts, excludes practice items and reports missing prices separately. The current database only permits test orders, so sales figures stay at zero. Paid examples run only in automated tests.

Local inbox lists one message per recorded shipping, delivery or cancellation event. Select a message to view it. The server renders it from the saved order and its private tracking link. These messages stay on this computer. Delivery to an inbox, payment confirmations and refunds still require separate setup and verification.

### Local business tools

Orders & delivery → Customers groups guest orders by trimmed, lowercase email. Contact details come from the latest order. Shared addresses can group different people. Follow-up flags persist on this PC and do not edit order history. Test customers stay separate. Returning means two or more paid, delivered orders.

Local inbox shows current low stock for published, non-practice products. Normal dev mode sends nothing. The isolated owner mail server requires an additional explicit --stock-email flag to send stock messages to the configured test owner. This also enables the existing order email worker when used with --owner-email. Use only fictional data in that session. An alert records the count when stock reaches one or two, clears outside that range or on unpublishing, and retries temporary failures up to four attempts. The mail server has its own temporary database. No hosted migration or real delivery has been performed.

### Local review fixes

Use npm run dev:practice and open /#admin. Open practice catalogue switches this tab to Test necklace and Test area with a separate bag. Use fictional details. If depleted, restock and publish Test necklace in Products. Keep Test area active in Delivery settings. Exit practice returns to the admin. The regular shop continues to hide fixtures.

Finder preferences & purity is optional. Only select verified tags. Existing pieces have no inferred attributes. Reopen the product after a conflicting save. A revision changes on every product update, including sales and cancellations. Before a later hosted release, apply 20261218000300_product_revision.sql followed by 20261218000400_finder_tags.sql after the existing migrations. The local database runs them automatically.

The slideshow editor ignores legacy sample tiles. Add a second approved photo to enable rotation. Reduced motion starts paused. The original cover can be restored from the editor.
