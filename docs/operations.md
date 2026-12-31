# Workspace rollout

## 1. Migrate a staging project

Back up PostgreSQL and confirm restore access. Use separate Supabase projects for public demos and real work. The [workspace migration](../prisma/migrations/20261231060000_workspace/migration.sql) assigns **every existing user** to the fictional ClearPath organization. Apply it only to a fresh project or a demo containing fictional accounts. A populated customer database needs an explicit organization mapping first.

Use the provisioning connection for `pnpm exec prisma migrate deploy` before serving the new code. Generate the client with `pnpm exec prisma generate`. The migration replaces the campaign bucket policies when Storage exists. Verify the private bucket and policies in hosted staging. Check for other permissive policies on the same bucket. Stop rollout on a mismatch. Keep the owner URL and service keys off the application host.

Use the restricted runtime connection. Enable the demo only on the fictional project. Keep both configured email addresses aligned with the Supabase accounts. Disable public sign-up. The demo organization ID is `00000000-0000-4000-8000-000000000000`.

## 2. Provision named users

Enable TOTP in Supabase Auth. Create a confirmed, password-enabled user through the trusted provisioning process. Register the Auth UUID with the [provisioning script](../scripts/provision.sql). Use a fresh random organization UUID for each organization and reuse it for its members. Run from a private admin environment with the database connection supplied through a protected PostgreSQL service profile.

```sh
psql service=clearpath_owner -v org_id="$ORG_ID" -v org_name="Example organization" \
  -v auth_id="$AUTH_USER_ID" -v display_name="Example reviewer" \
  -v role=REVIEWER -f scripts/provision.sql
```

Roles are SUBMITTER, REVIEWER and ADMIN. A profile belongs to one fixed organization. Use a distinct identity for a different workspace. Set `DEMO_ENABLED=false` to show the organization login form. The public demo shows only the two role buttons. Named users enter their email and password and enroll their authenticator using the private setup key. Verify an incorrect code, correct code, expiry, sign-out and suspension in staging. Disable a departing user by setting their profile’s active flag to false and revoking their Auth sessions. Administrators can open a pending or in-review campaign, give a reason and reassign or release it. Recovery of a lost authenticator requires an identity-verified support process.

## 3. Configure file review

For the GitHub Actions setup, follow [Automatic scanner deployment](#automatic-scanner-deployment).

### Manual scanner setup

Run an updated ClamAV daemon with fresh signatures on an isolated host. Configure its Unix socket in CLAMD_SOCKET and a random shared secret of at least 32 characters in SCANNER_TOKEN. Run `node scripts/scanner.mjs` under an unprivileged service account. The gateway listens on loopback port 8787. Put a private HTTPS reverse proxy in front of it, restrict callers, forward the content length, cap bodies at 5 MiB and disable body and authorization logging. Set SCANNER_URL and the matching SCANNER_TOKEN on the application server only.

### Upload behavior

Named workspace uploads fail closed on missing configuration, timeout, digest mismatch or scanner failure. A submission references the stored file only after verification. Direct uploads over 4 MiB can exist in the private bucket before scanning. The uploader can read their own files. Reviewers can only retrieve files attached to visible versions. Demo mode allows unscanned uploads only when there is no registered scanner and the manual settings (`SCANNER_URL`, `SCANNER_TOKEN`, `SCANNER_CA`) are unset. Test clean images, scanner outages and rejected fixtures in a disposable hosted project before rollout.

The submitter supplies the snapshot. Reviewers must compare it with the source. The app never downloads arbitrary source URLs. Legacy versions lacking evidence remain visible, but require a revision with a file before approval. Signed links can remain valid for five minutes after a permission change.

### Automatic scanner deployment

The [Oracle Always Free capacity workflow](../.github/workflows/oracle-capacity.yml) runs every three hours on public main.
Set the Actions variable `SCANNER_LAUNCH` to `enabled` for provisioning.
Remove it to prevent new launches, or set `SCANNER_DEPLOYED=true` to suspend the workflow.
Keep the repository public for standard free runners. Check the Actions schedule
after long periods without commits. Oracle may reclaim idle hosts.

Use an isolated Ashburn compartment with 1 regional A1 core, 6 GB regional
A1 memory, 50 GB of block storage per domain, and a dedicated HTTPS-only subnet.
The job checks total regional usage before launching and refuses replacement if
it finds an orphan disk, network attachment, or existing registration. Keep other
tenancy usage within the remaining free allowance, including monthly hours and
network transfer. Don't run concurrent deployments in this tenancy.

Keep OCI credentials in Actions secrets, including the compartment and subnet
IDs. The identity can launch in the scanner compartment and read regional
limits. Protect changes to main and workflow files. Store the same random
64-character hex SCANNER_ACTIVATION secret in Actions and production Vercel.
Never print launch metadata or cloud-init files. They contain the derived
scanner credential. No SSH port is open. Use Oracle's console for recovery.

The VM creates its own TLS key. The workflow checks the public certificate
against an authentication tag before requesting activation. The application
checks the tag and tests clean and EICAR payloads before inserting the one
signed endpoint. The workflow then verifies both demo roles. Subsequent runs
recheck the existing host. Investigate failures in Actions and the VM's
install-scanner, clearpath, clamav-daemon and clamav-freshclam service logs.
A registered outage blocks uploads. Schedule controlled certificate rotation
before the two-year expiry. A different certificate or IP requires owner
intervention. Set the explicit SCANNER_URL, SCANNER_CA and SCANNER_TOKEN
together on Vercel and redeploy to override automatic discovery for recovery.

### ClamAV notifications

The scanner workflow assigns a public GitHub issue to the repository owner
after the first successful live scan and demo role checks. It opens at most
one active issue per failure category (preflight or deployment). A healthy
capacity check resolves a preflight incident. Deployment incidents require
successful scanner and demo verification to close. Ordinary capacity shortages
are silent. The separate notification job uses the built-in GitHub token
with issue write access and receives no Oracle or scanner secrets. Alerts
require a running workflow, enabled Issues and GitHub notification delivery.

## 4. Operate and monitor

- Set a high-entropy MONITOR_TOKEN in Vercel and the same secret in GitHub Actions. Set the GitHub variable MONITOR_ORIGIN to the production HTTPS origin. The [scheduled probe](../.github/workflows/monitor.yml) runs every 15 minutes once enabled. It checks the web process, database, both demo logins, role-specific queues, intake access and sign-out. A failed run opens one public status issue assigned to the repository owner. Recovery closes that issue. Subscribe to failed workflow runs as a fallback. Probe file writes separately in staging.
- For demo sign-in failures, check database health, demo UUIDs, emails and profile status. For private file authentication failures, look for `demo_storage_auth_failed` in Vercel logs. Match the request ID to the attempt, provider status and error category. The app retries a transient provider failure once. It does not retry bad credentials or rate limits. Never paste raw provider responses, cookies or credentials into issues.
- Collect server logs for request errors, rate limits, scan failures and slow aggregates. The request error hook emits route templates and classifications. Keep platform log access restricted and set retention limits.
- Run `node scripts/maintenance.mjs` daily with the runtime database connection to remove drafts older than seven days and old limit counters. Text drafts save after 800 ms of inactivity. Named accounts share one draft per version across sessions. Concurrent tabs are last-write-wins. Demo drafts are scoped to a login cookie. File selections are never saved.
- The bell lists the latest ten visible actions by teammates, with upcoming and overdue counts. Refresh to pick up new activity. Read state is shared by visitors using the same demo role. Campaign notifications appear only in the app.
- Database counters use one-minute windows. Limits are 30 login attempts per ingress address, eight per named email, six OTP attempts per account, 30 submissions, 90 review actions and 120 draft writes per account. Outside Vercel the ingress limit is shared. Apply provider-side limits for direct Auth and Storage traffic. Storage checks a rolling budget of 100 files per owner per day. Concurrent requests can exceed this advisory limit.
- Review abandoned objects with the Storage administrator. Only remove confirmed unreferenced objects after a grace period and a second reference check. Preserve historical and archived assets. Schedule backups and test restoration before accepting customer data.

## 5. Regression checks

Use the disposable local database described in the README. Run the storage fixture on a fresh ordinary PostgreSQL instance without Supabase roles. The policy and query plan fixtures roll back their writes. The browser checks require seeded data and Chrome. The lifecycle test creates a campaign.

```sh
pnpm test
pnpm test:workflow
node scripts/check-storage.mjs
node scripts/check-plan.mjs
QA_ORIGIN=http://127.0.0.1:3124 pnpm test:accessibility
QA_ORIGIN=http://127.0.0.1:3124 pnpm test:lifecycle
TEST_ORIGIN=http://127.0.0.1:3124 pnpm test:load
```

The accessibility suite runs axe at 375 and 1280 pixels on login, queue, inbox, detail, active review, comparison, expanded preview and intake. It also checks keyboard quotation, draft recovery and session separation. Manually validate screen-reader announcements, keyboard order, zoom and touch operation on supported devices. The load script issues 100 local requests with ten concurrent workers sharing a reviewer session. It does not measure capacity on hosted infrastructure.
