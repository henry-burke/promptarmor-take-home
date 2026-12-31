import { createHash } from "node:crypto";
import { z } from "zod";
import { cookies } from "next/headers";
import { db, requireRole } from "@/lib/server/access";
import { createClient } from "@/utils/supabase/server";
import { checkCopy, rulesetId } from "@/lib/review/rules";
import { fileType, limit, intake, revision } from "@/lib/review/intake";

import { editable, resubmit } from "@/lib/server/revision";
function fail(error: string, status = 400) {
  return Response.json({ error }, { status });
}
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (
    !origin ||
    !URL.canParse(origin) ||
    new URL(origin).protocol !== new URL(request.url).protocol ||
    new URL(origin).host !== request.headers.get("host")
  )
    return fail("Invalid origin.", 403);
  const user = await requireRole("SUBMITTER");
  const length = request.headers.get("content-length");
  if (!length || !/^\d+$/.test(length)) return fail("Request size required.", 411);
  if (Number(length) > limit + 128 * 1024)
    return fail("File exceeds 5 MB.", 413);
  const form = await request.formData().catch(() => null);
  if (
    !form ||
    new Set(form.keys()).size !== Array.from(form.keys()).length
  )
    return fail("Invalid form.");
  const schema = form.has("submissionId") ? revision : intake;
  const result = schema.safeParse(Object.fromEntries(form));
  if (!result.success) return fail(result.error.issues[0].message);
  const { assetUrl, targetUrl, copyText, ...fields } = result.data;
  const file = form.get("asset");
  const upload = file instanceof File && file.name ? file : null;
  const uploadId = form.get("uploadId");
  if (
    uploadId !== null &&
    (upload ||
      !z.uuid().safeParse(uploadId).success ||
      form.getAll("uploadId").length !== 1)
  )
    return fail("Invalid upload reference.");
  const hasFile = Boolean(upload || uploadId);
  const stale = () =>
    fail(
      "This version is no longer open for changes. Return to the campaign to view the latest version.",
      409,
    );
  if ("submissionId" in fields) {
    const prior = await db().submission.findFirst({
      where: editable(user.id, { ...fields, copyText, assetUrl, targetUrl }),
      select: { currentVersion: { select: { assetKey: true } } },
    });
    if (!prior) return stale();
    if (
      (fields.source === "keep" && !prior.currentVersion?.assetKey) ||
      hasFile !== (fields.source === "upload") ||
      Boolean(assetUrl) !== (fields.source === "link")
    )
      return fail("Select one valid creative asset.");
  } else if (hasFile === Boolean(assetUrl))
    return fail("Choose either an asset link or one file.");

  let bytes: Uint8Array | undefined;
  let assetKey: string | null = null;
  if (uploadId) {
    // Derive the owner path from the authenticated session, never from form data.
    assetKey = user.id + "/" + uploadId;
    const { data: blob, error } = await createClient(await cookies())
      .storage.from("campaign-assets")
      .download(assetKey);
    if (error || !blob)
      return fail("Could not verify your upload. Please retry.");
    const type = fileType(new Uint8Array(await blob.slice(0, 8).arrayBuffer()));
    if (!type || blob.type !== type || blob.size > limit)
      return fail("Choose a valid PNG, JPEG or PDF up to 5 MB.");
    bytes = new Uint8Array(await blob.arrayBuffer());
  } else if (upload) {
    if (!upload.size || upload.size > limit)
      return fail("Choose a non-empty file up to 5 MB.");
    bytes = new Uint8Array(await upload.arrayBuffer());
    const type = fileType(bytes);
    if (!type || type !== upload.type)
      return fail("Choose a valid PNG, JPEG or PDF.");
  }

  // Hash normalized fields and file content, never the random storage path.
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([fields, copyText, assetUrl, targetUrl]))
    .update(bytes ?? new Uint8Array())
    .digest("hex");
  async function replay(requestId: string) {
    const prior = await db().submission.findFirst({
      where: { requestId, submitterId: user.id },
      select: {
        id: true, archivedAt: true,
        versions: {
          where: { versionNumber: 1, events: { some: {
            action: "SUBMITTED", metadata: { path: ["fingerprint"], equals: fingerprint },
          } } },
          select: { id: true },
        },
      },
    });
    if (!prior) return null;
    if (prior.archivedAt || !prior.versions.length)
      return fail("An earlier submission was already saved. Check My submissions before starting a new one. Your latest edits were not saved.", 409);
    return Response.json({ id: prior.id });
  }
  if ("requestId" in fields) {
    const prior = await replay(fields.requestId);
    if (prior) return prior;
  }
  if (upload && bytes) {
    assetKey = user.id + "/" + crypto.randomUUID();
    const storage = createClient(await cookies()).storage.from(
      "campaign-assets",
    );
    const { error } = await storage.upload(assetKey, bytes, {
      contentType: upload.type,
      upsert: false,
    });
    if (error) return fail("Upload failed. Retry or use an HTTPS link.", 502);
  }
  if ("submissionId" in fields) {
    try {
      const saved = await resubmit(
        db(),
        user.id,
        { ...fields, copyText, assetUrl, targetUrl },
        assetKey,
      );
      return saved ? Response.json(saved, { status: 201 }) : stale();
    } catch {
      return fail(
        "Revision could not be saved. Retry or return to the campaign to check the latest version.",
        503,
      );
    }
  }

  const flags = checkCopy(fields.productLine, copyText);
  try {
    const saved = await db().$transaction(async (tx) => {
      const item = await tx.submission.create({
        data: { ...fields, submitterId: user.id },
      });
      const version = await tx.submissionVersion.create({
        data: {
          submissionId: item.id,
          authorId: user.id,
          versionNumber: 1,
          copyText,
          assetKey,
          assetUrl: assetUrl || null,
          targetUrl: targetUrl || null,
          precheckFlags: flags,
          rulesetId,
        },
      });
      await tx.submission.update({
        where: { id: item.id },
        data: { currentVersionId: version.id },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          submissionId: item.id,
          versionId: version.id,
          action: "SUBMITTED",
          metadata: { fingerprint, to: "PENDING", rulesetId, flags: flags.map((f) => f.id) },
        },
      });
      return { id: item.id };
    });
    return Response.json(saved, { status: 201 });
  } catch {
    const duplicate = await replay(fields.requestId);
    if (duplicate) return duplicate;
    console.error("Campaign creation failed", { requestId: fields.requestId });
    return fail("Could not save. Your inputs are still here. Please retry.", 503);
  }
}
