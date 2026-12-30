# ClearPath Financial

[Open the live demo](https://promptarmor-take-home.vercel.app/login) and choose Affiliate Marketer or Compliance Reviewer. The accounts share synthetic data. Do not upload real customer information.

A compliance review workspace built with Next.js, Supabase Auth and Prisma. See [the project plan](PROJECT_PLAN.md) for scope and sequencing.

## Try the demo

Start with Node.js 24 and pnpm 11. Run `pnpm install --frozen-lockfile`, `pnpm exec prisma generate` and `pnpm dev` after configuring the environment below. Open [the login page](http://localhost:3000/login).

- **Affiliate Marketer** can submit campaigns and see Maya Chen’s records, including the Spring Rewards feedback.
- **Compliance Reviewer** sees the full queue, including Sam Rivera's Summer travel card. Claiming an unassigned pending submission changes its status and writes an audit event in one transaction.
- Sign out to switch roles. Sign-out ends only the current session. Both demo accounts are shared. Use synthetic data in an isolated project.

## Configuration

Keep all credentials out of Git. See [.env.example](.env.example) for variable names. Only the Supabase project URL and publishable key belong in public client variables.

1. For local database development run `pnpm db:local` in a separate terminal. It creates .env with loopback credentials and stores data under .local/data. Run `pnpm db:setup` to generate Prisma Client, apply migrations and seed. Run `pnpm db:check` to verify the records and permissions. Local records alone do not grant login.
2. For hosted development provision a restricted clearpath_app login before migrating. Store the owner DIRECT_URL and restricted DATABASE_URL in .env.supabase. Use the session pooler on port 5432. Save the verified Supabase CA as .local/supabase.crt and export NODE_EXTRA_CA_CERTS pointing to its absolute path for CLI commands. The app can also read the PEM from SUPABASE_DB_CA.
3. In .env.local set the public Supabase values. For a new deployment provision two confirmed Supabase Auth users and set both DEMO_*_ID, DEMO_*_EMAIL and DEMO_*_PASSWORD values, DEMO_ENABLED=true and the restricted DATABASE_URL. The profile IDs must match the Auth UUIDs. Do not copy DIRECT_URL into the app environment.
4. Run `node --env-file=.env.supabase node_modules/prisma/build/index.js migrate deploy` and `node --env-file=.env.local --env-file=.env.supabase --import tsx prisma/seed.ts`. Next.js reads .env.local ahead of .env. Default Prisma CLI commands still use the local .env.
5. For an existing isolated fixture-only database seeded with SEED_FIXTURES_ONLY=true, scripts/link-demo.mjs is a one-time alternative to creating Auth users manually. It writes directly to Supabase Auth tables, so it depends on their schema. Run it only with the two original synthetic profiles and a .env.local containing just the public values. It generates passwords, links IDs by cascading updates and saves demo settings locally. Never repeat this on a configured project.

## Checks

Run `pnpm lint`, `pnpm typecheck`, and `pnpm build`. Start the production server with `pnpm start -H 127.0.0.1 -p 3124` and run `node scripts/check-auth.mjs` against the fresh hosted fixtures before claiming Summer travel card. This checks separate cookie sessions, direct URL access, a denied reviewer action, and logout.

The server verifies the Supabase user and reads the role from Postgres. Submitters' queries include their user ID. Reviewer actions check the role independently. The runtime database role can append history but cannot edit or delete it. Older seeded records retain their original fixture flags and links.

## Submission workflow

Select New submission, enter a future launch in your browser’s local time and provide either an HTTPS creative link or a PNG, JPEG or PDF up to 5 MiB. The server checks the declared type and file signature. The private Supabase bucket uses per-owner paths and reviewer read access. Signed links last five minutes. Files over 4 MiB go directly from the browser to private Storage. The server verifies the authenticated owner’s object, size and signature before saving. The upload precedes the database transaction, so a failed write can leave an unreferenced object. Local Postgres alone cannot serve uploads.

Only pasted copy is scanned. ClearPath’s illustrative rules flag risky phrases, missing APR and approval language for loans and cards, and missing NMLS identifiers for mortgage copy. Findings are stored on v1 and require human review. The reviewer queue opens with pending and in-review items. Choose All statuses for historical records. Due within 48h excludes past launches and closed records. Queue dates are UTC.

Run `pnpm test` for rule, validation and timing tests. With the local production server on port 3124, `node scripts/check-intake.mjs` exercises both roles, duplicate protection, filtering and private downloads. Each run adds two demo campaigns and a tiny PNG. Use only in an isolated demo environment.

## Review workspace

Open a pending campaign as Compliance Reviewer and claim it. For **Everyday cashback**, compare v1 and v2 and resume the retained assignment. Earlier versions are read-only. Select text in the campaign copy before posting to attach a highlighted excerpt. Either role can reply to a thread on the current open version.

Only the assigned reviewer can decide. Approval requires every product check and acknowledgement of any automated flags. Changes and rejection require a reason. Expand **Decision record** in the timeline to inspect the saved checklist. Approval and rejection close the record. Reassignment appears when another reviewer exists. The hosted demo has one reviewer.

The seed creates nine fixtures on an empty database and preserves existing records. With the local Postgres server running, use `pnpm test:workflow` to migrate a disposable database, seed twice, race two reviewers, test stale updates, validate comments and exercise all decisions. The test temporarily denies audit writes inside that database to verify rollback and removes the test database when finished.

## Revisions and queue metrics

As the affiliate, open **Spring Rewards Email** under Changes requested. Select **Revise submission**, remove the approval guarantee and submit v2. Copy, creative and destination can change. The campaign details and assigned reviewer stay fixed. The server checks the owner, status and version, reruns the rules and records the new version and status transition atomically. As the assigned reviewer, resume the pending campaign and complete the fresh checklist. Switch to v1 to see the original feedback.

Launch badges use the target time when the page loads. Overdue means the launch has passed, urgent means under 48 hours remain and routine means at least 48 hours remain. Closed records have no badge.

The reviewer dashboard covers all campaigns regardless of table filters. Open queue counts pending and in-review records. Auto-flagged is the percentage of current versions with warnings. Weekly approvals start Monday at 00:00 UTC. Average turnaround includes revision waits from initial submission until approval or rejection, measured using the final audit event. A dash indicates no observations.

## Vercel deployment

Use the Next.js preset and Node 24. Production needs the two public Supabase variables, the restricted DATABASE_URL (transaction pooler on port 6543), SUPABASE_DB_CA (the PEM contents), DEMO_ENABLED=true and both demo email/password pairs. Keep DIRECT_URL and provisioning IDs off Vercel. Apply migrations and seed separately before deployment. The build generates Prisma Client and compiles Next.js.

Run the checks sequentially against the shared demo. The second check writes two synthetic campaigns.

```sh
export TEST_ORIGIN=https://promptarmor-take-home.vercel.app
node scripts/check-auth.mjs
node scripts/check-intake.mjs
```
