import { checkCopy, rulesetId, checklist } from "../src/lib/review/rules";
import "dotenv/config";
import {
  PrismaClient,
  type ProductLine,
  type Channel,
  type Status,
} from "@prisma/client";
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
  status: Status;
  revision?: string;
  reason?: string;
  hours: number;
}[] = [
  {
    title: "First home prequalification",
    productLine: "MORTGAGE",
    channel: "AFFILIATE_LANDING_PAGE",
    copyText: "Explore your mortgage options with ClearPath.",
    status: "PENDING",
    hours: 24,
  },
  {
    title: "Spring Rewards Email",
    productLine: "CREDIT_CARD",
    channel: "EMAIL",
    copyText:
      "Guaranteed approval for Spring Rewards. 19.9% APR. Subject to credit approval.",
    status: "CHANGES_REQUESTED",
    reason: "Remove the promise of approval and invite readers to apply.",
    hours: 42,
  },
  {
    title: "Home improvement loan",
    productLine: "PERSONAL_LOAN",
    channel: "DISPLAY_AD",
    copyText: "Plan your renovation. 12% APR. Subject to credit approval.",
    status: "APPROVED",
    hours: 96,
  },
  {
    title: "Summer travel card",
    productLine: "CREDIT_CARD",
    channel: "PAID_SOCIAL",
    copyText: "Apply today for travel rewards. Subject to credit approval.",
    status: "PENDING",
    hours: 72,
  },

  {
    title: "Welcome home guide",
    productLine: "MORTGAGE",
    channel: "EMAIL",
    copyText:
      "Explore your options with our prequalification guide. NMLS #14203.",
    hours: 36,
    status: "IN_REVIEW",
  },
  {
    title: "Same day loan offer",
    productLine: "PERSONAL_LOAN",
    channel: "PAID_SOCIAL",
    copyText: "Instant cash with no conditions.",
    hours: 12,
    status: "REJECTED",
    reason: "The unconditional funding promise cannot be substantiated.",
  },
  {
    title: "Everyday cashback",
    productLine: "CREDIT_CARD",
    channel: "DISPLAY_AD",
    copyText:
      "Guaranteed approval for cashback. 18% APR. Subject to credit approval.",
    revision: "Apply for cashback. 18% APR. Subject to credit approval.",
    hours: 25,
    status: "PENDING",
    reason: "Remove the approval guarantee before resubmitting.",
  },
  {
    title: "Renovation financing guide",
    productLine: "PERSONAL_LOAN",
    channel: "AFFILIATE_LANDING_PAGE",
    copyText: "Compare project loans. 14% APR. Subject to credit approval.",
    hours: 108,
    status: "IN_REVIEW",
  },
  {
    title: "Moving day checklist",
    productLine: "MORTGAGE",
    channel: "DISPLAY_AD",
    copyText: "Risk-free prequalification. NMLS #14203.",
    hours: 84,
    status: "PENDING",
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
  await db.$transaction(
    async (tx) => {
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
        const { copyText, status, revision, reason, hours, ...fields } = item;
        const seedTime = Date.now();
        const at = (minutes: number) =>
          new Date(seedTime - (180 - minutes) * 60000);
        const versionId = uuid(20 + i);
        const ref = { submissionId, versionId };
        await tx.submission.create({
          data: {
            ...fields,
            id: submissionId,
            requestId: uuid(30 + i),
            submitterId: author,
            createdAt: at(0),
            launchDate: new Date(seedTime + hours * 3600000),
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
            rulesetId,
            precheckFlags: checkCopy(fields.productLine, copyText),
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
        const assigned = status !== "PENDING" || !!revision;
        let currentVersionId = versionId;
        if (assigned) {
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
            const quote = copyText.match(
              /^Guaranteed approval|^Instant cash/,
            )?.[0];
            const comment = await tx.comment.create({
              data: {
                ...ref,
                userId: reviewer,
                body: reason,
                ...(quote
                  ? { startOffset: 0, endOffset: quote.length, quote }
                  : {}),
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
          if (status !== "IN_REVIEW") {
            const labels = checklist(fields.productLine);
            await tx.auditLog.create({
              data: {
                ...ref,
                actorId: reviewer,
                action: "STATUS_CHANGED",
                metadata: {
                  from: "IN_REVIEW",
                  to: revision ? "CHANGES_REQUESTED" : status,
                  reason: reason ?? null,
                  labels,
                  rulesetId,
                  acknowledged: !!reason,
                  checklist: Object.fromEntries(
                    Object.keys(labels).map((k) => [k, status === "APPROVED"]),
                  ),
                },
                createdAt: at(30),
              },
            });
          }
          if (revision) {
            currentVersionId = uuid(40 + i);
            await tx.submissionVersion.create({
              data: {
                id: currentVersionId,
                submissionId,
                versionNumber: 2,
                authorId: author,
                copyText: revision,
                assetUrl: "https://example.com/revised",
                rulesetId,
                precheckFlags: checkCopy(fields.productLine, revision),
                createdAt: at(60),
              },
            });
            await tx.auditLog.create({
              data: {
                submissionId,
                versionId: currentVersionId,
                actorId: author,
                action: "VERSION_UPLOADED",
                metadata: {
                  from: "CHANGES_REQUESTED",
                  to: "PENDING",
                  previousVersionId: versionId,
                },
                createdAt: at(60),
              },
            });
          }
        }
        await tx.submission.update({
          where: { id: submissionId },
          data: {
            currentVersionId,
            status,
            assigneeId: assigned ? reviewer : null,
            updatedAt: at(
              revision ? 60 : !assigned ? 0 : status === "IN_REVIEW" ? 20 : 30,
            ),
          },
        });
      }
    },
    { timeout: 30000 },
  );
}
seed().finally(() => db.$disconnect());
