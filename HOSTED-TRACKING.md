# Test order tracking in Hbee-dev

> Historical rollout. Hbee-dev is the live database. Do not use this guide as an onboarding test. Follow the [disposable demo](README.md#quick-start) instead. Hosted changes require separate approval.

Keep the site on unpaid checkout. No payment, stock deduction, courier booking or actual dispatch occurs. The code is local until you publish it.

## 1. Check the database before making changes

Open Hbee-dev in Supabase, then SQL Editor. In a blank editor paste this read-only query and click Run.

~~~sql
select
  to_regprocedure('public.preview_checkout(jsonb)') is not null as checkout_ready,
  to_regclass('hbee_private.tracking_links') is not null as links_ready,
  to_regprocedure('public.track_order(text)') is not null as tracking_ready,
  to_regprocedure('public.preview_fulfil(jsonb)') is not null as updates_ready;
~~~

- If checkout_ready is false, stop. This assumes the hosted preview checkout is already installed.
- If links_ready and tracking_ready are both false, open [the tracking migration](supabase/migrations/20261218000200_tracking.sql) in VS Code. Copy the whole file into a blank SQL editor in Hbee-dev and run it once. This creates private links for new orders and existing orders less than 90 days old. It does not resend past emails.
- If links_ready and tracking_ready are both true, skip that file. If only one is true, stop and check for a partial installation.
- If updates_ready is false, run [the hosted tracking migration](supabase/migrations/20261219000200_hosted_tracking.sql) next in a separate blank editor. If true, skip it.
- A success message with no rows is expected for each migration. If an error appears, stop and keep the error text. Re-run the read-only check. All four values should be true.

## 2. Publish the code yourself when ready

The earlier local commit contains the finder and email fixes only. Include the uncommitted tracking changes, especially api/fulfil.js, in your next commit. Deploy a preview first. Keep the current server-only checkout secret, Resend key and order email settings. No extra keys are needed. Leave HBEE_RECEIPT_FROM unset for inbox-only testing. Never put secrets in browser variables.

The email buttons point to https://hbee-collections.vercel.app/ so check them after updating that domain too. Vite alone does not run the hosted checkout or fulfilment endpoints. The isolated local tests use npm.cmd test and npm.cmd run build.

## 3. Check the complete journey

1. Use the exact configured Resend inbox as the buyer email with fictional contact and address details. Place one unpaid order.
2. Open Track my order on the receipt screen and in the customer email. Both should show the same reference. Anyone with the private link can view that order summary until expiry. Keep it out of public screenshots.
3. In /#admin/orders open the same order. Simulate Processing, then Shipped with a fictional courier and code, then Delivered. Test cancellation on a separate Received or Processing order.
4. The tracking page checks every 30 seconds while visible. Confirm the courier and code appear after shipping. No customer address, email or phone should appear.
5. Shipping, delivery and cancellation test emails are attempted automatically only when the order email matches the configured test inbox. Processing updates the page only. Accepted means the provider accepted the message. Check your inbox for delivery. Failed sends can be retried from the latest status for up to 23 hours. For an interrupted send, refresh after a minute. Expired links and other recipients are skipped.
6. Check stock and revenue remain unchanged. Do not dispatch a test order. Real customer shipping emails and paid confirmations still require a verified sender and verified payments.
