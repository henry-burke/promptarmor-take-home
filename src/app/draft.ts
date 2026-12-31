"use server";
import { db } from "@/lib/server/access";
import { draftKey, draftFields, clearDraft } from "@/lib/server/drafts";
import { allowed } from "@/lib/server/limits";

export async function saveDraft(version: string, fields: unknown) {
  const key = await draftKey(version);
  const value = draftFields.safeParse(fields);
  if (!key || !value.success || !(await allowed(db(), "draft", key.owner, 120)))
    return false;
  if (
    version !== "new" &&
    !(await db().submission.findFirst({
      where: {
        currentVersionId: version,
        archivedAt: null,
        status: "CHANGES_REQUESTED",
        submitterId: key.owner,
      },
      select: { id: true },
    }))
  )
    return false;
  await db()
    .$executeRaw`INSERT INTO drafts(owner,scope,body) VALUES (${key.owner}::uuid,${key.scope},${JSON.stringify(value.data)}::jsonb)
 ON CONFLICT(owner,scope) DO UPDATE SET body=excluded.body,updated=now()`;
  return true;
}
export async function discardDraft(version: string, requestId: string) {
  await clearDraft(version, requestId);
}
