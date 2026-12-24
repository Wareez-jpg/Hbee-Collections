# Staff & Permissions

For disposable logins use the [demo accounts](README.md#quick-start). Hbee-dev is live. The staff, role, revocation and session migrations below have already been applied there. Treat rollout instructions as historical context. Never rerun bootstrap SQL on the existing project.

## Access

| Role | Access |
| --- | --- |
| Owner | All business controls, identity, reports, delivery fees and staff administration |
| Sales Manager | Catalogue, product photos, inventory and Trash, customer follow-ups, order details, printing and fulfilment including tracking |
| Developer | Read-only Developer Tools & System Health |

The public catalogue, branding and normal customer features remain public. Managers see individual order amounts and customer details for fulfilment. They have no report dashboard, discount administration, business identity controls, staff controls or direct payment writes. No role can manufacture a successful payment. Revocation blocks new privileged requests, including those with an existing session. Previously downloaded content cannot be recalled. The dashboard rechecks access on navigation, focus and every minute.

## Custom roles and restored accounts

Apply the full 20261223000100_staff_roles.sql migration once after the existing staff migration, before releasing this dashboard. The migration preserves the existing Owner, roles, passwords and audit history. Do not rerun the original staff migration. The new dashboard relies on my_staff_access.

In Staff & Permissions, create a named role and select the required access groups. Editing a custom role affects every member assigned to it. The built-in roles stay fixed. Products includes photos, stock and Trash. Orders includes customer details, order amounts, printing, follow-ups and fulfilment. Discounts and diagnostics are separate. Staff administration, business identity, homepage editing and the financial reporting dashboard remain with the Owner.

Under Team, select a role for a revoked account and choose Restore access. Entering the same address under Add staff also offers restoration. This keeps the saved name and existing login. Confirmed accounts with a password regain access immediately, including existing sessions. For unfinished accounts, select Send new setup link after restoration. No new invitation is created by restoring.

Each active staff member can edit their own first and last name from the dashboard. The change also appears in the team list. Email, permissions and login credentials are unchanged. Use production for staff and profile changes. The connected preview is read-only.

## Revoked accounts and email setup

Apply supabase/migrations/20261224000100_revoked_staff.sql once after the custom roles migration and before deploying this release. In Staff & Permissions, Team lists active and invited users. Expand Revoked access to restore a login or permanently delete it. Deletion requires the Owner to enter the listed email. The database rechecks the actor, status, target ID and email together and blocks deletion if the account owns storage objects. Transfer file ownership separately, never delete shop photos to remove a login. The audit history retains user IDs.

In Supabase Authentication, open Emails and edit the Invite user template. Use the subject “Your invitation to join the team” and paste the HTML from supabase/templates/invite.html. The server supplies the name from Business Settings for new invitations. Keep the confirmation URL placeholder. Supabase handles invitation delivery and its sender settings separately. Replacement setup links use the password reset template.

For access notices, set RESEND_API_KEY and HBEE_STAFF_FROM in Vercel Production. Use a plain address on a verified Resend domain. HBEE_RECEIPT_FROM is the fallback. Keep these values server-only. Each revocation and each active staff member losing permissions generates a private queued notice, including shared role edits. The server attempts delivery after the change commits. Resend acceptance clears the queued address. The Owner can retry after two minutes and the existing daily low-stock cron also retries. Each run processes up to 20 notices. The worker discards notices older than seven days on its next configured run. Restoring an account clears its pending notices. Provider acceptance does not establish inbox delivery.

## Stage 7A account security

Apply 20261225000100_session_security.sql once in Supabase before publishing this dashboard. Check that TOTP enrollment and verification are enabled in Supabase Auth and that VITE_SUPABASE_PUBLISHABLE_KEY is configured on Vercel. Apply the migration and release together. Older clients cannot display a two-factor challenge. Do not enroll the sole Owner until a second staff login has tested the entire flow and recovery arrangements are in place.

Every active staff member can open Account security. Enrollment is optional. Scan the QR code with an authenticator, enter its six-digit code and add a separate backup authenticator. Never share the QR code or manual setup key. Verify a fresh sign-in in a second browser before closing the first. Losing all authenticators requires help from a trusted Supabase project administrator. The app has no email or support bypass. Removing the last factor disables two-factor authentication.

The database checks the current Auth session and requires AAL2 for accounts with verified factors. The staff API reads the caller's role with the original bearer token. Do not replace that step with a service-key membership lookup. Sessions show their creation times without exposing tokens or other staff records. This is a current session list, not historical login activity. Signing out invalidates staff access once Auth removes the session. Previously downloaded content may still be visible until refresh.

Run npm test and npm run build. The SQL tests use fictional sessions. The connected preview can verify authenticator codes but cannot enroll or remove devices. Confirm with a test account on the deployed build that password-only requests cannot access staff operations, both backup authenticators work, and signing out other sessions removes their access on the next request. Leave production verification open until this is completed.

## Developer diagnostics and account cutover

The local diagnostics mode and the staff branch preview use the actual Supabase project. Each active role can open its own dashboard. Business changes and staff administration are disabled here. Auth requests and business reads use the public client key and the signed-in session. Database policies still determine access outside the app. Never use a real login on an untrusted branch or an old preview.

1. In Hbee-dev check the backups and confirm exactly two existing admins. Run the query below. Stop if the emails differ, either confirmation is missing or the staff migration has already been applied.

~~~sql
select u.email, u.email_confirmed_at, to_regprocedure('public.my_staff_role()') as existing_staff_function
from public.product_admins a left join auth.users u on u.id=a.user_id;
~~~

2. The private .env.staff.sql includes the entire migration and both verified target addresses. It is ignored by Git. To regenerate in a fresh checkout run `node server/prepareStaff.mjs <owner-email> <developer-email>` with actual addresses in place of the placeholders. Run the full script once in the Hbee-dev SQL Editor. For a dry run first replace only the final COMMIT with ROLLBACK in the editor. Applying COMMIT changes live access immediately. The previous admin loses business access. The old live admin interface cannot show the new roles until a production release. No password changes or invitations are required. Do not rerun the raw migration or push it again.

3. Run `npm run dev` and open http://127.0.0.1:5195/#admin. Verify Owner access to the dashboard and Developer access to system health separately. Run Full Diagnostics verifies the role, secure browser context, Auth session, public settings, catalogue and one published photo if available. Email configuration is production-only and does not prove delivery. No Paystack requests are made. Run `npm test` for offline fixtures.

4. For a future preview, scope VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to Preview on staff-permissions using the same two public values as .env.local. Remove the obsolete STAFF_PREVIEW_SECRET and STAFF_SITE_ORIGIN overrides for this branch. Keep protected preview access enabled. Do not add service keys, cron secrets or mail credentials. Review the exact code before pushing the branch. Push only when ready to create a preview, then open its protected #admin URL. Verify the deployment URL and commit before entering credentials. Never promote that build.

5. Retire the old test deployments and old project only after confirming nothing is needed. Check the project ref zxvdbypdnuhnatrhfivh and name Hbee-staff-preview before deletion. Keep Hbee-dev (lsenghkpzjboaxjemflu). Remove old test passwords separately.

## Future production release

1. The Vercel production origin defaults to the existing hbee-collections.vercel.app domain. For a domain change set server-only `STAFF_SITE_ORIGIN` to the exact HTTPS storefront origin without a trailing slash. Verify `SUPABASE_SERVICE_ROLE_KEY` is available only to the server. Keep the existing public URL and publishable key. Never prefix either private value with VITE_.
2. In Supabase Auth allow the exact redirect `https://hbee-collections.vercel.app/?staff=invite` for this deployment. The built-in template redirects with a session and is limited to Supabase team addresses. Configure production SMTP for external recipients. For a custom Invite user template use the following link. Keep invitation links private. The application clears the URL fragment immediately. With a custom template it exchanges the one-time token on form submission.

   `<a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}">Set your password</a>`

3. Deploy the matching dashboard and API together. Verify Owner sign-in, the other account's limited access, a controlled external invite, role changes, audit events and revocation. Do not re-run old product_admins setup snippets. Do not grant browser roles access to staff_command or the audit schema.

## Invite the first Sales Manager

Open Admin → Staff & Permissions. Enter the staff member's full name and a new email address. Choose Sales Manager, select Send invitation and check the confirmation. The recipient opens the email, sets and repeats their own password of at least 12 characters, then selects Set password and sign in. Future logins use the same Admin page. Refresh the team list to see active status. Use the role selector or Revoke access on the person's card. Recent activity lists the latest 50 events. The database keeps the full history.

Invitations are for new Auth accounts. If an email already exists or an invitation expires, reconcile the account with the Owner and Supabase Auth before retrying. Never delete the account as a workaround. Auth email delivery and database registration are separate operations. A failed registration grants no staff access.

References: [Supabase invitation API](https://supabase.com/docs/reference/javascript/auth-admin-inviteuserbyemail), [email templates](https://supabase.com/docs/guides/auth/auth-email-templates), [production SMTP](https://supabase.com/docs/guides/auth/auth-smtp).
