"use server";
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
  const role = form.get("role");
  if (
    process.env.DEMO_ENABLED !== "true" ||
    (role !== "REVIEWER" && role !== "SUBMITTER")
  )
    redirect("/login?error=access");
  const email = process.env["DEMO_" + role + "_EMAIL"],
    password = process.env["DEMO_" + role + "_PASSWORD"];
  if (!email || !password) redirect("/login?error=config");
  const client = createClient(await cookies());
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data.user) redirect("/login?error=login");
  if (!(await db().user.findFirst({ where: { id: data.user.id, role } }))) {
    await client.auth.signOut({ scope: "local" });
    redirect("/login?error=access");
  }
  redirect("/queue");
}
export async function logout() {
  const client = createClient(await cookies());
  const { error } = await client.auth.signOut({ scope: "local" });
  if (error) throw Error("Could not sign out. Please retry.");
  redirect("/login");
}

export async function review(
  queue: string,
  snapshot: Snapshot,
  form: FormData,
) {
  if (typeof queue !== "string") notFound();
  const user = await requireUser();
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
      where: { id: expected.data.versionId, submissionId: expected.data.id,
        submission: { archivedAt: null, assigneeId: user.id, status: "IN_REVIEW" } },
      select: { assetKey: true, assetUrl: true },
    });
    if (version && !version.assetUrl) {
      const info = version.assetKey && await createClient(await cookies())
        .storage.from("campaign-assets").info(version.assetKey);
      if (!info || !info.data) redirect(withQueue(path, queue, { notice: "asset" }));
    }
  }
  const result = await runWorkflow(db(), user, expected.data, form);
  if (result === "forbidden") notFound();
  revalidatePath(path);
  revalidatePath("/queue");
  redirect(withQueue(path, queue, result === "ok" ? {} : { notice: result }));
}
