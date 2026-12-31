import { afterEach, expect, test, vi } from "vitest";
import { digest, inspectUpload } from "./scanner";
const bytes = Buffer.from("fictional data");
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
test("only fictional workspaces allow an absent scan service", async () => {
  vi.stubEnv("SCANNER_URL", "");
  vi.stubEnv("SCANNER_TOKEN", "");
  expect(await inspectUpload(bytes, false)).toBe("unavailable");
  expect(await inspectUpload(bytes, true)).toBe("unscanned");
});
test("scanner must attest to the same bytes", async () => {
  vi.stubEnv("SCANNER_URL", "https://scan.invalid");
  vi.stubEnv("SCANNER_TOKEN", "fixture");
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ clean: true, sha256: digest(bytes) }),
    )
    .mockResolvedValueOnce(Response.json({ clean: true, sha256: "other" }))
    .mockResolvedValueOnce(new Response(null, { status: 422 }))
    .mockRejectedValueOnce(Error("offline"));
  vi.stubGlobal("fetch", fetch);
  expect(await inspectUpload(bytes, false)).toBe("clean");
  expect(await inspectUpload(bytes, false)).toBe("unavailable");
  expect(await inspectUpload(bytes, false)).toBe("rejected");
  expect(await inspectUpload(bytes, true)).toBe("unavailable");
});
