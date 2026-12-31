// Run next to clamd behind a private HTTPS reverse proxy, outside Next.js.
import { createServer } from "node:http";
import { connect } from "node:net";
import { createHash, timingSafeEqual } from "node:crypto";
const key = process.env.SCANNER_TOKEN;
if (!key || key.length < 32)
  throw Error("Set a random SCANNER_TOKEN of at least 32 characters");
const hash = (x) => createHash("sha256").update(x).digest();
function scan(bytes) {
  return new Promise((resolve, reject) => {
    const socket = connect(process.env.CLAMD_SOCKET || "/run/clamav/clamd.ctl");
    socket.setTimeout(10000, () => socket.destroy(Error("timeout")));
    socket.on("error", reject);
    let result = "";
    socket.on("data", (data) => {
      result += data.toString();
      if (result.length > 4096)
        return socket.destroy(Error("Invalid scanner response"));
      if (result.includes("\0")) {
        resolve(result.split("\0")[0]);
        socket.destroy();
      }
    });
    socket.on("close", () => reject(Error("Incomplete scanner response")));
    socket.write("zINSTREAM\0");
    const length = Buffer.alloc(4);
    length.writeUInt32BE(bytes.length);
    socket.write(length);
    socket.write(bytes);
    socket.write(Buffer.alloc(4));
  });
}
createServer(async (req, res) => {
  const send = (status, value = {}) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(value));
  };
  if (
    req.method !== "POST" ||
    !timingSafeEqual(
      hash(req.headers.authorization || ""),
      hash("Bearer " + key),
    )
  )
    return send(403);
  if (!(
    Number(req.headers["content-length"]) > 0 &&
    Number(req.headers["content-length"]) <= 5242880
  ))
    return send(413);
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    const result = await scan(bytes);
    if (result === "stream: OK")
      return send(200, { clean: true, sha256: hash(bytes).toString("hex") });
    send(result.endsWith(" FOUND") ? 422 : 503);
  } catch {
    send(503);
  }
}).listen(8787, "127.0.0.1");
