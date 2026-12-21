# Staff & Permissions

The staff migration is separate from Stage 6C and branding.

## Access

| Role | Access |
| --- | --- |
| Owner | All business controls, identity, reports, delivery fees and staff administration |
| Sales Manager | Catalogue, product photos, inventory and Trash, customer follow-ups, order details, printing and fulfilment including tracking |
| Developer | Auth and public database diagnostics only |

The public catalogue, branding and normal customer features remain public. Managers see individual order amounts and customer details for fulfilment. They have no report dashboard, discount administration, business identity controls, staff controls or direct payment writes. No role can manufacture a successful payment. Revocation blocks new privileged requests, including those with an existing session. Previously downloaded content cannot be recalled. The dashboard rechecks access on navigation, focus and every minute.

## Isolated Vercel preview

Only codex/staff-permissions uses Hbee-staff-preview. Use the [branch alias](https://hbee-collections-git-codex-staff-permissions-wareez-jpg1.vercel.app/#admin) so the server can check the exact origin. Sign in with owner@example.com, sales@example.com or developer@example.com and the corresponding random password outside Git. These are fictional accounts with separate data. The preview disables outgoing invitations, payment and order submission. Use seeded orders to test fulfilment. Revoking a test login persists until a database administrator restores it.

The branch requires its own VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, VITE_STORE_CURRENCY, STAFF_SITE_ORIGIN and server-only STAFF_PREVIEW_SECRET. Never use the production server secret for previews.

## Isolated development

Run `npm run dev` for isolated local practice at http://127.0.0.1:5195/#admin, or `npm run dev:staff` and open http://127.0.0.1:5186/#admin. The in-memory test database resets on exit. Stop any other practice server on ports 5186 and 5187 first.

| Login | Disposable password |
| --- | --- |
| owner@example.test | disposable-test |
| sales@example.test | sales-local-test |
| developer@example.test | developer-local-test |

Only this disposable fixture prints simulated invitations to the terminal for new @example.test addresses. Never use real passwords here. No email leaves this fixture. Run `npm test` and `npm run build` before release.

## Release procedure after approval

1. Back up the database. Recheck the approved confirmed Supabase Auth account and current product_admins membership. Confirm that all remaining legacy admins should become Developers. No Auth users or order history are removed. The release deliberately supports one protected Owner. Any future transfer needs a separate, reviewed database operation.
2. In the same transaction as `supabase/migrations/20261222000100_staff.sql`, immediately after BEGIN, supply `SET LOCAL app.approved_owner_email = '<confirmed owner email>';` privately. Do not commit the value. The migration aborts on missing or ambiguous matches or unexpected legacy function definitions. Do not run a blind database push against a project previously migrated through the SQL editor.
3. The Vercel production origin defaults to the existing hbee-collections.vercel.app domain. For a domain change set server-only `STAFF_SITE_ORIGIN` to the exact HTTPS storefront origin without a trailing slash. Verify `SUPABASE_SERVICE_ROLE_KEY` is available only to the server. Keep the existing public URL and publishable key. Never prefix either private value with VITE_.
4. In Supabase Auth allow the exact redirect `https://hbee-collections.vercel.app/?staff=invite` for this deployment. The built-in template redirects with a session and is limited to Supabase team addresses. Configure production SMTP for external recipients. For a custom Invite user template use the following link. Keep invitation links private. The application clears the URL fragment immediately. With a custom template it exchanges the one-time token on form submission.

   `<a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}">Set your password</a>`

5. Deploy the matching dashboard and API together. Verify Owner sign-in, the other account's limited access, a controlled external invite, role changes, audit events and revocation. Do not re-run old product_admins setup snippets. Do not grant browser roles access to staff_command or the audit schema.

## Invite the first Sales Manager

Open Admin → Staff & Permissions. Enter the staff member's full name and a new email address. Choose Sales Manager, select Send invitation and check the confirmation. The recipient opens the email, sets and repeats their own password of at least 12 characters, then selects Set password and sign in. Future logins use the same Admin page. Refresh the team list to see active status. Use the role selector or Revoke access on the person's card. Recent activity lists the latest 50 events. The database keeps the full history.

Invitations are for new Auth accounts. If an email already exists or an invitation expires, reconcile the account with the Owner and Supabase Auth before retrying. Never delete the account as a workaround. Auth email delivery and database registration are separate operations. A failed registration grants no staff access.

References: [Supabase invitation API](https://supabase.com/docs/reference/javascript/auth-admin-inviteuserbyemail), [email templates](https://supabase.com/docs/guides/auth/auth-email-templates), [production SMTP](https://supabase.com/docs/guides/auth/auth-smtp).
