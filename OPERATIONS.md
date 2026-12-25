# Store operations

Use the [local demo](README.md#quick-start) for training. The business dashboard edits real records on production. Keep private email routing and account recovery details out of public business settings.

## Catalogue and branding

Use Business settings for the store identity, artwork and public contact details. Check the storefront signed out after changes. Use product and bulk editors for gold and silver. Silver has no gold karat field or assumed fineness. For finder recommendations, review stock, price and finder tags. The finder uses local rules and budgets in NGN. No AI provider is required.

## Customer pages

1. Sign in as Owner and open **Content Management**. Select About, Contact, FAQs, Jewellery care or Size guide. Review the starter copy before making it public.
2. Edit the title and introduction. Add up to twelve sections or questions. Use the arrows to change their order. Plain text preserves line breaks. HTML is displayed as text. Contact details follow Business settings automatically.
3. Use **Preview page**, then **Save draft** to keep changes private. Save before navigating away. **Publish** makes the current edits visible to customers after confirmation. A subsequent draft leaves the published version intact.
4. Check the footer and the individual page in a signed-out window. Published size and care guides also appear beside products. To remove a page, save pending edits and select **Unpublish**. This retains the draft. There is no version history. If another session saved first, copy unsaved text before reloading.

## Photo search

Use a centred JPEG, PNG or WebP image up to 12 MB. Choose a photo or use the camera where the device offers it. Search sorts available covers in the current selection by visual similarity. Text and category filters still apply. Clear the photo to return to normal ordering. Backgrounds, lighting and cropping affect results. This cannot verify identity, purity, material or value.

## Homepage merchandising and product removal

In Admin → Featured products, new arrivals & banners, choose and reorder up to
12 available pieces. New arrivals defaults to four pieces and skips duplicates.
Existing published items use their creation date when publication dates are unavailable.
New publications use the first publication time. Restocking does not reset it.

Add up to six banners, choose Shop all or a collection, enable each one and
save the homepage. Optional times use Africa/Lagos. The shop refreshes promotions
on focus and once a minute. Banners advertise offers without changing prices.

## Stage 6B — Trash, sales exports and printing

Products → Trash keeps photos, stock and the product code for 720 hours.
Restore returns an item to drafts. Review and publish it again as needed.
Items with order history can be archived indefinitely. Trashing a featured
piece removes it from the homepage selection.

Production cleanup requires CRON_SECRET (a random server secret) and
SUPABASE_SERVICE_ROLE_KEY for the same project as VITE_SUPABASE_URL, set only
in Vercel production server settings. Never give either secret a VITE_ prefix.
The Vercel cron in vercel.json runs daily at 00:15 UTC. Verify the production
job returns 200 in the logs. The recovery window ends at 30 days regardless
of cron delays. The next run removes expired rows and processes up to 500
queued photos. Failed storage requests remain queued for retry. Without the
job or its credentials, expired products and photos remain stored.
The practice server cleans its isolated database on startup and hourly.

Orders & delivery → Overview exports CSV reports using inclusive local dates.
Completed sales are paid, delivered orders. Test orders have a separate report.
Open an order to print or save as PDF using the browser print dialog.
Test orders produce pro forma invoices and unpaid acknowledgements only.

The regular Add product and Edit product forms accept multiple photos at once,
up to 20 total per piece. Make cover selects the storefront image. Remove stages
a photo for removal. Save or publish to apply the gallery changes.

## Stage 6C — Discount codes, customer follow-ups and low stock

- Admin → Discount codes creates or edits one percentage offer per code.
  Choose a minimum merchandise value in NGN, an optional inclusive final day
  in Nigeria and enabled or paused status. Customers enter one code before
  order review. The hosted unpaid checkout verifies the discount on the server
  against current product prices. Retrying a saved order keeps its original
  discount. The separate reservation practice simulator still uses full prices.
- Orders & delivery → Customers groups orders by email, separates test records
  and allows approved administrators to mark or clear shared follow-ups.
- Business settings → Low-stock email defaults to Off. The production cron
  /api/low-stock is scheduled for 07:00 UTC (08:00 WAT). It uses the existing
  server-only cron and Supabase credentials, RESEND_API_KEY and HBEE_ORDER_EMAIL.
  The public contact address never receives alerts through this setting.
  While testing, keep the recipient at the Resend test inbox. After enabling,
  verify the first summary in that inbox. The digest handles up to 100 pending
  pieces per day, retries temporary errors, and suppresses repeats until a piece
  leaves and re-enters the low-stock range. Unpublished items are excluded.

## Staff access

See [Staff & Permissions](STAFF.md) for local test logins, role boundaries and the production setup procedure.
