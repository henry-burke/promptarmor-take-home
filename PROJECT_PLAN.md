# ClearPath Financial | 24-hour compliance review plan

## What the evaluator should be able to do

Sign in as an affiliate, submit a credit card email containing “guaranteed approval,” and see why it was flagged. Switch to the reviewer, find the urgent item, claim it, highlight the phrase, and request a change. Return as the affiliate, submit corrected copy, then approve v2 as the reviewer. Open v1 and verify the original warning, feedback, and decision history are still there.

Use this path as the integration test throughout the build. The queue replaces spreadsheet sorting, anchored feedback replaces email threads, and version-specific decisions make it possible to reconstruct a review. Measure performance with seeded examples and live counts. Claim time savings only after measuring a baseline.

## Decisions to make once

- Use Next.js App Router, TypeScript, Tailwind, shadcn/ui, Prisma, Supabase Postgres, Supabase Auth and private Storage, deployed on Vercel. Use one repository and one application. Keep development and hosted demo data separate.
- Use Server Components for reads, Server Actions for writes, and client components for selection, uploads, and interactive controls. Keep permissions and transitions in shared server functions. Route every mutation through those functions.
- Use synthetic data only. Enable two fixed demo identities only in an isolated demo environment. Disable public registration. Reserve ADMIN in the schema and defer user and rule management. No public admin login.
- Use deterministic, product-specific TypeScript rules and checklists for the first release. Version them in Git and save the ruleset identifier on each version. Treat examples as fictional company policy for triage. Warnings require human review and never decide an outcome. Only pasted copy is scanned.
- Keep title, product, channel and launch time fixed across revisions. Let the author revise copy, asset and destination URL. Use a date and time with a visible timezone, store UTC, and calculate urgency at read time.
- Support an HTTPS asset link or a private image/PDF upload. A link records the URL only and its contents can change. Use a unique, non-overwritable storage object per uploaded version. Avoid promising archival fidelity for links.

## Workflow contract

| Action | Who | Transition | Evidence saved |
| --- | --- | --- | --- |
| Submit | Submitter | New → Pending | v1, flags, actor and submission event |
| Claim | Reviewer | Pending → In Review | Assignee and transition |
| Reassign | Assigned reviewer | In Review → In Review | Old and new reviewer IDs |
| Comment or reply | Owner or reviewer | Unchanged | Version, author, optional text selection and parent comment |
| Request changes | Assigned reviewer | In Review → Changes Requested | Reason, checklist snapshot and version |
| Revise | Owner | Changes Requested → Pending | New version, fresh flags and transition, retaining assignee |
| Resume | Retained reviewer | Pending → In Review | Transition on latest version |
| Approve or reject | Assigned reviewer | In Review → Approved or Rejected | Version, checklist, decision and actor |

Require all checklist items and acknowledgement of outstanding flags for approval. Require a reason for changes or rejection. Keep approved and rejected records read-only. Show earlier versions in read-only mode. Every action must check the session, role, ownership, current status and expected version on the server.

## Build sequence

### Hours 0–2 | Establish a reproducible database

1. **0:00–0:30** Initialize Git and scaffold Next.js with TypeScript, App Router, ESLint, Tailwind and a src directory. Install Prisma, the Postgres adapter, Supabase clients, Zod and a test runner. Initialize shadcn/ui. Commit the lockfile and an environment template covering database runtime and migration URLs, Supabase URL and public key, server-only demo credentials and a demo switch. Start provisioning hosting immediately.
2. **0:30–1:15** Implement the five proposed models in prisma/schema.prisma. Use the auth UUID as User.id. Add a unique requestId to submissions for retry protection. Add versionId to comments and audit events, optional parentId and selection offsets to comments, and authorId, rulesetId and assetKey to versions. Add a unique constraint on (submissionId, versionNumber) and indexes for queue status/launch time, owner, assignee and event history. Keep currentVersionId nullable during initial creation only.
3. **1:15–1:40** Create and commit the initial migration. Use a separate migration owner and restricted runtime role. Allow inserts and reads only on versions, comments and audit events for the runtime role. Block direct client access to application tables. Verify an attempted audit update fails. This provides append-only application history. Database administrators still have privileged access.
4. **1:40–2:00** Create two demo auth accounts and matching users. Write a repeatable prisma/seed.ts with stable fixture IDs and relative dates. Use provisional seeded flags until the rule engine is ready. Start with three cases and expand to nine by hour 15. Skip existing fixtures on reruns. Include coherent version and event histories.

**Exit check** — Apply migrations to an empty development database, run the seed twice, and verify the same three records resolve to valid current versions. Run a production build and check the hosting connection.

### Hours 2–5 | Prove access boundaries before adding forms

1. **2:00–3:00** Build /login with “Continue as Affiliate Marketer” and “Continue as Compliance Reviewer.” Map each button to a fixed account on the server. Validate the session on protected requests and load the role from User. Add logout and role switching.
2. **3:00–4:00** Implement requireUser, listVisibleSubmissions and getVisibleSubmission in src/lib/server. Scope submitters to their own records and reviewers to all records. Reuse the checks for comments and signed asset access. Add a second synthetic owner to test isolation.
3. **4:00–5:00** Build the header, role label, sidebar, /queue, /submissions/new and /submissions/[id]. Render real seeded titles in the queue and link to a basic detail page. Show “My submissions” or “Review queue” by role.

**Exit check** — Open both roles in separate browser profiles. Verify a submitter cannot access another owner's detail URL or perform a reviewer mutation, even by direct request. Confirm logout blocks protected routes.

### Hours 5–10 | Turn intake into a prioritized queue

1. **5:00–6:00** Write src/lib/review/rules.ts and table-driven tests. Normalize case and whitespace for matching. Return stable rule IDs, severity, matched excerpt where available, explanation and suggested next step. Flag “guaranteed approval,” “risk-free” and “instant cash.” For demo purposes check loan and card copy for APR and “subject to credit approval,” and mortgage copy for an NMLS identifier. Test missing, present, mixed-case and unrelated-product examples.
2. **6:00–7:15** Build a shared create/revise form. Require title, product, channel, future launch time on creation, copy and one asset source. Offer Personal Loan, Credit Card and Mortgage Prequalification across Email, Paid Social, Affiliate Landing Page and Display Ad. Validate HTTPS links and optional destination URL on the server. Preserve input on errors.
3. **7:15–8:00** Add private upload with a 5 MB limit, file type checks and short-lived authorized read links. Never fetch arbitrary external links on the server. Display the scan scope next to the copy field.
4. **8:00–9:00** Implement submitSubmission. Validate, run rules, then create the submission, v1, current pointer and audit event in one transaction. Redirect to the saved detail with persisted warnings. Prevent duplicate submits with a unique request ID stored on the submission.
5. **9:00–10:00** Build the queue with title, product, channel, status, assignee, flag count and launch time. Store status, product, assignee, and “due soon” filters in URL parameters. Default reviewers to Pending and In Review, with an All option. Sort by nearest launch then ID. Show overdue separately, urgent for 0 to under 48 hours, and routine otherwise. Hide urgency on terminal records.

**Exit check** — Submit the flagged email with launch tomorrow. Confirm it appears in the reviewer's urgent queue after refresh, survives filtering, and opens with the same copy and warnings. Check the exact 48-hour boundary.

### Hours 10–15 | Make each decision traceable

1. **10:00–11:00** Implement claim, resume and reassignment in src/lib/server/workflow.ts. Use a conditional database update matching expected status, assignee and version. Require one affected row before appending the event in the same transaction. On conflict, reload and tell the reviewer what changed.
2. **11:00–12:00** Split the detail view into copy, asset and version picker on the left and flags, checklist and actions on the right. Stack panels on small screens. Show the version number next to the decision controls. Display the product-specific checklist from the same policy module as the rules.
3. **12:00–13:00** Let users select copy and comment. Store offsets into the original text and the quoted excerpt. Support general comments and replies. Check that the parent and text range belong to the selected version. Write comment and event atomically.
4. **13:00–14:15** Implement all three decisions using the transition contract. Persist checklist IDs, results, acknowledgement, reason and before/after state in the audit event. Use server-derived actor and database timestamps. Clear checklist state on version change. Revalidate detail and queue after each action.
5. **14:15–15:00** Render a chronological timeline with actor, version, action, reason and timestamp. Expand the seed to nine cases spanning all statuses and products, including a mortgage missing its identifier, the risky card email, an approved loan ad and a revised example. Generate flags with the real engine. Rebuild fixtures in a fresh disposable database to verify all nine without overwriting existing data.

**Exit check** — Race two claims and confirm only one succeeds. Try approval with an incomplete checklist. Force an event insert failure in a test and verify the decision rolls back. Request changes and confirm the owner can see the reason and selected phrase.

### Hours 15–19 | Close the revision loop and polish

1. **15:00–16:30** Prefill /submissions/[id]/revise from the current version. Show requested changes above the form. Recheck owner and state, rerun rules, append v2, move the pointer, reset to Pending and record the revision and transition atomically. Keep v1 comments attached to v1. Provide a link back to its feedback.
2. **16:30–17:15** Complete the flagship demo end to end. Verify stale v1 actions fail, a second resubmission cannot create v3, and v2 needs a fresh checklist. Test rejection on a separate record.
3. **17:15–18:00** Add empty and no-match states, clear filters, loading skeletons, keyboard focus, readable status text, upload errors and retry guidance. Verify long copy and narrow screens.
4. **18:00–19:00** If the workflow passes, add reviewer metrics above the queue. Use all reviewer-visible records regardless of table filters and label that scope. Show open queue as Pending plus In Review, flagged rate as current versions with warnings divided by all current versions, approvals since Monday 00:00 UTC, and average elapsed time from first submission to approval or rejection including revision waits. Show a dash for empty denominators.

**Exit check** — Approve v2, reopen v1, and reconcile the timeline and metrics against seed data. Freeze features at hour 19.

### Hours 19–22 | Deploy and verify the hosted demo

1. **19:00–19:45** Run lint, type checking, unit and integration tests, Prisma client generation and a production build. Verify the lockfile, migrations and environment template are committed. Check for accidentally tracked secrets.
2. **19:45–20:30** Configure the isolated hosted database, auth identities, private bucket and Vercel variables. Verify the database target before running prisma migrate deploy and the explicit demo seed once. Deploy the tested commit. Keep seeding out of automatic builds.
3. **20:30–21:30** Repeat the demo in clean browser sessions on the live URL. Check role switching, unauthorized access, private asset access, filters, refresh persistence, stale decisions and audit order. Test a linked asset and an uploaded file if supported.
4. **21:30–22:00** Fix blocking issues, redeploy and repeat affected checks. Leave an unclaimed flagged record and a changes-requested record ready for the evaluator.

**Exit check** — A fresh visitor can complete the workflow without setup. Record the tested URL, commit and any known limitations.

### Hours 22–24 | Package the evaluation

1. **22:00–22:40** Put the live URL, demo buttons, a two-minute walkthrough and screenshots of the queue and review workspace at the top of README.md. Include sample copy below.
2. **22:40–23:20** Document local installation, environment variables, account provisioning, migrations, seeding, test commands, role boundaries, the workflow table and the five-model design. Explain rule limitations, linked assets, shared demo accounts and the scope of audit protection.
3. **23:20–24:00** Follow the README from a clean checkout against a disposable database. Verify image paths, live links and both logins. Record tradeoffs and roadmap. Tag the tested commit after final fixes.

## Demo script

1. As Affiliate Marketer, create **Spring Rewards Email** for Credit Card / Email, launching tomorrow. Use a prepared synthetic asset. Enter “Guaranteed approval for Spring Rewards. 19.9% APR. Subject to credit approval.” Expect one risky-claim warning.
2. As Compliance Reviewer, filter to Credit Card and due soon. Claim the item, select “Guaranteed approval,” and request “Remove the promise of approval and invite the reader to apply.”
3. As the affiliate, submit v2 with “Apply for Spring Rewards. 19.9% APR. Subject to credit approval.” Expect no warnings under the demo rules.
4. As the reviewer, resume the item, complete the checklist and approve. Switch to v1 to show the original warning and comment. Show the timeline identifying who approved v2 and when.

## If the schedule slips

Protect the full two-role revision loop, access checks, audit writes, hosted QA and README. Cut notifications, metrics and visual extras first. If storage is blocked at hour 8, ship HTTPS links and disclose the limitation. If text selection is unstable at hour 13, use version-specific comments with a quoted excerpt. Document any cuts. Leave admin tools, database-managed policies, OCR, LLM analysis, automated escalations and external archival storage for future work.
