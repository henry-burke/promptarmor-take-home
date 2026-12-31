"use server";
import { digest } from "@/lib/server/scanner";
import { synthetic } from "@/lib/review/intake";
import { demoLogin } from "@/lib/server/demo-login";
import { throttleLogin } from "@/lib/server/sign-in";
import { allowed, demoOrg } from "@/lib/server/limits";
import { cookies, headers } from "next/headers";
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
  const email = process.env["DEMO_" + role + "_EMAIL"],
    password = process.env["DEMO_" + role + "_PASSWORD"];
  if (!email || !password) redirect("/login?error=config");
  let providerStatus = 0;
  const client = createClient(await cookies(), (status) => {
    providerStatus = status;
  });
  const requestId =
    (await headers())
      .get("x-vercel-id")
      ?.match(/^[a-zA-Z0-9:_-]{1,120}$/)?.[0] ?? crypto.randomUUID();
  const result = await demoLogin(async () => {
    providerStatus = 0;
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });
    // The SDK can discard the HTTP status on non-JSON error responses.
    return {
      data,
      error: error && {
        status: error.status || providerStatus,
        name: error.name,
        code: error.code,
      },
    };
  }, requestId);
  if ("failure" in result) redirect("/login?error=" + result.failure);
  if (
    !(await db().user.findFirst({
      where: { id: result.id, role, active: true, organizationId: demoOrg },
    }))
  ) {
    await client.auth.signOut({ scope: "local" });
    redirect("/login?error=access");
  }
  (await cookies()).set("cp-draft", crypto.randomUUID(), {
    httpOnly: true,
    sameSite: "lax",
    secure: !!process.env.VERCEL,
    path: "/",
  });
  redirect("/queue");
}
export async function logout() {
  const client = createClient(await cookies());
  const { error } = await client.auth.signOut({ scope: "local" });
  if (error) throw Error("Could not sign out. Please retry.");
  (await cookies()).delete("cp-draft");
  redirect("/login");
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
        (await createClient(await cookies())
          .storage.from("campaign-assets")
          .download(version.assetKey));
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
