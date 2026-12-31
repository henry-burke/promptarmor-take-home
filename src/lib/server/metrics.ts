import { demoOrg } from "./limits";
import type { PrismaClient } from "@prisma/client";
import { mondayUTC } from "../review/calendar";
export { mondayUTC };
export function duration(ms: number | null) {
  if (ms === null) return "—";
  if (ms < 60000) return "<1 min";
  const minutes = Math.round(ms / 60000);
  if (minutes >= 1440)
    return (
      Math.floor(minutes / 1440) + "d " + (Math.floor(minutes / 60) % 24) + "h"
    );
  if (minutes < 60) return minutes + " min";
  return Math.floor(minutes / 60) + "h " + (minutes % 60) + "m";
}
type Summary = {
  total: number;
  open: number;
  flagged: number | null;
  approved: number;
  average: number | null;
};
export async function throughput(
  db: PrismaClient,
  now: Date,
  organizationId = demoOrg,
) {
  const started = performance.now();
  // Each submission contributes its current version and at most one closing event.
  const [summary] = await db.$queryRaw<Summary[]>`
 SELECT count(*)::int AS total,
 (count(*) FILTER (WHERE s.status IN ('PENDING','IN_REVIEW')))::int AS open,
 round(100.0 * count(*) FILTER (WHERE jsonb_array_length(v."precheckFlags")>0) / nullif(count(v.id),0))::int AS flagged,
 (count(*) FILTER (WHERE s.status='APPROVED' AND finish.at>=${mondayUTC(now)}))::int AS approved,
 avg(extract(epoch FROM finish.at-s."createdAt")*1000)::float8 AS average
 FROM submissions s JOIN users u ON s."submitterId"=u.id AND u."organizationId"=${organizationId}::uuid
 LEFT JOIN submission_versions v ON v.id=s."currentVersionId"
 LEFT JOIN LATERAL (
 SELECT min(a."createdAt") AS at FROM audit_logs a
 WHERE a."submissionId"=s.id AND a."versionId"=v.id AND a.action='STATUS_CHANGED'
 AND s.status IN ('APPROVED','REJECTED') AND a.metadata->>'to'=s.status::text
 ) finish ON true
 WHERE s."archivedAt" IS NULL`;
  if (performance.now() - started > 500)
    console.warn(
      JSON.stringify({
        event: "slow_metrics",
        ms: Math.round(performance.now() - started),
      }),
    );
  return summary;
}
