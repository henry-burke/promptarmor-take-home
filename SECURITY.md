# Security policy and demo boundaries

**Use fictional campaigns only.** Anyone can sign in as either shared demo account. Visitors using the same role share that account’s access and can change one another’s work. A reviewer can see all active submissions in their organization. Never enter personal data, customer records, credentials, confidential creative files or private links.

## Report a concern

The maintained version is the latest commit on `main`. If you have a private channel with the maintainer, use it. Otherwise, [open a contact request](https://github.com/henry-burke/promptarmor-take-home/issues/new) asking [Henry Burke](https://github.com/henry-burke) for a private reporting channel. **Keep the public request free of vulnerability details.**

Privately include the affected version or deployment, role, expected and observed behavior, potential impact and minimal steps using fictional data. Remove cookies, passwords, signed URLs and connection strings. Stop if you encounter another person’s information. Use an isolated local or QA environment for reproduction.

## Where access is enforced

| Boundary | Enforcement and limits |
| --- | --- |
| Session | [Public demo sessions](src/lib/server/demo-session.ts) require `DEMO_ENABLED=true`. A two-hour HttpOnly cookie maps to a token hash in Postgres. Each request checks the configured UUID, email, role, demo organization and account status. Sign-out revokes the session. Private file operations use the corresponding Supabase identity on demand. Named accounts require Supabase Auth and a verified second factor. |
| Campaign access | Submitters see their own unarchived submissions. Reviewers and administrators see their own organization’s unarchived queue. [Intake](src/app/api/submissions/route.ts) checks the Origin scheme and host against the request scheme and Host, requires a submitter and validates input. [Revisions](src/lib/server/revision.ts) require ownership, a matching current version and a change request. |
| Decisions | The [workflow transaction](src/lib/server/workflow.ts) verifies the current version, status and assignment. Only the assigned reviewer can decide an in-review campaign. Approval requires the checklist, acknowledgement of any flags and a reason for remaining high-severity findings. A failed audit write rolls back the decision. The rules are illustrative and reviewers can still make mistakes. |
| Database | [Migrations](prisma/migrations) restrict direct client access and grant the server role broad row access. The application enforces ownership. The runtime can insert and read versions, comments and audit events, but cannot update or delete them. A privileged database administrator can alter history. Demo audit events identify the shared account. |
| Creatives | The private [storage policies](prisma/migrations/20261231060000_workspace/migration.sql) allow uploads under the submitter’s ID. Reviewer access requires an active campaign in the same organization. Named workspaces require a clean scan and MFA. Archiving a submission does not delete its files. Treat five-minute signed URLs as temporary credentials. Anyone holding one can use it until expiry. |

The intake endpoint requires a declared request length and rejects duplicate form fields. A fingerprint of the normalized campaign and uploaded bytes lets the server distinguish an identical submission retry from edits to an already saved request. This fingerprint does not capture the contents of external URLs.

The intake endpoint checks file signatures, MIME types and a 5 MiB limit for PNG, JPEG and PDF. Named workspaces additionally require a configured scanning gateway. Demo uploads may be unscanned and must be treated as untrusted. External HTTPS destinations may change after approval. Synthetic previews only illustrate saved copy. Failed submissions can leave unreferenced storage objects.

## Operating the demo

- Use separate projects for development, write tests and the public demo. Disable public registration. Keep the bucket private. Before accepting real data, verify the [hosted configuration](docs/operations.md), backup restoration, orphan cleanup and independent audit retention.
- Follow the [setup guide](README.md#run-locally) and [.env.example](.env.example). Only the Supabase URL and publishable key belong in public client variables. Keep passwords, session tokens and database URLs out of source, screenshots, logs and build artifacts.
- Use `clearpath_app` for the runtime and reserve the owner connection for provisioning. Configure the verified Supabase database CA for hosted connections. Keep migration credentials and service-role keys off Vercel.
- [CI](.github/workflows/ci.yml) uses a disposable local database, read-only repository permissions and no hosted credentials. Review workflow and dependency changes before merging. The ordinary PostgreSQL service cannot verify Supabase Auth or Storage policies. Run the [hosted checks](README.md#run-locally) against isolated QA after changing either boundary.

## If access or data may have leaked

1. Restrict access to the affected deployment, disable demo mode, delete affected demo_sessions rows and revoke affected Supabase sessions. Restrict the affected storage object if a signed URL was exposed.
2. Rotate any exposed credentials at their issuer, update the scoped environment variables and redeploy. Removing a committed secret from the latest revision alone leaves it in history.
3. Preserve relevant timestamps and redacted evidence. Review Auth, database, storage and deployment logs for affected records and access. Avoid copying sensitive payloads into tickets.
4. Verify role isolation, history permissions and private file access in QA before reopening the demo. Document the fix and notify affected parties through a private channel.
