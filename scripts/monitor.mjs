const origin = new URL(process.env.MONITOR_ORIGIN);
if (origin.protocol !== "https:" && origin.hostname !== "127.0.0.1")
  throw Error("HTTPS required");
if (!process.env.MONITOR_TOKEN) throw Error("Missing MONITOR_TOKEN");
const start = performance.now();
const response = await fetch(new URL("/api/health", origin), {
  headers: { authorization: "Bearer " + process.env.MONITOR_TOKEN },
  redirect: "error",
  signal: AbortSignal.timeout(8000),
});
if (!response.ok) throw Error("Probe failed: " + response.status);
const { ok, dbMs } = await response.json();
console.log({ ok, dbMs, elapsed: Math.round(performance.now() - start) });
if (!ok || dbMs > 2000) process.exitCode = 1;
