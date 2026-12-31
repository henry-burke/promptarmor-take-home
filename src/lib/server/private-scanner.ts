import { request } from "node:https";

// Trust only the scanner's provisioned certificate on this connection.
// Keep hostname verification enabled, even when the endpoint uses an IP.
export function privateScan(
  url: string,
  token: string,
  ca: string,
  bytes: Uint8Array,
  servername?: string,
) {
  return new Promise<Response>((resolve, reject) => {
    const req = request(
      url,
      {
        method: "POST",
        ca,
        servername,
        rejectUnauthorized: true,
        signal: AbortSignal.timeout(12000),
        headers: {
          authorization: "Bearer " + token,
          "content-type": "application/octet-stream",
          "content-length": bytes.byteLength,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("error", reject);
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 4096)
            return res.destroy(new Error("Oversized scan response"));
          chunks.push(chunk);
        });
        res.on("end", () => {
          const status = res.statusCode;
          if (status !== 200 && status !== 422)
            return reject(new Error("Scanner unavailable"));
          resolve(new Response(Buffer.concat(chunks), { status }));
        });
      },
    );
    req.on("error", reject);
    req.end(bytes);
  });
}
