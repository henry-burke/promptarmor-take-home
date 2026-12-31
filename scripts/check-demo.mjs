import { browser, form } from "./session.mjs";
import assert from "node:assert/strict";

async function check(role) {
  const client = browser();
  const page = await client("/login");
  assert.equal(page.status, 200);
  assert.ok(
    !/organization sign-in|organization account|<input[^>]*type="(?:email|password)"/i.test(
      page.html,
    ),
    "Unexpected organization login in demo mode",
  );
  const data = form(page.html, role);
  data.set("role", role);
  assert.equal((await client("/login", data)).location, "/queue");
  const queue = await client("/queue");
  try {
    assert.equal(queue.status, 200);
    assert.ok(
      queue.html.includes(
        role === "SUBMITTER" ? "My submissions" : "Review queue",
      ),
    );
    const intake = await client("/submissions/new");
    if (role === "SUBMITTER") {
      assert.equal(intake.status, 200);
      assert.ok(intake.html.includes("Campaign intake"));
    } else {
      assert.ok(
        intake.status === 404 ||
          (intake.status === 200 &&
            intake.html.includes("NEXT_HTTP_ERROR_FALLBACK;404")),
      );
      assert.ok(!intake.html.includes("Campaign intake"));
    }
  } finally {
    assert.equal(
      (await client("/queue", form(queue.html, "Sign out"))).location,
      "/login",
    );
    assert.equal((await client("/queue")).location, "/login");
  }
  console.log(role, "passed");
}
for (const role of ["SUBMITTER", "REVIEWER"]) {
  try {
    await check(role);
  } catch (error) {
    console.error(role, "demo check failed", error.name);
    process.exitCode = 1;
  }
}
