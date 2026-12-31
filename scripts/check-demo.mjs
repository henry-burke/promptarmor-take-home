import { browser, form } from "./scripts/session.mjs";
import assert from "node:assert/strict";
for (const role of ["SUBMITTER", "REVIEWER"]) {
  const client = browser();
  const data = form((await client("/login")).html, role);
  data.set("role", role);
  assert.equal((await client("/login", data)).location, "/queue");
  const queue = await client("/queue");
  assert.equal(queue.status, 200);
  const intake = await client("/submissions/new");
  assert.equal(intake.html.includes("Campaign intake"), role === "SUBMITTER");
  assert.equal(
    (await client("/queue", form(queue.html, "Sign out"))).location,
    "/login",
  );
  assert.equal((await client("/queue")).location, "/login");
  console.log(role, "passed");
}
