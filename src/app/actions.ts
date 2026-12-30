"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { db, requireRole } from "@/lib/server/access";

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
export async function claim(id: string) {
  const user = await requireRole("REVIEWER");
  await db().$transaction(async (tx) => {
    const row = await tx.submission.findUnique({ where: { id } });
    if (!row?.currentVersionId) return;
    const result = await tx.submission.updateMany({
      where: {
        id,
        status: "PENDING",
        assigneeId: null,
        currentVersionId: row.currentVersionId,
      },
      data: { status: "IN_REVIEW", assigneeId: user.id },
    });
    if (result.count)
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          submissionId: id,
          versionId: row.currentVersionId,
          action: "STATUS_CHANGED",
          metadata: { from: "PENDING", to: "IN_REVIEW", assigneeId: user.id },
        },
      });
  });
  redirect("/submissions/" + id);
}
