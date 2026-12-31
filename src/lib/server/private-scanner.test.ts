import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createServer } from "node:https";
import { once } from "node:events";
import { expect, test } from "vitest";
import { privateScan } from "./private-scanner";

test("private endpoint requires the configured certificate and matching address", async () => {
  const dir = mkdtempSync(join(tmpdir(), "scanner-test-"));
  const path = join(dir, "key.pem");
  let key: Buffer, cert: string;
  try {
    cert = execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-keyout",
        path,
        "-days",
        "1",
        "-subj",
        "/CN=scanner.invalid",
        "-addext",
        "subjectAltName=IP:127.0.0.1",
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    key = readFileSync(path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  let requests = 0;
  const server = createServer({ key, cert }, (req, res) => {
    requests++;
    req.resume();
    res.end(
      JSON.stringify({ ok: req.headers.authorization === "Bearer test" }),
    );
  });
  server.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("No address");
    const url = "https://127.0.0.1:" + address.port;
    const bytes = Buffer.from("fictional");
    const result = await privateScan(url, "test", cert, bytes);
    expect(await result.json()).toEqual({ ok: true });
    await expect(privateScan(url, "test", "invalid", bytes)).rejects.toThrow();
    await expect(
      privateScan(url.replace("127.0.0.1", "localhost"), "test", cert, bytes),
    ).rejects.toThrow();
    expect(requests).toBe(1);
  } finally {
    server.close();
  }
});
