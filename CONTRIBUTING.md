# Change standards

## Before editing

Read [the setup guide](README.md), [developer handover](DEVELOPER_HANDOVER.md) and applicable feature notes. Inspect Git status and recent history. Preserve unrelated local edits. Start with the disposable demo. Do not assume a database is disposable because its name contains dev.

## Implementation

- Keep changes focused. Use descriptive domain names and small modules. Reuse an existing boundary before introducing a new folder, dependency or abstraction.
- Keep components responsible for presentation and interaction. Prefer pure helpers for shared validation, pricing and state decisions. Explain non-obvious constraints such as retry identity, order snapshots and notification claims near the code.
- Validate all untrusted input on the server. Preserve RLS, narrow grants, Storage policies, signed-session checks, MFA and Owner control. Test direct denied requests as well as authorized behavior. Never rely on hidden buttons.
- Preserve mobile layout, labels, keyboard use, focus handling and accessible error messages. Use fictional data for screenshots and tests. Keep secrets and private information out of output.
- Add new migrations instead of editing applied SQL. Include dependencies, compatibility, rollback and verification. Review new tables, functions and Storage access for least privilege. Separate UI work from privileged operations.
- Treat pushes as deployments. Obtain explicit approval before publishing, modifying hosted records or permissions, sending external messages, transferring ownership or enabling payments.

## Definition of done

For every feature or major change, use the [pull request checklist](.github/pull_request_template.md) even when working without a pull request. Record why any item does not apply. Keep the current instructions authoritative and historical guides clearly marked.

1. Add regression tests near the affected behavior. Include invalid input, denied roles, retry and failure paths where applicable. Run all README checks with the manual demo stopped. Record evidence and list any checks that still require devices or hosted services.
2. Update README commands and dependencies, handover architecture and workflows, relevant staff, operations or recovery notes and the Unreleased changelog. Update the environment template for new settings with placeholders, scope and safe defaults. Include SQL and upgrade notes where needed.
3. Review the staged diff, tracked files, migration order and lockfile. Exclude credentials, databases, generated output, access links and customer exports. Avoid unrelated formatting churn.
4. At release, move Unreleased entries into a release section, record the exact deployed revision and migration outcomes, and distinguish verified results from planned work. Update the business checklist only for completed tasks.
