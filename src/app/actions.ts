"use server";
import { digest } from "@/lib/server/scanner";
import { synthetic } from "@/lib/review/intake";
import {
  issue,
  revoke,
  sessionCookie,
  demoEnabled,
} from "@/lib/server/demo-session";
import { assetStorage } from "@/lib/server/asset-storage";
import { throttleLogin } from "@/lib/server/sign-in";
import { allowed, demoOrg } from "@/lib/server/limits";
import { cookies } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { db, requireUser } from "@/lib/server/access";
import { revalidatePath } from "next/cache";
import { runWorkflow, type Snapshot } from "@/lib/server/workflow";
import { z } from "zod";
import { withQueue } from "@/lib/review/navigation";
import { Status } from "@prisma/client";

export async function login(form: FormData) {
  await throttleLogin();
  const role = form.get("role");
  if (
    process.env.DEMO_ENABLED !== "true" ||
    (role !== "REVIEWER" && role !== "SUBMITTER")
  )
    redirect("/login?error=access");
  const jar = await cookies();
  const token = await issue(db(), role, jar.get(sessionCookie)?.value);
  if (!token) redirect("/login?error=access");
  jar.set(sessionCookie, token, {
    httpOnly: true,
    secure: !!process.env.VERCEL,
    sameSite: "lax",
    path: "/",
    maxAge: 7200,
  });
  redirect("/queue");
}
export async function logout() {
  const jar = await cookies();
  if (demoEnabled()) {
    await revoke(db(), jar.get(sessionCookie)?.value);
    jar.set(sessionCookie, "", {
      maxAge: 0,
      secure: !!process.env.VERCEL,
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
  } else {
    const { error } = await createClient(jar).auth.signOut({ scope: "local" });
    if (error) throw Error("Could not sign out. Please retry.");
  }
  jar.delete("cp-draft");
  redirect("/login");
}

export async function prepareDemoUpload() {
  const user = await requireUser();
  if (
    user.organizationId !== demoOrg ||
    user.role !== "SUBMITTER" ||
    !(await allowed(db(), "upload", user.id, 30))
  )
    return null;
  const storage = await assetStorage(user);
  if (!storage) return null;
  const uploadId = crypto.randomUUID();
  const path = user.id + "/" + uploadId;
  const { data } = await storage.createSignedUploadUrl(path, { upsert: false });
  return data ? { path, uploadId, token: data.token } : null;
}

export async function review(
  queue: string,
  snapshot: Snapshot,
  form: FormData,
) {
  if (typeof queue !== "string") notFound();
  const user = await requireUser();
  if (!(await allowed(db(), "review", user.id, 90))) redirect("/queue?limit=1");
  const expected = z
    .object({
      id: z.guid(),
      versionId: z.guid(),
      status: z.enum(Status),
      assigneeId: z.guid().nullable(),
    })
    .safeParse(snapshot);
  if (!expected.success) notFound();
  const path = "/submissions/" + expected.data.id;
  if (user.role === "REVIEWER" && form.get("intent") === "APPROVED") {
    const version = await db().submissionVersion.findFirst({
      where: {
        id: expected.data.versionId,
        submissionId: expected.data.id,
        submission: {
          submitter: { organizationId: user.organizationId },
          archivedAt: null,
          assigneeId: user.id,
          status: "IN_REVIEW",
        },
      },
      select: {
        assetKey: true,
        assetUrl: true,
        assetDigest: true,
        scanStatus: true,
      },
    });
    if (
      version &&
      (user.organizationId !== demoOrg || !synthetic(version.assetUrl ?? ""))
    ) {
      const file =
        version.assetKey &&
        (await (await assetStorage(user))?.download(version.assetKey));
      if (
        !file ||
        !file.data ||
        (user.organizationId !== demoOrg && version.scanStatus !== "clean") ||
        digest(new Uint8Array(await file.data.arrayBuffer())) !==
          version.assetDigest
      )
        redirect(withQueue(path, queue, { notice: "asset" }));
    }
  }
  const result = await runWorkflow(db(), user, expected.data, form);
  if (result === "forbidden") notFound();
  revalidatePath(path);
  revalidatePath("/queue");
  redirect(withQueue(path, queue, result === "ok" ? {} : { notice: result }));
}
