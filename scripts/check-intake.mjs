// Opt-in smoke test. Creates two synthetic campaigns in the configured demo.
import assert from "node:assert/strict";
import { browser, form } from "./session.mjs";
if (
  process.env.TEST_ORIGIN &&
  new URL(process.env.TEST_ORIGIN).hostname ===
    "promptarmor-take-home.vercel.app"
)
  throw Error(
    "Use a disposable QA environment. This test creates campaigns and uploads.",
  );
const owner = browser(),
  reviewer = browser();
for (const [client, role] of [
  [owner, "SUBMITTER"],
  [reviewer, "REVIEWER"],
]) {
  const login = form((await client("/login")).html, role);
  login.set("role", role);
  assert.equal((await client("/login", login)).location, "/queue");
}
const samples = [
  ["10", "Affiliate Landing Page", "home"],
  ["11", "Email", "card"],
  ["12", "Display Ad", "wallet"],
  ["13", "Paid Social", "card"],
];
for (const [suffix, channel, art] of samples) {
  const page = await reviewer(
    "/submissions/00000000-0000-4000-8000-0000000000" + suffix + "?version=1",
  );
  assert.ok(page.html.includes("Synthetic preview · " + channel + " · v1"));
  assert.ok(page.html.includes("/creative/" + art + ".svg"));
  assert.ok(page.html.includes("Expand creative"));
}
const body = new FormData();
const title = "Weekend Rewards · " + crypto.randomUUID().slice(0, 6);
const copy =
  "No guaranteed approval. Approval guaranteed for a rewards card. APR pending. Subject to credit approval.";
for (const [k, v] of Object.entries({
  title,
  requestId: crypto.randomUUID(),
  productLine: "CREDIT_CARD",
  channel: "EMAIL",
  launchDate: new Date(Date.now() + 86400000).toISOString(),
  copyText: copy,
}))
  body.set(k, v);
const api = "/api/submissions";
assert.equal((await reviewer(api, body)).status, 404);
assert.equal((await owner(api, body)).status, 400);
body.set("assetUrl", "http://example.com");
assert.equal((await owner(api, body)).status, 400);
body.set("assetUrl", "https://example.com/creative");
assert.equal((await owner(api, body)).status, 400);
body.set("assetUrl", "https://example.com/");
const created = await owner(api, body);
assert.equal(created.status, 201);
const id = JSON.parse(created.html).id;
assert.equal(JSON.parse((await owner(api, body)).html).id, id);
body.set("copyText", "Edited after a lost response");
assert.equal((await owner(api, body)).status, 409);
body.set("copyText", copy);
for (const client of [owner, reviewer]) {
  const page = await client("/submissions/" + id);
  assert.ok(page.html.includes("Expand creative"));
  assert.match(page.html, /<mark[^>]*>Approval guaranteed<\/mark>/);
  assert.doesNotMatch(page.html, /<mark[^>]*>guaranteed approval<\/mark>/i);
  for (const text of [
    "clearpath-v2",
    "risky-guaranteed-approval",
    "Missing APR disclosure",
    "The wording implies approval",
    "Potentially misleading claim",
    "Invite readers to apply",
  ])
    assert.ok(page.html.includes(text), text);
}
const filter = "/queue?product=CREDIT_CARD&assignee=none&soon=1&status=PENDING";
for (let n = 0; n < 2; n++) {
  const page = await reviewer(filter);
  assert.ok(page.html.includes("row-" + id) && page.html.includes("Urgent"));
}
for (const url of ["/queue?product=MORTGAGE", "/queue?status=APPROVED"])
  assert.ok(!(await reviewer(url)).html.includes("row-" + id));
body.delete("assetUrl");
body.set("requestId", crypto.randomUUID());
body.set("title", "Everyday rewards creative");
body.set("copyText", "Apply today. 14% APR. Subject to credit approval.");
const image = (bytes) => new File([bytes], "sample.png", { type: "image/png" });
body.set("asset", image(Buffer.from("not an image")));
assert.equal((await owner(api, body)).status, 400);
body.set("asset", image(new Uint8Array(5242881)));
assert.ok([400, 413].includes((await owner(api, body)).status));
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a6kAAAAASUVORK5CYII=",
  "base64",
);
body.set("asset", image(png));
body.set("sourceUrl", "https://example.org/creative");
const saved = await owner(api, body);
assert.equal(saved.status, 201);
for (const client of [owner, reviewer]) {
  const page = await client("/submissions/" + JSON.parse(saved.html).id);
  assert.ok(page.html.includes("No automated warnings"));
  assert.ok(page.html.includes("Uploaded image · v1"));
  assert.ok(page.html.includes("Expand creative"));
  const signed = page.html.match(
    /href="(https:[^"]+\/object\/sign\/[^"]+)"/,
  )?.[1];
  assert.ok(signed, "signed URL");
  const download = await fetch(signed.replaceAll("&amp;", "&"));
  assert.ok(download.ok);
  assert.ok(Buffer.from(await download.arrayBuffer()).equals(png));
  assert.ok(
    !(await fetch(signed.split("?")[0].replace("/sign/", "/public/"))).ok,
  );
}
for (const client of [owner, reviewer])
  await client("/queue", form((await client("/queue")).html, "Sign out"));
console.log(
  "Intake, filters, duplicate protection and private file access passed",
);
