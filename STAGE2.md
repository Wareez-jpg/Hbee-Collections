# Product admin on hbee-dev

> Historical setup notes. Hbee-dev now contains live records. Do not run the original bootstrap or connected tests there. Use the [current setup](README.md) and [migration procedure](DEVELOPER_HANDOVER.md#sql-change-procedure).

This branch is for product testing only. Keep the demo deployment on its current revision. Do not connect production environment variables. Keep test inventory private. Existing checkout remains separate and cannot process these products.

## Try the phone editor without a Supabase account

From the project directory in PowerShell with Node 24, run:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run test:admin
```

Open http://127.0.0.1:5202/#admin and use owner@example.test with the **local simulation only** password `disposable-test`. Never reuse this password on Supabase. The test server uses embedded PostgreSQL with simulated Auth and Storage endpoints on loopback port 5203. Stopping it discards its data. No local secrets are required. The policy test runs the two actual SQL migrations against the test roles, including an authenticated user without approval.

The local preview resets on restart. It runs all five migrations in memory. The moon or sun switch saves your preference in this browser. In Products, choose Save and archive to hide a piece without losing its photo. Select Archived to restore a draft or confirm permanent deletion. Saving zero stock on a published piece hides it. Restock and publish to bring it back.

## Apply once to an empty hbee-dev project

1. Open [Supabase Dashboard](https://supabase.com/dashboard) and verify the project name and reference. Use **hbee-dev** only.
2. In SQL Editor, create a new query. Paste and run the entire [product migration](supabase/migrations/20261217000100_product_admin.sql). In a second query, run the [photo migration](supabase/migrations/20261217000200_product_photos.sql). These are single-use migrations. The SQL Editor method does not register CLI migration history. Do not also push these migrations with the CLI.
3. Check that the products table has two unpublished test rows and Storage shows a private product-photos bucket. The Data API must be enabled for the public schema.
4. Under Authentication → Users → Add user → Create new user, create a dedicated test account using a test address you control and a unique password stored in your password manager. Auto-confirm the user for this development test. No signup page or email service is required. Copy the new user UUID.
5. In SQL Editor, replace the placeholder below with that user's UUID, verify it against Authentication → Users, then run:

```sql
insert into public.product_admins (user_id)
values ('REPLACE_WITH_TEST_USER_UUID'::uuid);
```

Only the project owner should manage this table. A normal login cannot add itself. Revoke membership by deleting the corresponding row in the dashboard. The database rechecks membership for subsequent requests.

The local inventory preview also uses `supabase/migrations/20261217000300_inventory.sql` after the two original migrations. It is pending for hosted installations. Before adding order history, protect purchased items with a restrictive foreign key from order items to products.

## Connect the branch

From this branch's root, create .env.local if absent:

```powershell
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
notepad.exe .env.local
```

Use the project URL and **publishable** key from the hbee-dev Connect dialog or Settings → API Keys. Save locally:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_LOCALLY
VITE_STORE_CURRENCY=NGN
```

Every VITE_ value is public in the browser. Never use a secret key, service-role key, database password, admin password or access token there. No server key is needed. The store defaults to Nigerian naira (NGN). Enter amounts in naira without commas or the ₦ symbol. A blank price displays “Price on request”. Prices are in major units. Changing the setting does not convert prices.

Run `npm.cmd run dev:supabase` and open http://127.0.0.1:5186/#admin. Stop an older local preview using that port first. Restart after environment changes. Without Supabase the slideshow uses the bundled photos and the catalogue is empty. In connected mode the shop queries published products only.

## Verify hbee-dev

1. In an isolated development project with all migrations applied, add a product called QA Pendant with stock 2 and a test photo. Keep it off public deployments. The original practice records are hidden. Create another item as a draft. JPEG, PNG and WebP uploads are re-encoded as JPEG.
2. View the shop, refresh, then sign out at /#admin. Open /#shop in a private window. Confirm the pendant photo is visible, the draft is absent and /#admin requires sign-in.
3. In another PowerShell window in the project, run `node --env-file=.env.local tests/check-dev.mjs`. This checks the photo from two fresh visitor clients and attempts a same-value edit on QA Pendant without logging in. A successful write fails the test.
4. Save as draft to hide a product, including when stock reaches zero. Reload the visitor page and verify it disappears.

See [Supabase API keys](https://supabase.com/docs/guides/api/api-keys), [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) and [Storage access](https://supabase.com/docs/guides/storage/security/access-control).

## Collections and homepage

The local preview loads 20261217000400_collections.sql after the inventory migration. Existing pieces are unassigned. Choose a confirmed collection and category in Products. The menu and editor share collections.js. Update the database constraint with a new migration if you change those options.

Open the homepage at http://127.0.0.1:5202/ for the slideshow. In Products, open Homepage slideshow to add, replace or move photos. Save slideshow updates the order in one operation. Reset discards unsaved changes. Keep at least one photo and use at most ten. Choose images with the subject near the centre for mobile cropping. Use only approved photos before launch. The local simulation loses all changes when its server stops.

For a project that already has the two original migrations, the pending migrations in order are 20261217000300_inventory.sql, 20261217000400_collections.sql and 20261217000500_homepage.sql. Review the catalogue before applying the last migration. It unpublishes and preserves practice records with a Demo prefix or original practice descriptions. Check any renamed practice items manually. Without the last migration, this version does not display the catalogue or support slideshow editing.

The homepage row stores the ordered filenames. The private hero-photos bucket accepts new JPEG files from approved admins. Visitors can read images listed on the homepage. Replacing an uploaded photo removes its previous storage object after saving. The original bundled images remain in public/. The initial list is in slideshow.js and the homepage migration. Hero.jsx sets the timing.
