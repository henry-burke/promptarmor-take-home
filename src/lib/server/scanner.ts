import { privateScan } from "./private-scanner";
import { createHash } from "node:crypto";
export function digest(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

export async function inspectUpload(bytes: Uint8Array, demo: boolean) {
  let url = process.env.SCANNER_URL,
    token = process.env.SCANNER_TOKEN;
  let ca = process.env.SCANNER_CA,
    servername: string | undefined;
  if (!url && !token && !ca && process.env.SCANNER_ACTIVATION) {
    try {
      const { registered } = await import("./scanner-registry");
      const current = await registered();
      if (current) ({ url, token, ca, servername } = current);
    } catch {
      return "unavailable";
    }
  }
  if (!url && !token && !ca && demo) return "unscanned";
  if (!url || !token || !url.startsWith("https://")) return "unavailable";
  try {
    const response = ca
      ? await privateScan(url, token, ca, bytes, servername)
      : await fetch(url, {
          method: "POST",
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(12000),
          headers: {
            authorization: "Bearer " + token,
            "content-type": "application/octet-stream",
          },
          body: Buffer.from(bytes),
        });
    if (response.status === 422) return "rejected";
    if (!response.ok) return "unavailable";
    const result = await response.json();
    return result.clean === true && result.sha256 === digest(bytes)
      ? "clean"
      : "unavailable";
  } catch {
    return "unavailable";
  }
}
