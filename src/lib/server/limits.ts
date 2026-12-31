import type { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";

export const demoOrg = "00000000-0000-4000-8000-000000000000";

// The database arbitrates concurrent attempts across all serverless instances.
export async function allowed(
  db: PrismaClient,
  action: string,
  actor: string,
  max: number,
) {
  const key = createHash("sha256")
    .update(action + ":" + actor)
    .digest("hex");
  const result = await db.$queryRaw<{ hits: number }[]>`
    INSERT INTO rate_windows AS r (key, started, hits) VALUES (${key}, now(), 1)
    ON CONFLICT (key) DO UPDATE SET
      hits = CASE WHEN r.started <= now()-interval '1 minute' THEN 1 ELSE r.hits+1 END,
      started = CASE WHEN r.started <= now()-interval '1 minute' THEN now() ELSE r.started END
    RETURNING hits`;
  if (result[0].hits === max + 1)
    console.warn(JSON.stringify({ event: "rate_limited", action }));
  return result[0].hits <= max;
}
