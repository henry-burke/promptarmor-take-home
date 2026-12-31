import type { PrismaClient } from "@prisma/client";
import type { Revision } from "../review/intake";
import { checkCopy, rulesetId } from "../review/rules";

export function editable(
  userId: string,
  input: Omit<Revision, "sourceUrl"> & { sourceUrl?: string },
) {
  return {
    id: input.submissionId,
    archivedAt: null,
    submitterId: userId,
    currentVersionId: input.previousVersionId,
    status: "CHANGES_REQUESTED" as const,
  };
}

export async function resubmit(
  client: PrismaClient,
  userId: string,
  input: Omit<Revision, "sourceUrl"> & { sourceUrl?: string },
  uploadKey: string | null,
  evidence?: { assetDigest: string | null; scanStatus: string | null },
) {
  const where = editable(userId, input);
  return client.$transaction(async (tx) => {
    // Claim this exact revision before appending. A parallel retry will match zero rows.
    const locked = await tx.submission.updateMany({
      where,
      data: { status: "PENDING" },
    });
    if (locked.count !== 1) return null;
    const item = await tx.submission.findUniqueOrThrow({
      where: { id: input.submissionId },
      include: { currentVersion: true },
    });
    const previous = item.currentVersion!;
    const flags = checkCopy(item.productLine, input.copyText);
    const version = await tx.submissionVersion.create({
      data: {
        submissionId: item.id,
        authorId: userId,
        versionNumber: previous.versionNumber + 1,
        copyText: input.copyText,
        targetUrl: input.targetUrl || null,
        assetUrl: input.source === "link" ? input.assetUrl : null,
        assetKey: input.source === "keep" ? previous.assetKey : uploadKey,
        assetDigest:
          input.source === "keep"
            ? previous.assetDigest
            : evidence?.assetDigest,
        scanStatus:
          input.source === "keep" ? previous.scanStatus : evidence?.scanStatus,
        sourceUrl:
          input.source === "keep"
            ? previous.sourceUrl
            : input.sourceUrl || null,
        rulesetId,
        precheckFlags: flags,
      },
    });
    await tx.submission.update({
      where: { id: item.id },
      data: { currentVersionId: version.id },
    });
    await tx.auditLog.create({
      data: {
        submissionId: item.id,
        actorId: userId,
        versionId: version.id,
        action: "VERSION_UPLOADED",
        metadata: {
          from: "CHANGES_REQUESTED",
          to: "PENDING",
          previousVersionId: previous.id,
          assigneeId: item.assigneeId,
          rulesetId,
          flags: flags.map((f) => f.id),
        },
      },
    });
    return { id: item.id };
  });
}
