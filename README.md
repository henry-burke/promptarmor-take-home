# ClearPath Financial

A compliance review workspace built with Next.js, Supabase Auth and Prisma. See [the project plan](PROJECT_PLAN.md) for scope and sequencing.

## Try the demo

Start with Node.js 24 and pnpm 11. Run `pnpm install --frozen-lockfile`, `pnpm exec prisma generate` and `pnpm dev` after configuring the environment below. Open [the login page](http://localhost:3000/login).

- **Affiliate Marketer** sees Maya Chen's three submissions, including the Spring Rewards feedback. New submission is a protected placeholder for the next milestone.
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

The server verifies the Supabase user and reads the role from Postgres. Submitters' queries include their user ID. Reviewer actions check the role independently. The runtime database role can append history but cannot edit or delete it. Demo flags and asset links are provisional.
