# Stage 3

On Vercel, unpaid preview orders are saved to Hbee-dev and alert the owner via Resend. See [hosted and local setup](STAGE3.md). No payments or shipping.

## Local development

See [Stage 7A checks and recovery](RECOVERY.md) for checkout limits, session tests and the backup plan.

Run `npm run dev` for the [shop](http://127.0.0.1:5195/) and [admin](http://127.0.0.1:5195/#admin). On this branch the default uses disposable local test accounts and resets on restart. See STAFF.md for credentials. The legacy npm run dev:hbee-dev command still reads .env.local and can reach the shared catalogue.

For isolated order testing, see [Stage 3](STAGE3.md).

# Stage 2 development

See [Product admin setup and tests](STAGE2.md) for the hbee-dev migrations, test account and local commands. The guide below covers the original preview when Supabase is disconnected.

# Hbee Collections local preview

Use Node 24. Run `npm ci` on a new computer, then `npm run dev:supabase` in this folder. Open http://127.0.0.1:5186/ or http://127.0.0.1:5186/phone.html for a 390 × 844 frame. Stop with Ctrl+C. The frame tests width only. Check Safari and the Instagram browser on a real phone before launch.

## Editing the preview

- In **catalogue.js**, copy a product entry and give it a unique short id without spaces. The first item in each category supplies its home tile. Changing a category also updates navigation. Restart the server after catalogue edits so both checkout and the browser see the same list.
- Put approved individual photos in **public/**. Replace the tile field with an image field as below. The four demo photos share samples.png. Replace hero.png with a wide photo with space for lettering on the left, or change the two hero rules in style.css. Keep original photos and private records outside this folder.
- In **style.css**, the first rule controls colours and headline type. The phone layout comes first. Larger screen rules begin at 700 and 900 pixels.
- **main.jsx** contains the screens. Brand uses the scalable crest in public/hbee-wordmark.svg with the caption from shopSettings.js. The square PNG is the home screen image and hbee-icon.svg is the small tab icon. The hero section contains the headline. The footer holds support links. Contact details are set in shopSettings.js.
- **server.js** checks the product IDs and quantities, counts units and issues test references. It stores retries in memory until restart. The bag, favourites and most recent test receipt stay in this browser. No customer details are needed.

Example catalogue entry for an unpriced real piece

```js
{
  id: 'owner-code',
  category: 'Rings',
  name: 'Replace with approved name',
  image: '/approved-photo.jpg',
  description: 'Replace with approved description',
  demo: false
}
```

Keep demo false for every real item. In this preview those pieces display “Price on request” and cannot enter checkout. No price, weight, purity, size, stock or delivery terms are inferred from posts.

## Design reference

The public @hbeecollections grid showed portrait close-ups on hands, necks and cream display stands. Short serif labels sit on white strips. The preview uses similar labels on category images and close crops. The greeting “Queens” appeared on a post. The full caption was behind sign-in. Highlight titles separate rings, pendants and bracelets into more specific groups. This small demo keeps broad categories until the range is confirmed. The supplied logo has been redrawn for the web. Its contact details are separate clickable links. The header and footer use the crest colours. Edit the palette and fonts at the top of style.css. All preview photography is generated.

## Verification and next stage

Run `npm run build` to check the React bundle. Use `npm run dev:practice` for fictional checkouts. With the server running, `node check.mjs` checks demo requests against the original sample catalogue. Update the hoops ID in that file when changing the demo.

Stage 2 needs owner sign-in, a private database, photo management, prices, variants, inventory, sold-out visibility, order history and independent payment and fulfilment states. Confirm selling country, currency, delivery areas and fees before choosing a hosted provider. Agree the provider before connecting its sandbox. Recalculate totals and validate stock on the server. Verify signed payment events and match order, currency and amount. Save the event ID and perform the paid transition and stock deduction once in a single database transaction. Test duplicate events, concurrent buyers and failed payments. Keep credentials outside source control and customer data outside the project. Public deployment and live payments require explicit approval.

## Find your jewellery

Edit quickOptions in shopSettings.js to change the button labels. Keep the intent values for their matching rules. The approved phone field supplies both WhatsApp and telephone links in the assistant and footer. Edit the Instagram profile here too. The store defaults to NGN.

In catalogue.js, add approved styles (simple, bold, elegant), for (gift, everyday, occasion) and a short reason to each piece. Use a numeric price in major currency units and a positive integer stock for real recommendations. The preview lets customers explore labelled demos without inventory. Unknown prices never pass a budget. Setting a price does not enable live checkout.

finder.js handles matching and budget comparisons locally. It recognises common phrases and a single numeric maximum. Unsupported details should go to Hbee. Finder.jsx handles the dialog and editable draft, finder.css controls its appearance and main.jsx supplies the shared cards. Run node finder.test.js for checks using temporary test values. No AI key or chat database is needed.

## Stage 6A — Business settings and silver

Use the approved admin dashboard → Business settings (#admin/settings). The public
shop reads the name, tagline, about text, telephone, WhatsApp, Instagram, public
email, opening hours and location. Keep private details out of this form. The
dashboard threshold controls low-stock displays only. The practice email worker
keeps its separate test threshold. Order email routing and payments are unchanged.

For isolated testing run node tests/local.mjs --orders --sample --ephemeral.
Use the practice credentials in STAGE3.md. Changes in this mode last until exit.

For hosted rollout, apply supabase/migrations/20261220000100_business_settings.sql
once after the existing migrations, before deploying the updated app. It seeds
the existing contact details and a gold and silver tagline, and extends the
product category constraint without reassigning any products. Until then the
storefront uses defaults and the settings editor cannot save. Verify the admin
save and signed-out contact links on a preview. Check #shop/silver and the
product and bulk editors. Silver has no gold karat field or assumed fineness.

## Homepage merchandising and product removal

Apply supabase/migrations/20261220000200_home_displays.sql after Stage 6A before deploying.
In Admin → Featured products, new arrivals & banners, choose and reorder up to
12 available pieces. New arrivals defaults to four pieces and skips duplicates.
Existing published items use their creation date when publication dates are unavailable.
New publications use the first publication time. Restocking does not reset it.

Add up to six banners, choose Shop all or a collection, enable each one and
save the homepage. Optional times use Africa/Lagos. The shop refreshes promotions
on focus and once a minute. Banners advertise offers without changing prices.

## Stage 6B — Trash, sales exports and printing

Apply supabase/migrations/20261220000300_trash.sql before releasing this version.
This retires the old permanent delete function. Reload older admin tabs.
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

Apply supabase/migrations/20261221000100_stage6c.sql after the Trash migration
before deploying. No discount is created by the migration. Payments stay off.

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
