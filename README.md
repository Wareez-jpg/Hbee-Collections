# Hbee Collections

Mobile-first jewellery shop and staff dashboard for a Nigerian business. The storefront supports gold and silver, guided search, an unpaid bag checkout and private tracking. Staff manage inventory, promotions, orders and access. **Live payments are disabled.** A hosted order can still save personal details and trigger email.

## Quick start

Use Git, Node.js 24 and npm 11. Clone with an account that has repository access. No cloud account, SQL setup or environment file is needed for the demo.

```sh
git clone https://github.com/Wareez-jpg/Hbee-Collections.git
cd Hbee-Collections
git switch staff-permissions
npm ci
npm run dev:demo
```

Open the [shop](http://127.0.0.1:5186/) or [staff login](http://127.0.0.1:5186/#admin) in a fresh browser profile. The API listens on 127.0.0.1:5187. Use the exact host shown. The demo loads the migrations into in-memory PostgreSQL with simulated Auth and Storage. It includes a test necklace, delivery area and fictional order. Use fictional details and local images only. Invitations use `@example.test` addresses and the terminal. No outbound email or payments.

| Demo role | Local email | Disposable password |
| --- | --- | --- |
| Owner | owner@example.test | disposable-test |
| Sales Manager | sales@example.test | sales-local-test |
| Developer | developer@example.test | developer-local-test |

Check that the Owner sees Staff & Permissions, Sales can open orders and Developer sees system health. Sign out between accounts. Ctrl+C stops the demo. Restarting resets the database. Browser preferences and bag contents may persist until you clear site data. Never reuse these credentials elsewhere.

## Stage 7B local review

In the demo, sign in as Owner and open **Content Management**. The five starter pages are private. Preview a page and publish it locally to see the footer link. See [Operations](OPERATIONS.md#customer-pages) for editing and removing pages.

From the Owner dashboard select **Open practice catalogue** and choose **Search by photo**. Try `public/hero.png` against the fictional necklace. For multiple pieces, exit practice mode and publish several fictional products with distinct covers on the disposable server. Compare a close-up against those covers. The browser keeps the reference photo in memory. No image provider, new credentials or payment setup is required.

## Commands and environments

**Hbee-dev holds production data.** The name is historical. The connected preview uses the same project. Never use it as a disposable sandbox.

| Command | Purpose and side effects |
| --- | --- |
| `npm run dev:demo` | Recommended isolated setup above. |
| `npm run dev:practice` | Persistent local order practice on 5186. Writes to sibling directory `../Hbee-local-data`. Aliases `stage3` and `tracking`. |
| `npm run test:admin` | Starts the isolated product editor on 5202, not an automated test. |
| `npm run dev` / `npm run dev:staff` | Connected diagnostics on 5195 / 5186. May authenticate real staff and read production records. Requires approved public configuration. |
| `npm run dev:hbee-dev` | Connected editor on 5195. Can write real records. Requires explicit approval for live changes. |
| `npm run dev:supabase` | Legacy server.js preview on 5186. Vite can load local environment files. |
| `npm run email:check` | Checks private local mail settings. See [Stage 3](STAGE3.md). |
| `npm run email:test` / `npm run stage3:email` | Can send real Resend mail. Only use with prior authorization. |

Run one server per port. Use [the environment template](.env.example) as a reference. For approved connected development put only the required public settings in ignored `.env.local`. Keep server credentials in the appropriate secret manager.

## Tests and build

Stop the demo first to free its ports. Run from the repository root.

```sh
npm test
npm run test:demo
npm run test:recovery
npm run build
```

The suite covers catalogue, business settings, orders, tracking, email mocks, role policies and sessions. The demo test starts and stops its own servers. The recovery test restores a synthetic snapshot. Vite outputs `dist/` and bundles OCR assets. Building does not deploy. Browser and real-device acceptance checks remain separate.

React and Vite power the UI. Supabase JS handles hosted access. Lucide supplies icons, Tesseract and English trained data support photo text recognition, and PGlite runs local PostgreSQL. See [package.json](package.json) for scripts and [package-lock.json](package-lock.json) for pinned dependencies.

## Release process

The active development branch is `staff-permissions`. The production branch is **`stage2/product-admin`**. The names do not indicate feature completeness. Check the remote branches before starting. Pushing either branch triggers Vercel. Obtain approval before pushing, migrating hosted data or releasing. Review pending SQL and backups, run the checks above, then follow the [release procedure](DEVELOPER_HANDOVER.md#release-and-rollback). Never promote the diagnostics preview as production.

## Guides

- [Developer handover](DEVELOPER_HANDOVER.md) covers architecture, permissions, environments, ownership and remaining work.
- [Operations](OPERATIONS.md) covers catalogue, reports, discounts and jobs. [Staff](STAFF.md) covers access and invitations.
- [Recovery](RECOVERY.md) covers backups, checkout limits and device tests.
- [Contributing](CONTRIBUTING.md) defines change requirements. [Changelog](CHANGELOG.md) records milestones.
- [Stage 2](STAGE2.md), [Stage 3](STAGE3.md) and [hosted tracking](HOSTED-TRACKING.md) preserve historical procedures. Check current guidance before using them.
