# Developer handover

Start with the [README](README.md) and run the disposable demo. The last deployed baseline at this handover is `704ff42`. Check the production alias and Git history for later releases. The maintainer currently administers GitHub, Vercel, Supabase and Resend. The business Owner controls the shop through the application. Those are separate responsibilities. No live payment integration is authorized.

## Architecture and entry points

The repository is one React single-page application built by Vite. Root-level components are intentional. Keep page-specific logic close to its page and extract shared rules into named modules. Hash routes survive a refresh without server rewrites. Staff invitation callbacks also use the root query and fragment.

| Area | Start reading here | Responsibility |
| --- | --- | --- |
| Storefront | `main.jsx`, `storefront.js`, `business.js`, `shopSettings.js` | Navigation, public shop state, settings and fallbacks. Use the dashboard for live content. |
| Discovery | `Finder.jsx`, `finder.js`, `collections.js`, `homeSections.js` | Rule-based matching, collections and homepage selection |
| Photo search | `PhotoSearch.jsx`, `visualMatch.js` | Browser decoding and comparison against loaded catalogue covers. No query photo is uploaded or persisted. |
| Customer pages | `ContentManager.jsx`, `StorePages.jsx` | Owner editor, shared preview, published pages and business contact links |
| Data boundary | `productStore.js`, `staffEnvironment.js`, `practice.js` | Supabase client, environment checks, preview request restrictions and local practice |
| Catalogue | `ProductAdmin.jsx`, `gallery.js`, `BulkAdd.jsx`, `photoReader.js` | Editor, photo galleries, batch import and OCR. Vite serves matching OCR assets under /ocr. Review detected text before saving. |
| Store management | `BusinessSettings.jsx`, `HomeDisplay.jsx`, `SlideshowAdmin.jsx`, `Discounts.jsx` | Public identity, merchandising and offers |
| Orders | `Orders.jsx`, `checkoutContact.js`, `Tracking.jsx`, `Customers.jsx`, `reports.js`, `Reports.jsx` | Checkout, tracking, customer follow-ups, exports and printing |
| Staff | `Staff.jsx`, `invite.js`, `AccountSecurity.jsx`, `Maintenance.jsx`, `diagnostics.js` | Team management, setup, MFA, sessions and diagnostics |
| Backend | `api/`, `server/`, `supabase/migrations/` | Vercel handlers, mail helpers, PostgreSQL functions, RLS and Storage policies |
| Local testing | `tests/local.mjs`, `tests/localDatabase.mjs`, `tests/seedLocal.mjs` | Loopback HTTP adapter, simulated platform tables, migrations and synthetic records |

Read [Operations](OPERATIONS.md) for business workflows. The site uses mobile-first CSS. Preserve the existing visual language, keyboard access and touch targets. Do not move business permissions into UI components.

## Environment boundaries

- **Disposable development** uses `npm run dev:demo`. The adapter disables Vite env-file loading, supplies a loopback URL and simulates a subset of Auth, PostgREST and Storage. Invite links appear locally. Keep them private. Local photos are database bytes. This cannot prove real MFA, SMTP, Storage, scheduled job or Vercel behavior.
- **Automated tests** use synthetic PostgreSQL fixtures and mocked providers. Run the README checks. The legacy `tests/check-dev.mjs` is a connected utility, outside the offline suite.
- **Connected development and preview** can use real Hbee-dev records. Diagnostics mode filters requests but sign-in, verification and sign-out interact with real Auth. The permitted Vercel preview branch is `staff-permissions`. Keep deployment protection on, verify the commit before sign-in and use only the public project URL and publishable key. Do not add mail, service or cron secrets. The preview is unsuitable for destructive tests.
- **Production** is [the public shop](https://hbee-collections.vercel.app/) and its [admin entry](https://hbee-collections.vercel.app/#admin). The Supabase project named Hbee-dev is live. Hosted unpaid orders, invitations and cron jobs have lasting effects. The earlier separate hosted test project was retired.

Use [.env.example](.env.example) for scope and names. Vite public values are compiled into browser assets. Changes require a rebuild. Server secrets belong in Production settings only. Keep personal data, screenshots with access links, local SQL with identities, backups and logs out of Git. Review staged files explicitly. An exposed credential requires rotation and incident review even if later removed from Git.

## Database and migrations

The SQL files are the schema history. Inspect the newest definition of each function and policy, including renamed wrappers. The client uses the publishable key with an anonymous or signed-in session. RLS and narrowly granted RPCs decide access. Private schemas hold internal state.

| Objects | Relationship or rule |
| --- | --- |
| `auth.users`, `auth.sessions`, `auth.mfa_factors` | Supabase-managed identity, session and verified factors |
| `product_admins`, `hbee_private.staff_roles`, `staff_events`, `staff_notices` (last two also private) | User membership, role capabilities, audit history and queued notices |
| `products`, `homepage`, `home_displays`, `business_settings`, `expired_photos` | Catalogue with revision checks, merchandising, public brand and cleanup queue |
| Storage buckets `product-photos`, `hero-photos`, `branding` | Separate files governed by Storage policies. A database backup alone cannot recover their contents. |
| `orders`, `order_items`, `order_events`, `delivery_areas` | Order header, price and quantity snapshots, status history and delivery configuration |
| `hbee_private.tracking_links`, `hbee_checkout.settings` | Restricted tracking information and the server capability digest |
| `discount_codes`, `customer_followups`, `owner_alerts`, `stock_notices` | Offers, shared follow-ups, notification state and stock reminders |

### SQL change procedure

1. For local work, run the demo or tests. The fixture applies SQL in filename order and supplies platform substitutes and fictional identities. Never run fixture setup on a hosted database.
2. For hosted work, verify the organization, project ID, backup and applied history first. Manual SQL Editor changes may lack CLI migration history. Compare actual objects, function definitions and grants with the release record. Stop on unexplained drift. Never replay the directory or reset a hosted project.
3. Add a new timestamped SQL file for each schema change. Include transaction boundaries where supported, qualify objects, review grants and RLS, restrict privileged functions and test upgrades with existing rows. Document required inputs and a recovery strategy. Prefer additive changes that support the previous application while rolling out.
4. The original staff migration is exceptional. It needs a confirmed Owner already in product_admins. The one-time `server/prepareStaff.mjs` helper expects exactly two approved existing memberships and writes private `.env.staff.sql`. See [Staff](STAFF.md). Never rerun this bootstrap on the current project or promote every admin. A new separate hosted environment requires its own approved identities, Auth, Storage, checkout digest and redirect configuration.
5. After explicit approval, apply only reviewed pending files in order. Record filename, target, operator, time, result and related commit in the release record. Verify policies with allowed and denied operations in isolation. Do not paste real secrets into tracked SQL, issue comments or shared query history.

Recent sequence after catalogue and order setup is business settings → displays → Trash → Stage 6C → branding → staff → custom roles → revoked staff → session security → checkout limits. The last file at this baseline is `20261226000100_checkout_limits.sql`, already reported applied. The handover changes require no SQL.

### Stage 7B customer pages

`20261227000100_content_pages.sql` follows checkout limits and has been applied to Hbee-dev. Do not rerun it there. The migration creates five unpublished drafts. RLS allows only an active Owner to read the table and grants no direct browser writes. The `edit_content` RPC checks Owner access, structure, limits and revision. A stale save returns 40001. The `store_pages` RPC returns only published documents, even for signed-in callers. Routes are `#admin/content` and `#info/<slug>` for about, contact, faq, care and size. No new server secret is required.

Run `npm test` and `npm run test:demo`. Verify signed-out links, mobile editing, access denial and draft isolation. If necessary unpublish pages first, then roll back to the preceding app while retaining the table and drafts. Never discard Owner content to roll back a UI change.

Photo search uses a temporary object URL and centre-cropped 48 × 48 pixel samples. The browser scores colour distribution, edge location and direction in batches. Unavailable covers sort last. Keep matching limited to the existing storefront selection. Do not log reference images or add upload providers without review. Test ranking with `node tests/visualMatch.mjs`. Test real camera formats and diverse covers on phones before rollout.

## Identity and permissions

Sign in through `#admin`. Supabase Auth establishes identity. The dashboard calls `my_staff_access` for current status. The database checks signed session ID, expiry and MFA assurance against live Auth rows. A verified factor requires AAL2. A role label in user metadata grants nothing. Preserve `my_staff_role`, `staff_can`, membership status, RLS and Storage policy checks together.

| Account | Authorized work |
| --- | --- |
| Owner | Business identity, catalogue, orders, reports, discounts, homepage and staff administration |
| Sales Manager | Products, stock, photos, Trash, customer and order details, printing and fulfilment |
| Developer | Technical diagnostics and own account controls. No general customer, sales or staff administration access. |
| Custom | Owner-selected subset of products, orders, discounts and diagnostics. A shared role edit affects every assigned member. |

Only the Owner manages staff. Assignment cannot grant ownership. Prevent self-promotion and last-Owner removal. No role may fabricate a paid state. Recheck permissions on subsequent requests, including stale tokens. Previously viewed data cannot be recalled. Test direct requests alongside navigation.

For onboarding, the Owner opens Staff & Permissions, chooses a role and invites an email. The recipient follows a fresh private setup link and sets their own password. Activation is scoped to the authenticated invitee. Restore revoked membership through the separate revoked section. Permanent login deletion is guarded and requires explicit intent. Keep the audit history. See [Staff](STAFF.md) for exceptions and [Recovery](RECOVERY.md) for two-browser verification.

## API and order lifecycle

| Vercel endpoint | Caller and behavior |
| --- | --- |
| GET /api/checkout | Readiness probe using an invalid empty bag. Checks configuration and RPC validation without placing an order. |
| POST /api/checkout | Same-origin JSON guest checkout. Validates contact and lines, sends a server-derived source tag and secret to `preview_checkout`, then handles email claims. |
| POST /api/fulfil | Same-origin signed request with bearer token. `preview_fulfil` enforces access and state transitions. Simulated updates are restricted to the test inbox. |
| POST /api/staff | Verifies origin and bearer identity. Owner management goes through `staff_command`. Invite activation and authorized health checks are separate restricted actions. |
| GET /api/empty-trash | Production cron with bearer CRON_SECRET, daily 00:15 UTC. Expires Trash and retries file removal. |
| GET /api/low-stock | Production cron with bearer CRON_SECRET, daily 07:00 UTC. Sends the opt-in digest to the configured owner inbox. |

Cron URLs perform work. Never open them as health probes. Review schedules in `vercel.json`. Browser reads and other writes also use Supabase directly, so API validation alone cannot secure the shop.

Prices are in naira. The hosted path rechecks product availability, quantity, price and discount in PostgreSQL. Preserve the attempt UUID for uncertain retries. A changed payload cannot reuse a saved attempt. Contact, source and store limits reduce repeated submissions. HTTP 429 means wait. HTTP 409 means review the bag or stale state. HTTP 503 may mean configuration or upstream failure. Check for a saved order before resubmitting with a new ID.

Hosted orders are unpaid and marked preview_only. They do not reserve inventory. Local simulated order behavior differs. Tracking uses a private link and limited RPC response. Treat tracking tokens like credentials. Keep payment and fulfilment separate. See [Recovery](RECOVERY.md) for abuse controls and rollback.

## Email delivery

Supabase Auth delivers invitations and password setup. Configure Site URL and the exact allowed callback `https://hbee-collections.vercel.app/?staff=invite`. Custom SMTP and an approved sender are pending for unrestricted external delivery and the branded [invite template](supabase/templates/invite.html). Do not assume the template is active because the HTML exists. Old links may already be consumed. Request a fresh setup link after correcting configuration.

Resend handles application mail separately. Review `server/notifyOrder.mjs`, `ownerEmail.mjs`, `unpaidReceipt.mjs`, `staffNotices.mjs` and the fulfilment handler. Owner routing uses HBEE_ORDER_EMAIL independently of public business settings. Without verified senders, receipts and staff notices are limited to the matching test inbox. Staff notices fall back to the receipt sender when configured. Review both before changing either. Access revocation must remain effective even when delivery fails. Check queue and provider status before retries. Provider acceptance does not establish inbox delivery.

Local mail commands explicitly read RESEND_API_KEY and HBEE_ORDER_EMAIL from `~/.hbee/resend.env`. Do not run sender tests as part of onboarding. Keep SMTP credentials in Supabase settings.

## Release and rollback

1. Inspect `git status -sb`, fetch remote refs and compare `origin/staff-permissions` and `origin/stage2/product-admin`. Work on a reviewed local branch. Preserve unrelated work. Run all four README checks and review the diff, migration dependencies, secrets and release notes.
2. Get explicit approval for hosted SQL, pushes and deployment. Confirm the last working release and restore point. Apply compatible pending migrations per the procedure above. If no compatible rollout exists, plan a maintenance window first.
3. Publish reviewed work to `staff-permissions` for protected diagnostics preview. Confirm the expected Git SHA in Vercel. The preview guard intentionally restricts other branches. Never weaken it to get a green build.
4. After production approval, fast-forward `stage2/product-admin` to the tested commit through the approved GitHub workflow. If histories diverge, reconcile and retest. Never force-push. Vercel builds production from that branch. Verify the project, SHA, Ready status and public alias. Check the storefront, GET /api/checkout and approved account checks without real orders or emails.
5. On failure, pause further changes. With approval, restore the previous compatible production deployment and reconcile Git with a reviewed revert. Vercel rollback does not reverse SQL, Storage, Auth or sent mail. Use a forward repair or [recovery procedure](RECOVERY.md) as appropriate.

## Troubleshooting

| Symptom | First checks |
| --- | --- |
| Demo cannot start | Use Node 24, npm ci and free both ports. Run test:demo with the manual demo stopped. Use 127.0.0.1 consistently. |
| Demo login fails | Check the mode, terminal URL and account table. Use a fresh browser profile after restarting. Demo identities exist only in the local adapter. |
| Access denied | Start at #admin. Check route, membership, active session and MFA. The Developer cannot open #admin/staff. Do not bypass RLS. |
| Blank connected catalogue | Check public URL/key pair, Vite mode, published stock, policy grants and Storage paths. Rebuild after public variable changes. |
| Invite redirects to localhost or shop | Check the exact Auth callback, site origin and deployed invite handler. Send a fresh link only with authorization. |
| Checkout readiness fails | Check environment scope, project allowlist, matching checkout secret digest, RPC grants and mail configuration. Redact request bodies, tokens and customer details. |
| Missing photo or overdue job | Check bucket policy, object existence, cleanup queue and production cron logs. Check settings and delivery logs before re-sending mail. |

## Business ownership transfer

This is a future checklist. The existing accounts stay with the maintainer until the Owner approves a transfer.

1. Inventory repositories, branches, deployment projects, databases, buckets, domains, DNS, sender identities, billing, secrets, jobs and recovery contacts. Record administrators and dependencies in a restricted register. Agree on timing, rollback authority and a verified backup.
2. The Owner establishes business-controlled accounts and recovery channels with MFA. Add a second trusted recovery administrator where supported. Confirm access independently. Never hand over personal passwords, authenticators or session cookies.
3. Transfer GitHub into the business organization. Preserve history, permissions, protected branches and integrations. Update remotes and the README clone URL. Check that the production branch remains correct before enabling builds.
4. Move the Vercel project to the approved team. Recheck Git integration, project binding, domains, preview protection, variable scope, cron jobs and billing. Prevent duplicate deployments and duplicate scheduled jobs.
5. Transfer the Supabase project to the business organization where possible. Verify project reference, region, billing, backups, Auth URLs, SMTP, policies and Storage. A new project is a separate migration requiring rehearsal. Changing the application Owner is a separate access decision.
6. Move Resend administration, verified domain and DNS control. Verify SPF, DKIM and sender addresses. Rotate service keys, mail keys, cron secret and checkout capability with its matching database digest in coordinated steps. Confirm old credentials are retired. Keep public client configuration consistent.
7. Search for pinned project and storefront origins in `staffEnvironment.js`, `api/`, `server/`, Auth settings, templates and tests before changing a domain or project. Update allowlists deliberately. Rebuild and verify sign-in, invitations, role boundaries, order readiness, tracking, jobs and recovery under business control.
8. Obtain written acceptance. Remove obsolete personal privileges and tokens only after recovery access and the successor's least-privilege access are verified. Retain audit records and update these guides.

## Open work and limits

- Verify backup authenticator and cross-browser sign-out on live devices. Confirm hosted backup coverage, retention and an authorized restore rehearsal. The local drill cannot certify cloud recovery.
- Agree on a business domain, verified sender, custom SMTP, external invitation and recovery delivery. Test legitimate messages with consent.
- Validate mobile browsers, accessibility, performance and final security before launch. Keep any future independent assessment separate from the store.
- **Payments remain disabled.** Future Paystack work needs separate Owner authorization, sandbox validation, signed event verification, amount and currency reconciliation, idempotent stock and payment transitions, refund rules and a separate live approval. Never infer payment from a browser callback.
- **Staff-only mobile application is a proposal.** Define supported tasks, device security, revocation, sensitive cache handling and notification privacy first. Reuse server permission checks and RLS. Never embed a service key or assume app installation grants access.
