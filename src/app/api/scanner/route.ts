import { createHmac, timingSafeEqual } from "node:crypto";
import {
  configFor,
  derive,
  endpoint,
  registered,
  register,
} from "@/lib/server/scanner-registry";
import { privateScan } from "@/lib/server/private-scanner";
import { digest, inspectUpload } from "@/lib/server/scanner";

export const maxDuration = 60;
export async function POST(req: Request) {
  if (!process.env.SCANNER_ACTIVATION)
    return new Response(null, { status: 404 });
  const expected = Buffer.from("Bearer " + derive("register"));
  const actual = Buffer.from(req.headers.get("authorization") || "");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return new Response(null, { status: 404 });
  try {
    const existing = await registered();
    if (req.headers.get("x-preflight") === "1")
      return Response.json({ active: !!existing });
    const { proof, ...body } = await req.json();
    const parsed = endpoint.safeParse(body);
    if (!parsed.success) return new Response(null, { status: 400 });
    const e = parsed.data;
    if (
      createHmac("sha256", derive("scanner"))
        .update(e.certificate)
        .digest("hex") !== proof
    )
      return new Response(null, { status: 403 });
    const cfg = configFor(e);
    if (existing && (existing.url !== cfg.url || existing.ca !== cfg.ca))
      return new Response(null, { status: 409 });
    const scan = (b: Buffer) =>
      privateScan(cfg.url, cfg.token, cfg.ca, b, cfg.servername);
    const clean = Buffer.from("Clearpath synthetic scan check");
    const test = Buffer.from(
      [
        "X5O!P%@AP[4",
        "\\PZX54(P^)7CC)7}$",
        "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*",
      ].join(""),
    );
    const result = await (await scan(clean)).json();
    if (
      result.clean !== true ||
      result.sha256 !== digest(clean) ||
      (await scan(test)).status !== 422
    )
      throw Error();
    if (!existing && !(await register(e)))
      return new Response(null, { status: 409 });
    if (
      (await inspectUpload(clean, true)) !== "clean" ||
      (await inspectUpload(test, false)) !== "rejected"
    )
      throw Error();
    return Response.json({ verified: true });
  } catch {
    return new Response(null, { status: 503 });
  }
}
