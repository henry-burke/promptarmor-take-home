import "dotenv/config";
import { PrismaClient, type ProductLine, type Channel } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL }),
});
const uuid = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const owner = process.env.DEMO_SUBMITTER_ID || uuid(1);
const reviewer = process.env.DEMO_REVIEWER_ID || uuid(2);
const cases: {
  title: string;
  productLine: ProductLine;
  channel: Channel;
  copyText: string;
  warning?: string;
  reason?: string;
  hours: number;
}[] = [
  {
    title: "First home prequalification",
    productLine: "MORTGAGE",
    channel: "AFFILIATE_LANDING_PAGE",
    copyText: "Explore your mortgage options with ClearPath.",
    warning: "missing-nmls",
    hours: 24,
  },
  {
    title: "Spring Rewards Email",
    productLine: "CREDIT_CARD",
    channel: "EMAIL",
    copyText:
      "Guaranteed approval for Spring Rewards. 19.9% APR. Subject to credit approval.",
    warning: "risky-guaranteed-approval",
    reason: "Remove the promise of approval and invite readers to apply.",
    hours: 42,
  },
  {
    title: "Home improvement loan",
    productLine: "PERSONAL_LOAN",
    channel: "DISPLAY_AD",
    copyText: "Plan your renovation. 12% APR. Subject to credit approval.",
    hours: 96,
  },
  {
    title: "Summer travel card",
    productLine: "CREDIT_CARD",
    channel: "PAID_SOCIAL",
    copyText: "Apply today for travel rewards. Subject to credit approval.",
    warning: "missing-apr",
    hours: 72,
  },
];

async function seed() {
  if (!process.env.DIRECT_URL) throw Error("Set DIRECT_URL before seeding");
  if (
    new URL(process.env.DIRECT_URL).hostname !== "127.0.0.1" &&
    (!process.env.DEMO_SUBMITTER_ID || !process.env.DEMO_REVIEWER_ID) &&
    !(
      process.env.SEED_FIXTURES_ONLY === "true" &&
      !process.env.DEMO_SUBMITTER_ID &&
      !process.env.DEMO_REVIEWER_ID
    )
  ) {
    throw Error("Provide both Supabase Auth user IDs for hosted seeding");
  }
  await db.$transaction(async (tx) => {
    await tx.user.createMany({
      skipDuplicates: true,
      data: [
        {
          id: uuid(3),
          role: "SUBMITTER",
          name: "Sam Rivera",
          email: "sam@example.com",
        },
        {
          id: owner,
          email: process.env.DEMO_SUBMITTER_EMAIL || "affiliate@example.com",
          name: "Maya Chen",
          role: "SUBMITTER",
        },
        {
          id: reviewer,
          email: process.env.DEMO_REVIEWER_EMAIL || "reviewer@example.com",
          name: "Jordan Ellis",
          role: "REVIEWER",
        },
      ],
    });
    for (const [i, item] of cases.entries()) {
      const author = i === 3 ? uuid(3) : owner;
      const submissionId = uuid(10 + i);
      if (await tx.submission.findUnique({ where: { id: submissionId } }))
        continue;
      const { copyText, warning, reason, hours, ...fields } = item;
      const at = (minutes: number) =>
        new Date(Date.now() - (180 - minutes) * 60000);
      const versionId = uuid(20 + i);
      const ref = { submissionId, versionId };
      await tx.submission.create({
        data: {
          ...fields,
          id: submissionId,
          requestId: uuid(30 + i),
          submitterId: author,
          createdAt: at(0),
          launchDate: new Date(Date.now() + hours * 3600000),
        },
      });
      await tx.submissionVersion.create({
        data: {
          id: versionId,
          submissionId,
          authorId: author,
          versionNumber: 1,
          copyText,
          assetUrl: "https://example.com/",
          rulesetId: "fixture-v1",
          precheckFlags: warning
            ? [
                {
                  id: warning,
                  severity: "warning",
                  message:
                    reason ||
                    (warning === "missing-apr"
                      ? "Include the APR."
                      : "Add the NMLS identifier."),
                },
              ]
            : [],
          createdAt: at(0),
        },
      });
      await tx.auditLog.create({
        data: {
          ...ref,
          actorId: author,
          action: "SUBMITTED",
          metadata: { to: "PENDING" },
          createdAt: at(0),
        },
      });
      const status = reason ? "CHANGES_REQUESTED" : "APPROVED";
      if (!warning || reason) {
        await tx.auditLog.create({
          data: {
            ...ref,
            actorId: reviewer,
            action: "STATUS_CHANGED",
            metadata: {
              from: "PENDING",
              to: "IN_REVIEW",
              assigneeId: reviewer,
            },
            createdAt: at(20),
          },
        });
        if (reason) {
          const comment = await tx.comment.create({
            data: {
              ...ref,
              userId: reviewer,
              body: reason,
              startOffset: 0,
              endOffset: 19,
              quote: "Guaranteed approval",
              createdAt: at(25),
            },
          });
          await tx.auditLog.create({
            data: {
              ...ref,
              actorId: reviewer,
              action: "COMMENTED",
              metadata: { commentId: comment.id },
              createdAt: at(25),
            },
          });
        }
        await tx.auditLog.create({
          data: {
            ...ref,
            actorId: reviewer,
            action: "STATUS_CHANGED",
            metadata: {
              from: "IN_REVIEW",
              to: status,
              reason: reason ?? null,
              checklist: { apr: true, creditApproval: true, claims: !reason },
            },
            createdAt: at(30),
          },
        });
      }
      await tx.submission.update({
        where: { id: submissionId },
        data: {
          currentVersionId: versionId,
          ...(warning && !reason
            ? { updatedAt: at(0) }
            : { status, assigneeId: reviewer, updatedAt: at(30) }),
        },
      });
    }
  });
}
seed().finally(() => db.$disconnect());
