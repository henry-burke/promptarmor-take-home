import "server-only";
import { demoOrg } from "./limits";
import { pageSize } from "../review/queue";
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
      connectionTimeoutMillis: 5000,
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
    select: {
      id: true,
      name: true,
      role: true,
      active: true,
      organizationId: true,
      organization: { select: { name: true } },
    },
  });
  if (!profile?.active) redirect("/login?error=access");
  if (profile.organizationId === demoOrg) {
    if (
      process.env.DEMO_ENABLED !== "true" ||
      profile.role === "ADMIN" ||
      user.email?.toLowerCase() !==
        process.env["DEMO_" + profile.role + "_EMAIL"]?.toLowerCase() ||
      !user.email
    )
      redirect("/login?error=access");
  } else {
    const { data } = await auth.auth.mfa.getAuthenticatorAssuranceLevel();
    if (data?.currentLevel !== "aal2") redirect("/verify");
  }
  return profile;
});
export async function requireRole(role: "SUBMITTER" | "REVIEWER") {
  const user = await requireUser();
  if (user.role !== role) notFound();
  return user;
}
export async function scope() {
  const user = await requireUser();
  return {
    archivedAt: null,
    submitter: { organizationId: user.organizationId },
    ...(user.role === "SUBMITTER" ? { submitterId: user.id } : {}),
  };
}
export async function listVisibleSubmissions(
  where: import("@prisma/client").Prisma.SubmissionWhereInput,
  page: number,
) {
  return db().submission.findMany({
    where: { AND: [await scope(), where] },
    skip: (page - 1) * pageSize,
    take: pageSize + 1,
    select: {
      id: true,
      title: true,
      status: true,
      launchDate: true,
      channel: true,
      productLine: true,
      submitter: { select: { name: true } },
      assignee: { select: { name: true } },
      currentVersion: { select: { precheckFlags: true } },
    },
    orderBy: [{ launchDate: "asc" }, { id: "asc" }],
  });
}
export async function getRevisionDetails(id: string) {
  if (!z.guid().safeParse(id).success) notFound();
  const item = await db().submission.findFirst({
    where: { ...(await scope()), id },
    select: {
      id: true,
      title: true,
      status: true,
      submitterId: true,
      channel: true,
      productLine: true,
      launchDate: true,
      currentVersion: {
        select: {
          id: true,
          versionNumber: true,
          copyText: true,
          assetUrl: true,
          targetUrl: true,
          comments: {
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            select: { userId: true, id: true, quote: true, body: true },
          },
          events: {
            where: { action: "STATUS_CHANGED" },
            select: { action: true, metadata: true },
          },
        },
      },
    },
  });
  if (!item?.currentVersion) notFound();
  return { ...item, selected: item.currentVersion };
}

export async function getVisibleSubmission(id: string, selected?: string) {
  if (!z.guid().safeParse(id).success) notFound();
  const where = { ...(await scope()), id };
  const item = await db().submission.findFirst({
    where,
    include: {
      versions: {
        orderBy: { versionNumber: "desc" },
        include: {
          events: { include: { actor: { select: { name: true } } } },
        },
      },
      submitter: { select: { name: true } },
      assignee: { select: { name: true } },
    },
  });
  if (!item) notFound();
  const version = item.versions.find((v) =>
    selected
      ? String(v.versionNumber) === selected
      : v.id === item.currentVersionId,
  );
  if (!version) notFound();
  const comments = await db().comment.findMany({
    where: { versionId: version.id },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { user: { select: { name: true } } },
  });
  return { ...item, selected: { ...version, comments } };
}
