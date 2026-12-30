import assert from "node:assert/strict";
const base = process.env.TEST_ORIGIN
  ? new URL(process.env.TEST_ORIGIN).origin
  : "http://127.0.0.1:" + (process.env.TEST_PORT || 3124);
assert.ok(base.startsWith("https://") || base.startsWith("http://127.0.0.1:"));
export function browser() {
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
export function form(html, text) {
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
