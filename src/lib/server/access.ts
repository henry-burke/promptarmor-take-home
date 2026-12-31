import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { createClient } from "@/utils/supabase/server";
import { z } from "zod";
import { readFileSync } from "node:fs";

const globalDb = globalThis as typeof globalThis & { db?: PrismaClient };
function database() {
  const url = new URL(process.env.DATABASE_URL!);
  const hosted = url.hostname.endsWith(".pooler.supabase.com");
  if (hosted) url.searchParams.delete("sslmode");
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: url.href,
      max: process.env.VERCEL ? 2 : 4,
      idleTimeoutMillis: 5000,
      ...(hosted
        ? {
            ssl: {
              ca:
                process.env.SUPABASE_DB_CA ||
                readFileSync(".local/supabase.crt", "utf8"),
              rejectUnauthorized: true,
            },
          }
        : {}),
    }),
  });
}
export function db() {
  return (globalDb.db ??= database());
}

export const requireUser = cache(async () => {
  const auth = createClient(await cookies());
  const {
    data: { user },
  } = await auth.auth.getUser();
  if (!user) redirect("/login");
  const profile = await db().user.findUnique({
    where: { id: user.id },
    select: { id: true, name: true, role: true },
  });
  if (!profile || profile.role === "ADMIN") redirect("/login?error=access");
  return profile;
});
export async function requireRole(role: "SUBMITTER" | "REVIEWER") {
  const user = await requireUser();
  if (user.role !== role) notFound();
  return user;
}
async function scope() {
  const user = await requireUser();
  return {
    archivedAt: null,
    ...(user.role === "REVIEWER" ? {} : { submitterId: user.id }),
  };
}
export async function listVisibleSubmissions(
  where: import("@prisma/client").Prisma.SubmissionWhereInput,
) {
  return db().submission.findMany({
    where: { AND: [await scope(), where] },
    include: {
      submitter: true,
      assignee: true,
      currentVersion: { select: { precheckFlags: true } },
    },
    orderBy: [{ launchDate: "asc" }, { id: "asc" }],
  });
}
export async function getVisibleSubmission(id: string) {
  if (!z.guid().safeParse(id).success) notFound();
  const item = await db().submission.findFirst({
    where: { ...(await scope()), id },
    include: {
      versions: {
        orderBy: { versionNumber: "desc" },
        include: {
          comments: {
            orderBy: { createdAt: "asc" },
            include: { user: { select: { name: true } } },
          },
          events: { include: { actor: { select: { name: true } } } },
        },
      },
      submitter: true,
      assignee: true,
    },
  });
  if (!item) notFound();
  return item;
}
