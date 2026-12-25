# Changelog

Milestones are ordered by Git history. Commit references identify earlier releases. See [handover](DEVELOPER_HANDOVER.md) for deployment state and outstanding work.

## Unreleased

## Stage 7B · Customer pages and visual search

- Applied `20261227000100_content_pages.sql` to Hbee-dev. The public reader returned zero pages before release. Owner review and publication remain separate.

- Added Owner-only content management for five pages, with private drafts, previews, optimistic updates and independent publication. Requires the content pages migration.
- Added browser-only photo matching on cover images, clearer product filters, homepage shortcuts and links to published customer guides.

## Developer handover · 745e19f

- Added a disposable demo command and a smoke test for three roles, catalogue access and order visibility. Blocked outbound owner mail in ephemeral mode.
- Corrected the development guide to distinguish live diagnostics from isolated testing. Documented server settings, ownership transfer, recovery, change standards and future plans. Retained existing connected commands.
- No hosted migration, visual redesign, payment activation or ownership change is required for these updates.

## Checkout and recovery · 704ff42

- Added shared contact validation and checkout limits across networks for repeated phone numbers or emails. Kept unchanged retries safe.
- Expanded session revocation tests and added a synthetic backup restoration drill and recovery plan.

## Session security · b80211f

- Added optional authenticator verification, session review and sign-out controls. Database checks restrict stale sessions and require higher assurance for enrolled users.

## Staff access and invitations · 79676d6 through 1447c6e

- Added Owner-controlled staff access, Developer diagnostics, configurable roles, name editing, audit records, restoration and guarded revoked-login deletion.
- Fixed invitation callbacks at the site root and added fresh setup links. Added queued access notices and restricted test delivery.
- Restricted connected previews to the designated branch and project.

## Business tools · 864e1ea through 7018ae4

- Added editable business settings, silver collections, merchandising, galleries, Trash recovery, reports and printable documents.
- Added discounts, follow-ups, low-stock digests and editable branding.

## Unpaid checkout and tracking · 2a57f96 through 5f6798a

- Added hosted unpaid orders, owner alerts, test receipts, private tracking and simulated fulfilment. Kept live payments disabled.
