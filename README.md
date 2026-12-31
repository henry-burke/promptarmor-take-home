# ClearPath Financial · Campaign review

**[Open the live demo](https://promptarmor-take-home.vercel.app/login)** · [Run locally](#run-locally) · [Architecture](#architecture) · [Security](SECURITY.md) · [Roadmap](#roadmap)

ClearPath helps compliance reviewers decide which financial campaigns need attention and keep a record of exactly what they approved. A marketer can revise one claim without losing the original copy, the reviewer’s comment or the reason for the change.

Choose **Affiliate Marketer** to submit a campaign or **Compliance Reviewer** to work the queue. No credentials are required. Use separate browser profiles to keep both roles open, or sign out to switch. Everyone shares these demo accounts, so use fictional data only.

**Workspace features.** Open the bell for recent activity and deadlines. Select a reviewer metric to see the corresponding campaigns. Intake and revision text save after a short pause. Reload to recover a draft in the same demo session. Files must be reselected. Use the keyboard quote selector under Discussion to annotate copy without a mouse.

For named accounts, administrator overrides, scanner setup, migrations and monitoring, see [Operations](docs/operations.md). Production services require separate configuration.

## Inspect a completed review

1. [Sign in](https://promptarmor-take-home.vercel.app/login) as **Compliance Reviewer**. The default queue shows open work. Select **All statuses** and **Apply** to find the approved campaign, or open [Spring Rewards · Card launch](https://promptarmor-take-home.vercel.app/submissions/8ebf975f-748b-4115-bd83-a617d9cfdaf7) after signing in.
2. Choose **Compare versions**. “Guaranteed approval” became “Apply” while the 19.9% APR stayed the same. The guarantee warning cleared.
3. Close the comparison and select **v1** to read the original comment. Expand the last **Decision record** in the audit timeline to see what the reviewer checked before approving v2.

This example keeps the ruleset used at submission. New campaigns use the [updated pre-checks](#product-decisions).

## Try the workflow with both roles

1. **Submit as the affiliate.** Choose **New submission**. Give the campaign a distinctive title, select **Credit Card** and **Email**, and set tomorrow’s launch time. Use `https://example.com/` as a placeholder creative link. Paste the copy below and submit. Expect one warning.

   > Guaranteed approval for Spring Rewards. 19.9% APR. Subject to credit approval.

2. **Request a change as the reviewer.** Filter by **Credit Card** and **Due within 48h**, then select **Apply**. Open your campaign and **Claim review**. Select “Guaranteed approval” in the copy and post a comment explaining that it conflicts with the approval condition. Enter “Invite the reader to apply without promising approval” as the decision reason and choose **Request changes**.

3. **Revise as the affiliate.** Open the campaign in **My submissions**, choose **Revise submission**, and replace the copy with the text below. Select **Resubmit v2**. The warning clears and the campaign returns to Pending with the same reviewer.

   > Apply for Spring Rewards. 19.9% APR. Subject to credit approval.

4. **Approve as the reviewer.** Use **Compare versions** to confirm the guarantee is gone and the APR stayed the same. Close the comparison, choose **Resume review**, complete the fresh checklist for this fictional offer and select **Approve** and confirm the final decision. Return to **v1** to see the highlighted phrase and feedback. The timeline records the approval against **v2**.

## Screenshots

**Review queue.** The default queue shows pending and active reviews in launch order, 25 per page. Search by title or filter by launch window, including overdue work. Search terms appear in the URL, so use fictional titles only. The metrics cover all non-archived campaigns.

![Review queue with six campaigns, launch urgency, assignments and flag counts](docs/screenshots/queue.png)

**Review workspace.** In **Spring Rewards · Card launch**, v1 shows the original email, the flagged claim and the reviewer’s comment. Select **Expand creative** for a larger preview and press Escape to return.

![Spring Rewards email preview with the saved v1 copy and approval guarantee finding](docs/screenshots/review.png)

**Version comparison.** The reviewer can confirm the requested edit and check for new warnings.

![Version comparison showing the removed approval guarantee, its replacement and the resolved warning](docs/screenshots/comparison.png)

Both roles can compare any two saved versions. The [comparison](src/lib/review/comparison.ts) matches saved findings by rule ID and warns when the ruleset changes. A resolved finding means that rule no longer fired. Large rewrites display both drafts highlighted in full. Creative links can point to changing content, so inspect the assets separately.

<details>
<summary><strong>Audit timeline</strong> · See the original change request and the final v2 checklist</summary>

![Spring Rewards audit history from initial submission through the change request, revision and approval](docs/screenshots/audit.png)

</details>

## Product decisions

| Reviewer question | Design choice |
| --- | --- |
| What needs attention first? | Sort by launch time. Mark open campaigns overdue once launch passes, urgent with less than 48 hours remaining, and routine otherwise. Intake and launch times use the browser timezone. The audit history also displays UTC. |
| What should I check? | [Versioned rules](src/lib/review/rules.ts) flag “guaranteed approval,” “risk-free” and “instant cash.” Cards and personal loans also get APR and credit approval checks. Mortgage copy gets an NMLS identifier check. |
| Which sentence needs work? | A comment stores the selected text and its offsets on that version. Replies stay with the original discussion. |
| Did the reviewer see the revision? | Each version shows its own decision. A revision preserves ownership and launch details, reruns the checks and requires a new decision. Old versions and closed campaigns are read-only. |

**Try the pre-check.** Submit a credit card email with “No guaranteed approval. Approval guaranteed. APR pending. Subject to credit approval.” Expect two findings. Only the affirmative guarantee is highlighted, and the APR needs a percentage. Replace the guarantee with “Apply today” and the placeholder with “19.9% APR” to clear both on resubmission.

New submissions and revisions use `clearpath-v2`. The review page shows the saved rule ID, explanation and suggested change. Repeated matches count once per rule. Older versions keep their original findings and excerpts. Direct negations are handled heuristically, so check the surrounding language.

The rules illustrate fictional company policy. They only inspect pasted text. They cannot confirm an APR is accurate, interpret a screenshot or establish legal compliance. A reviewer must check the creative and destination, complete every checklist item and acknowledge outstanding flags before approval. If any saved finding has high severity, the assigned reviewer must also explain why approval is appropriate in **Decision reason**. The audit timeline shows the rationale and the decision record lists the affected rule IDs. Warning-only and clean versions remain eligible for approval without a rationale.

### Reading the dashboard

Archived QA campaigns are excluded from both queues and all metrics. Returning from a campaign restores the queue filters. Reviewer metrics cover the whole organization and refresh on request after a 30-second cache interval. **Open queue** counts Pending and In Review. **Auto-flagged** measures the share of current versions with warnings. **Approved this week** starts Monday at 00:00 UTC. **Average turnaround** runs from initial submission through approval or rejection, including revision waits. Missing denominators display a dash. The [metrics query](src/lib/server/metrics.ts) uses the closing audit event. Demo timings include seeded and test activity.

## Architecture

One Next.js App Router application runs on Vercel. React and Tailwind render the workspace. Supabase Auth handles named users, public demo sessions live in Postgres, Prisma talks to Postgres and private Supabase Storage holds uploaded creatives.

| Path | Responsibility |
| --- | --- |
| [Session refresh](src/proxy.ts) and [access checks](src/lib/server/access.ts) | Verify the authenticated user, load the role from Postgres and scope submitters to their own campaigns. Reviewers and administrators see their organization’s queue. |
| [Submission endpoint](src/app/api/submissions/route.ts) and [revision transaction](src/lib/server/revision.ts) | Validate inputs, run pre-checks and save the version, current pointer and audit event together. A unique request ID protects initial submissions against retries. |
| [Review actions](src/app/actions.ts) and [workflow](src/lib/server/workflow.ts) | Check the expected version, status and assignee before writing. If an audit insert fails, the associated decision or comment rolls back. |
| [Review workspace](src/app/%28workspace%29/submissions/%5Bid%5D/page.tsx) | Present the selected version, discussion, checklist and chronological decision history. |

### Workflow and permissions

| Action | Who can act | Result |
| --- | --- | --- |
| Submit | Affiliate | Pending, v1 |
| Claim or resume | Reviewer on an unassigned item or the retained reviewer | Pending → In Review |
| Recover an assignment | Organization administrator | Assign or release pending or active work with a recorded reason. Administrators cannot decide. |
| Reassign | Assigned reviewer | In Review with a new reviewer, when another is available |
| Comment or reply | Owner or reviewer | Current open version, status unchanged |
| Request changes | Assigned reviewer | In Review → Changes Requested, reason required |
| Resubmit | Owner | Changes Requested → Pending, next version |
| Approve or reject | Assigned reviewer | In Review → Approved or Rejected. A reason is required for rejection and for approval with high-severity findings. |

### Data design

The [Prisma schema](prisma/schema.prisma) separates a campaign’s working state from its evidence.

- **Organization** scopes profiles, campaign visibility, assignment, metrics and storage access.
- **User** shares its UUID with the Supabase Auth identity and holds the application role.
- **Submission** holds the owner, reviewer, launch time, status and current version pointer.
- **SubmissionVersion** preserves copy, asset reference, destination, ruleset and flags. Version numbers are unique within a submission.
- **Comment** belongs to a specific version and can reference a text selection or a parent comment.
- **AuditLog** records the actor, version, timestamp and action. Decision metadata includes checklist results, flag acknowledgement and the reason.

The runtime database role can append history but cannot update or delete versions, comments or audit entries. Database administrators retain privileged access. The timeline identifies the shared demo account. It cannot distinguish individual visitors.

**Asset handling.** For the demo, `https://example.com/` and `https://example.com/revised` render a synthetic email, partner landing page, display ad or sponsored post using the selected version’s exact copy. Artwork and calls to action are illustrative. The app never loads the placeholder URL. Uploaded PNGs and JPEGs have expandable previews that use the same private signed link as the original. PDFs and external creatives open separately. Other creative URLs require a submitter-provided file snapshot. Approval verifies the stored bytes against the saved SHA-256 digest. The source URL can change independently. PNG, JPEG and PDF uploads up to 5 MiB use private object paths and five-minute signed links. Files over 4 MiB upload directly to Storage to stay within Vercel request limits. The server verifies the owner’s path, file signature and size. A failed database write can leave an unreferenced object.

**Malware scanning.** ClamAV deployment is deferred during evaluation, so the live demo accepts uploads without antivirus scanning. Use only synthetic test files. [GitHub Actions](.github/workflows/oracle-capacity.yml) is scheduled to check Oracle Always Free capacity every three hours with automatic provisioning paused. When provisioning resumes, the app verifies a clean file and the EICAR test file before registering the scanner. Once registered, scanner outages block file uploads by design.

## Continuous integration

[![CI](https://github.com/henry-burke/promptarmor-take-home/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/henry-burke/promptarmor-take-home/actions/workflows/ci.yml)

[GitHub Actions](.github/workflows/ci.yml) checks pull requests and pushes to `main`. It installs the frozen lockfile, generates Prisma Client, checks TypeScript and ESLint, runs unit tests and builds Next.js. A temporary PostgreSQL service exercises migrations, seeding, runtime permissions, concurrent reviews and transaction rollback. See [Regression checks](docs/operations.md#5-regression-checks) for additional local tests.

A [production monitor](.github/workflows/monitor.yml) checks database availability, both demo sign-ins, role access and logout every 15 minutes. Deployment and hosted Storage tests run separately. See [security boundaries and reporting](SECURITY.md) for the shared demo’s limitations.

## Run locally

Use Node.js 24 and pnpm 11.25.0. The steps below test the database and review workflow without Supabase credentials. For browser access, follow the authenticated setup below.

```sh
git clone https://github.com/henry-burke/promptarmor-take-home.git
cd promptarmor-take-home
pnpm install --frozen-lockfile
pnpm exec prisma generate
pnpm db:local
```

Leave that terminal running. On first use the helper creates an ignored `.env` and a persistent Postgres cluster under `.local/data` on port 55432. In a second terminal in the repository, run the following checks.

```sh
pnpm db:setup
pnpm db:check
pnpm test:workflow
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

The [seed](prisma/seed.ts) creates nine campaigns and ten versions on an empty database. Reruns skip existing fixtures. The workflow suite creates and removes a disposable local database, races two claims and two revisions, checks permissions and forces audit failures to verify rollback. Local profiles alone cannot sign in.

<details>
<summary><strong>Run the authenticated UI with your own Supabase project</strong></summary>

Use an isolated project with synthetic data. Refer to [.env.example](.env.example) for variable names. Keep the local `.env` separate from the hosted files below.

1. Create two confirmed email/password users in Supabase Auth. Record their UUIDs. Disable public registration for the demo.
2. Create a dedicated Postgres login named `clearpath_app` with a unique password and no elevated privileges. The migrations grant the runtime permissions. Save your verified Supabase CA certificate at `.local/supabase.crt`.
3. Configure the following ignored files. Percent-encode special characters in connection string passwords.

| File | Settings |
| --- | --- |
| `.env.supabase` | `DIRECT_URL` for the migration owner and `DATABASE_URL` for the restricted login. Use the session pooler on port 5432 for setup. |
| `.env.local` | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, restricted `DATABASE_URL` and `DEMO_ENABLED=true`. Set `DEMO_SUBMITTER_ID`, `DEMO_SUBMITTER_EMAIL`, `DEMO_SUBMITTER_PASSWORD` and the corresponding three `DEMO_REVIEWER_*` values from Auth. |

Run the migrations and seed explicitly. The Auth UUIDs become the application profile IDs. Next.js loads `.env.local` ahead of `.env`.

```sh
export NODE_EXTRA_CA_CERTS="$PWD/.local/supabase.crt"
node --env-file=.env.supabase node_modules/prisma/build/index.js migrate deploy
node --env-file=.env.local --env-file=.env.supabase --import tsx prisma/seed.ts
node --env-file=.env.local scripts/check-db.mjs
pnpm dev
```

Open [localhost:3000/login](http://localhost:3000/login) and choose either demo role to verify sign-in.

</details>

<details>
<summary><strong>Deploy and verify on Vercel</strong></summary>

Choose the Next.js preset and Node 24. Set the two public Supabase values, restricted `DATABASE_URL` using the transaction pooler on port 6543, `SUPABASE_DB_CA` with the PEM contents, `DEMO_ENABLED=true` and both demo UUID, email and password sets from the local configuration. Keep `DIRECT_URL` off Vercel. Run migrations and seeding separately. The build generates Prisma Client and compiles Next.js.

To check both roles without changing campaign data, run `TEST_ORIGIN=https://promptarmor-take-home.vercel.app node scripts/check-demo.mjs`.

Use a separate QA project and database for write tests. The auth check expects **Summer travel card** to remain unclaimed. The intake test writes two campaigns and a PNG and refuses to run against the public demo URL.

```sh
export TEST_ORIGIN=https://your-isolated-qa-host.example
node scripts/check-auth.mjs
node scripts/check-intake.mjs
```

For a [browser walkthrough](scripts/check-lifecycle.mjs), use installed Google Chrome and a local server connected to a disposable QA database with both demo accounts. Verify the database target before running this command. A local server can still use a hosted database through `.env.local`. The test creates one campaign and its history, and leaves it approved.

```sh
# First terminal, with the isolated QA environment configured
pnpm build
pnpm start -H 127.0.0.1 -p 3130

# Second terminal
QA_ORIGIN=http://127.0.0.1:3130 pnpm test:lifecycle
```

The test uses separate browser sessions for both roles and checks intake, queue filters, an anchored comment, a change request, resubmission, comparison, approval and the audit record. It runs separately from CI because it writes campaign data.

For the same checks against a local QA build, omit `TEST_ORIGIN` and start the server on port 3124.

</details>

## Roadmap

1. **Independent retention.** Export audit evidence to a separately administered store.
2. **Compare creative assets.** Highlight changes in snapshot text and layout.
3. **Catch stalled campaigns.** Add optional email delivery and escalation beyond the in-app activity feed. Measure time to first review separately from revision waits.
4. **Extend coverage to creative files.** Extract text from images and PDFs, show its source alongside each finding and evaluate false positives against reviewer-labelled examples before enabling new rules.
