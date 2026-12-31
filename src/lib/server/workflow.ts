import type { PrismaClient, Role, Status, Prisma } from "@prisma/client";
import { z } from "zod";
import { checklist, type Flag } from "../review/rules";

export type Snapshot = {
  id: string;
  versionId: string;
  status: Status;
  assigneeId: string | null;
};
const uuid = z.guid();
const input = z.object({
  intent: z.enum([
    "claim",
    "assign",
    "release",
    "comment",
    "APPROVED",
    "REJECTED",
    "CHANGES_REQUESTED",
  ]),
  reviewer: uuid.optional(),
  body: z.string().trim().min(1).max(3000).optional(),
  parentId: uuid.optional(),
  quote: z.string().min(1).max(20000).optional(),
  start: z.coerce.number().int().nonnegative().optional(),
  end: z.coerce.number().int().positive().optional(),
  reason: z.string().trim().max(2000).default(""),
  ack: z.literal("yes").optional(),
});
export async function runWorkflow(
  client: PrismaClient,
  user: { id: string; role: Role; organizationId: string },
  expected: Snapshot,
  form: FormData,
) {
  if (form.getAll("intent").length !== 1) return "invalid";
  const parsed = input.safeParse(Object.fromEntries(form));
  if (!parsed.success) return "invalid";
  const data = parsed.data;
  const { id, versionId, status, assigneeId } = expected;
  const reviewer = user.role === "REVIEWER";
  const admin = user.role === "ADMIN";
  if (admin && !["release", "assign"].includes(data.intent)) return "forbidden";
  if (
    !admin &&
    !reviewer &&
    (user.role !== "SUBMITTER" || data.intent !== "comment")
  )
    return "forbidden";
  return client.$transaction(async (tx) => {
    const row = await tx.submission.findFirst({
      where: {
        id,
        archivedAt: null,
        submitter: { organizationId: user.organizationId },
        ...(user.role === "SUBMITTER" ? { submitterId: user.id } : {}),
      },
      include: { currentVersion: true },
    });
    if (!row) return "forbidden";
    const version = row.currentVersion;
    if (
      !version ||
      version.id !== versionId ||
      row.status !== status ||
      row.assigneeId !== assigneeId ||
      status === "APPROVED" ||
      status === "REJECTED"
    )
      return "stale";
    const ref = { submissionId: id, versionId };
    const match = {
      id,
      archivedAt: null,
      status,
      assigneeId,
      currentVersionId: versionId,
    };
    const log = async (
      action: "COMMENTED" | "ASSIGNED" | "STATUS_CHANGED",
      metadata: Prisma.InputJsonObject,
    ) => {
      await tx.auditLog.create({
        data: { ...ref, actorId: user.id, action, metadata },
      });
    };
    if (data.intent === "comment") {
      const { body, parentId, start, end, quote } = data;
      if (!body) return "invalid";
      if (
        parentId &&
        !(await tx.comment.findFirst({
          where: { ...ref, id: parentId, parentId: null },
        }))
      )
        return "invalid";
      if (start !== undefined || end !== undefined || quote !== undefined) {
        if (
          parentId ||
          start === undefined ||
          end === undefined ||
          !quote?.trim() ||
          end > version.copyText.length ||
          start >= end ||
          version.copyText.slice(start, end) !== quote
        )
          return "invalid";
      }
      // Serialize comments against closing decisions on the same submission.
      const locked = await tx.submission.updateMany({
        where: match,
        data: { status },
      });
      if (locked.count !== 1) return "stale";
      const comment = await tx.comment.create({
        data: {
          ...ref,
          userId: user.id,
          body,
          parentId,
          startOffset: start,
          endOffset: end,
          quote,
        },
      });
      await log("COMMENTED", {
        commentId: comment.id,
        parentId: parentId ?? null,
      });
      return "ok";
    }
    let next: Status = status,
      assigned = assigneeId;
    let evidence: Prisma.InputJsonObject = {};
    if (admin) {
      if (!data.reason || !["PENDING", "IN_REVIEW"].includes(status))
        return "invalid";
      if (data.intent === "release") {
        if (!assigned) return "invalid";
        assigned = null;
        next = "PENDING";
      } else {
        if (
          !data.reviewer ||
          data.reviewer === assigned ||
          !(await tx.user.findFirst({
            where: {
              id: data.reviewer,
              active: true,
              role: "REVIEWER",
              organizationId: user.organizationId,
            },
          }))
        )
          return "invalid";
        assigned = data.reviewer;
      }
      evidence = { reason: data.reason, override: true };
    } else if (data.intent === "release") return "forbidden";
    else if (data.intent === "claim") {
      if (status !== "PENDING" || (assigned && assigned !== user.id))
        return "forbidden";
      next = "IN_REVIEW";
      assigned = user.id;
    } else {
      if (status !== "IN_REVIEW" || assigned !== user.id) return "forbidden";
      if (data.intent === "assign") {
        if (
          !data.reviewer ||
          data.reviewer === assigned ||
          !(await tx.user.findFirst({
            where: {
              id: data.reviewer,
              role: "REVIEWER",
              active: true,
              organizationId: user.organizationId,
            },
          }))
        )
          return "invalid";
        assigned = data.reviewer;
      } else {
        const policy = checklist(row.productLine);
        const checks = Object.fromEntries(
          Object.keys(policy).map((key) => [
            key,
            form.get("check-" + key) === "yes",
          ]),
        );
        const acknowledged = data.ack === "yes";
        const flags = (version.precheckFlags ?? []) as Flag[];
        const highSeverityRuleIds = flags
          .filter((f) => f.severity === "high")
          .map((f) => f.id);
        if (data.intent === "APPROVED") {
          if (!Object.values(checks).every(Boolean)) return "checklist";
          if (flags.length && !acknowledged) return "flags";
          if (highSeverityRuleIds.length && !data.reason) return "rationale";
        } else if (!data.reason) return "reason";
        next = data.intent;
        evidence = {
          assetDigest: version.assetDigest,
          checklist: checks,
          acknowledged,
          reason: data.reason || null,
          rulesetId: version.rulesetId,
          highSeverityRuleIds,
          labels: policy,
        };
      }
    }
    const changed = await tx.submission.updateMany({
      where: match,
      data: { status: next, assigneeId: assigned },
    });
    if (changed.count !== 1) return "stale";
    await log(
      admin || data.intent === "assign" ? "ASSIGNED" : "STATUS_CHANGED",
      {
        from: status,
        to: next,
        previousAssigneeId: assigneeId,
        assigneeId: assigned,
        ...evidence,
      },
    );
    return "ok";
  });
}
