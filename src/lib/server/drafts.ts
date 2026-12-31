import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { db, requireRole } from "./access";
import { demoOrg } from "./limits";

export const draftFields = z.object({
  title: z.string().max(140).optional(),
  productLine: z.string().max(50).optional(),
  channel: z.string().max(50).optional(),
  launchDate: z.string().max(40).optional(),
  copyText: z.string().max(20000),
  source: z.enum(["keep", "upload", "link"]),
  assetUrl: z.string().max(2048).optional(),
  targetUrl: z.string().max(2048).optional(),
  requestId: z.uuid(),
});
export type DraftFields = z.infer<typeof draftFields>;

export async function draftKey(version: string) {
  const user = await requireRole("SUBMITTER");
  if (version !== "new" && !z.guid().safeParse(version).success)
    throw Error("Invalid draft");
  const session =
    user.organizationId === demoOrg
      ? (await cookies()).get("cp-draft")?.value
      : "account";
  if (
    !session ||
    (user.organizationId === demoOrg && !z.uuid().safeParse(session).success)
  )
    return null;
  return { owner: user.id, scope: session + ":" + version };
}
export async function readDraft(version: string) {
  const key = await draftKey(version);
  if (!key) return;
  const [row] = await db().$queryRaw<
    { body: unknown }[]
  >`SELECT body FROM drafts WHERE owner=${key.owner}::uuid AND scope=${key.scope} AND updated>now()-interval '7 days'`;
  return draftFields.safeParse(row?.body).data;
}
export async function clearDraft(version: string, requestId: string) {
  const key = await draftKey(version);
  if (key)
    await db()
      .$executeRaw`DELETE FROM drafts WHERE owner=${key.owner}::uuid AND scope=${key.scope} AND body->>'requestId'=${requestId}`;
}
