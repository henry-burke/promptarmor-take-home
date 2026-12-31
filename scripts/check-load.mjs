// Local only. Read traffic against an isolated, seeded production build.
import assert from "node:assert/strict";
import { browser, form } from "./session.mjs";
assert.match(process.env.TEST_ORIGIN ?? "", /^http:\/\/127\.0\.0\.1:\d+$/);
const b = browser(),
  login = form((await b("/login")).html, "REVIEWER");
login.set("role", "REVIEWER");
assert.equal((await b("/login", login)).location, "/queue");
const durations = [];
const routes = [
  "/queue",
  "/queue?status=ALL",
  "/queue?status=ALL&metric=flagged",
  "/queue?status=ALL&metric=closed",
  "/queue?status=APPROVED&metric=week",
];
await Promise.all(
  Array.from({ length: 10 }, async (_, i) => {
    for (let j = 0; j < 10; j++) {
      const start = performance.now();
      const r = await b(routes[(i + j) % routes.length]);
      assert.equal(r.status, 200);
      assert.ok(
        r.html.includes("Review queue") &&
          r.html.includes("Search titles") &&
          !r.html.includes("NEXT_HTTP_ERROR_FALLBACK"),
      );
      durations.push(performance.now() - start);
    }
  }),
);
durations.sort((a, b) => a - b);
console.log({
  requests: durations.length,
  concurrency: 10,
  p50: Math.round(durations[49]),
  p95: Math.round(durations[94]),
  max: Math.round(durations[99]),
});
