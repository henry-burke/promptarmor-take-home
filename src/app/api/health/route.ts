import { db } from "@/lib/server/access";
import { timingSafeEqual, createHash } from "node:crypto";
const hash = (s: string) => createHash("sha256").update(s).digest();
export async function GET(request: Request) {
  const token = process.env.MONITOR_TOKEN;
  if (
    !token ||
    !timingSafeEqual(
      hash("Bearer " + token),
      hash(request.headers.get("authorization") ?? ""),
    )
  )
    return new Response(null, { status: 404 });
  const start = performance.now();
  const headers = { "Cache-Control": "no-store" };
  try {
    await db().$queryRaw`SELECT 1 FROM organizations LIMIT 1`;
    return Response.json(
      { ok: true, dbMs: Math.round(performance.now() - start) },
      { headers },
    );
  } catch {
    console.error('{"event":"db_unavailable"}');
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
