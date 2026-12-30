import assert from "node:assert/strict";
const base = "http://127.0.0.1:3124";
function browser() {
  const jar = new Map();
  return async (path, body) => {
    const res = await fetch(base + path, {
      redirect: "manual",
      headers: {
        origin: base,
        cookie: [...jar].map(([k, v]) => k + "=" + v).join("; "),
      },
      method: body ? "POST" : "GET",
      body,
    });
    for (const token of res.headers.getSetCookie()) {
      const [name, value] = token.split(";")[0].split("=");
      if (value) jar.set(name, value);
      else jar.delete(name);
    }
    const html = await res.text();
    console.log(path, res.status, res.headers.get("location") || "");
    return { html, status: res.status, location: res.headers.get("location") };
  };
}
function form(html, text) {
  const target = html
    .match(/<form\b[^>]*>[\s\S]*?<\/form>/g)
    ?.find((f) => f.includes(text));
  assert.ok(target, "Missing form: " + text);
  const data = new FormData();
  for (const [, name, value] of target.matchAll(
    /<input[^>]*name="([^"]+)"(?: value="([^"]*)")?/g,
  ))
    data.append(
      name,
      (value || "").replaceAll("&quot;", '"').replaceAll("&amp;", "&"),
    );
  return data;
}
const owner = browser(),
  reviewer = browser();
assert.equal((await owner("/queue")).location, "/login");
for (const [client, role] of [
  [owner, "SUBMITTER"],
  [reviewer, "REVIEWER"],
]) {
  const data = form((await client("/login")).html, role);
  data.set("role", role);
  assert.equal((await client("/login", data)).location, "/queue");
  const queue = await client("/queue");
  assert.ok(queue.html.includes("Spring Rewards Email"));
  assert.equal(queue.html.includes("Summer travel card"), role === "REVIEWER");
  const intake = await client("/submissions/new");
  assert.equal(intake.html.includes("Campaign intake"), role === "SUBMITTER");
}
const path = "/submissions/00000000-0000-4000-8000-000000000013";
const denied = await owner(path);
assert.ok(!denied.html.includes("Summer travel card"));
const allowed = await reviewer(path);
assert.ok(allowed.html.includes("Summer travel card"));
const claim = form(allowed.html, "Claim review");
const attempt = await owner(path, claim);
assert.ok(
  attempt.status === 404 ||
    attempt.html.includes("NEXT_HTTP_ERROR_FALLBACK;404"),
);
assert.ok((await reviewer(path)).html.includes("Claim review"));
for (const client of [owner, reviewer]) {
  const data = form((await client("/queue")).html, "Sign out");
  assert.equal((await client("/queue", data)).location, "/login");
  assert.equal((await client("/queue")).location, "/login");
}
console.log("Role isolation, denied mutation and logout passed");
