import type { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { demoOrg } from "./limits";
import { z } from "zod";

export const sessionCookie = process.env.VERCEL ? "__Host-cp-demo" : "cp-demo";
export const demoEnabled = () => process.env.DEMO_ENABLED === "true";
export function identity(role: string) {
  if (!demoEnabled() || (role !== "REVIEWER" && role !== "SUBMITTER"))
    return null;
  const id = process.env["DEMO_" + role + "_ID"];
  const email = process.env["DEMO_" + role + "_EMAIL"]?.toLowerCase();
  if (!id || !z.guid().safeParse(id).success || !email) return null;
  return { id, email, role, organizationId: demoOrg, active: true } as const;
}

function hash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function revoke(db: PrismaClient, token?: string) {
  if (token)
    await db.$executeRaw`DELETE FROM demo_sessions WHERE digest=${hash(token)}`;
}

export async function issue(db: PrismaClient, role: string, old?: string) {
  const user = identity(role);
  if (!user) return null;
  const token = randomBytes(32).toString("hex");
  return db.$transaction(async (tx) => {
    if (old)
      await tx.$executeRaw`DELETE FROM demo_sessions WHERE digest=${hash(old)}`;
    await tx.$executeRaw`DELETE FROM demo_sessions WHERE expires<=now()`;
    const rows = await tx.$executeRaw`INSERT INTO demo_sessions(digest,profile)
    SELECT ${hash(token)},id FROM users WHERE id=${user.id}::uuid AND lower(email)=${user.email}
    AND role::text=${role} AND public.demo_eligible(id)`;
    return rows === 1 ? token : null;
  });
}

export async function resolveDemo(db: PrismaClient, token?: string) {
  if (!demoEnabled() || !token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const [row] = await db.$queryRaw<
    { id: string; email: string; role: string; draft: string }[]
  >`
 SELECT u.id,lower(u.email) AS email,u.role::text AS role,s.draft
 FROM demo_sessions s JOIN users u ON s.profile=u.id
 WHERE s.digest=${hash(token)} AND s.expires>now() AND public.demo_eligible(u.id)`;
  if (!row) return null;
  const expected = identity(row.role);
  if (!expected || row.id !== expected.id || row.email !== expected.email)
    return null;
  return { ...expected, draft: row.draft };
}
