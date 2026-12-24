# Stage 7A checks and recovery

## Before releasing checkout changes

Run `npm test`, `npm run test:recovery` and `npm run build`. After approval, apply
`supabase/migrations/20261226000100_checkout_limits.sql` once before releasing the app.
The existing endpoint already handles the database limit response. The migration
requires the existing checkout schema and runs in one transaction.

Each email and each phone number can place five new hosted orders per rolling
ten minutes, even across networks. The two limits are independent. A buyer can
retry the original unchanged request with its attempt ID without creating a
second order. The existing network and store limits still apply. No new
customer data is retained. Shared contact details may cause a temporary block.
Review the volume of HTTP 429 responses after release without logging request
bodies. If legitimate orders are blocked, review the threshold with the Owner.
To roll back only this limit after approval, drop the checkout_contact_limit
trigger on public.orders. The existing network and store limits remain.

These checks reduce spam. They cannot confirm identity or payment. Keep unpaid
orders on hold. Contact the customer to confirm unusual quantities or repeated
orders before committing stock. Never ship on the strength of a screenshot.

## Staff device check

Use the Developer account only. Keep the original authenticator and signed-in
browser A available throughout. Add a backup authenticator in Account Security
using a separate trusted device. Never share the QR code or record a code in Git.
Sign in through a separate browser B with the backup factor. Confirm diagnostics
work there. Refresh sessions in A and choose **Sign out other sessions**.
Refresh B and request diagnostics again. Access should end and A should still
work. Record the browser names, date and pass or fail only. If B can still read
protected data, stop rollout and report it. Local tests simulate session removal
and verified factors. They cannot exercise a phone or Supabase Auth sign-out.

## Backup plan

Proposed targets for Owner approval are at most 24 hours of lost changes and
restoration within four hours. These are goals, not measured guarantees.
The Owner authorizes access and cutover. The Developer runs drills with
synthetic data. Routine Developer access does not include production exports.

1. Confirm the actual project plan, backup history and restore options in
   [Supabase backups](https://supabase.com/docs/guides/platform/backups).
   Check that the latest usable restore point meets the target. If needed,
   arrange scheduled encrypted exports with an authorized operator using the
   [Supabase restore guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).
   Inventory roles, schema, data, private schemas, Auth, custom policies,
   functions, triggers and extensions. Verify coverage before relying on any dump.
2. Back up actual files separately every night and before releases. Database
   backups contain Storage metadata only. Include product-photos, hero-photos
   and branding. Record object paths, sizes and checksums with the database
   timestamp. Keep object versions so a deletion cannot erase the last copy.
3. Record migration versions, release SHA, redirect URLs, scheduled jobs and
   environment variable names. Store secrets in a separate restricted vault.
   Keep backups encrypted outside the project, repository and public buckets.
   Restrict access to approved operators with MFA. Propose seven daily and
   four weekly copies with automatic expiry subject to the Owner's retention policy.
4. Check completion, size, age and integrity daily. Alert the Owner on missing,
   empty or failed copies. Keep the previous good copy until recovery is verified.
   Repeat a restore drill quarterly and before major schema changes.

## Incident procedure

1. Tell the Owner, record UTC incident time and pause writes, email, fulfilment
   and cleanup. Preserve a separate current snapshot and record the last known
   good release. Prefer restoring individual products from Trash when possible.
2. Select matching database and object versions from before the incident.
   Restore into an isolated target with outbound messages and jobs disabled.
   Check the destination project identifier twice. Do not point previews at live data.
3. Compare table counts, order totals, stock, latest order timestamps, photo
   checksums and missing paths. Check Owner access, revoked accounts, role
   restrictions, private tracking and anonymous denial. Reapply revocations
   and deletions made after the snapshot. Invalidate stale sessions and rotate
   affected secrets if compromise is suspected.
4. Reconcile intervening orders and stock with the Owner. Prevent duplicate
   fulfilment or notification retries. Obtain explicit cutover approval. Keep
   the previous target read-only as a fallback. If checks fail, stay paused,
   preserve both copies and investigate before switching traffic.
5. Resume traffic, then jobs individually. Check sign-in, catalogue, tracking,
   errors and the next backup. Record actual downtime, missing changes,
   verification results and follow-up tasks without personal data.

## Local rehearsal

`npm run test:recovery` uses an in-memory PostgreSQL fixture, snapshots it,
changes stock and restores the snapshot into a new instance. It checks the
previous stock, Owner access, order privacy and tracking. No files or hosted
credentials are required. Real Storage files, hosted Auth and provider recovery
times need a separate approved rehearsal. This plan does not enable any jobs.
