import { createHmac, X509Certificate } from "node:crypto";
import { db } from "./access";
import { z } from "zod";

export const endpoint = z
  .object({
    ip: z.ipv4(),
    certificate: z
      .string()
      .max(4096)
      .regex(
        /^-----BEGIN CERTIFICATE-----\n[A-Za-z0-9+/=\n]+-----END CERTIFICATE-----\n?$/,
      ),
  })
  .strict();
type Endpoint = z.infer<typeof endpoint>;
export function derive(label: string) {
  const key = process.env.SCANNER_ACTIVATION;
  if (!key || key.length !== 64) throw Error("Missing registration key");
  return createHmac("sha256", key).update(label).digest("hex");
}
function sign({ ip, certificate }: Endpoint) {
  return derive("endpoint:" + ip + ":" + certificate);
}
export function configFor(e: Endpoint) {
  const cert = new X509Certificate(e.certificate);
  if (!cert.checkHost("scanner.invalid") || !cert.verify(cert.publicKey))
    throw Error("Invalid certificate");
  return {
    url: "https://" + e.ip + "/scan",
    token: derive("scanner"),
    ca: e.certificate,
    servername: "scanner.invalid",
  };
}
export async function registered() {
  const [row] = await db().$queryRaw<
    (Endpoint & { signature: string })[]
  >`SELECT ip, certificate, signature FROM scanner_endpoint`;
  if (!row) return null;
  if (row.signature !== sign(row)) throw Error("Invalid registration");
  return configFor(row);
}
export async function register(e: Endpoint) {
  return db()
    .$executeRaw`INSERT INTO scanner_endpoint(ip,certificate,signature) VALUES (${e.ip},${e.certificate},${sign(e)}) ON CONFLICT DO NOTHING`;
}
