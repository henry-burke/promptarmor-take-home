import { afterEach, expect, it, vi } from "vitest";
import { demoLogin } from "./demo-login";
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});
const failed = (status: number) => ({
  data: { user: null },
  error: { status, message: "private", code: "secret@example.com" },
});
it.each([400, 401, 429])(
  "does not retry %i or log provider details",
  async (status) => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const attempt = vi.fn().mockResolvedValue(failed(status));
    expect(await demoLogin(attempt, "test")).toEqual({
      failure: status === 429 ? "limit" : "login",
    });
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/private|secret/);
  },
);
it("recovers once from a provider outage", async () => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const attempt = vi
    .fn()
    .mockResolvedValueOnce(failed(503))
    .mockResolvedValue({ error: null, data: { user: { id: "ok" } } });
  const login = demoLogin(attempt, "test");
  await vi.runAllTimersAsync();
  expect(await login).toEqual({ id: "ok" });
});
it("bounds retries on network failures", async () => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const attempt = vi.fn().mockRejectedValue(new TypeError("network"));
  const login = demoLogin(attempt, "test");
  await vi.runAllTimersAsync();
  expect(await login).toEqual({ failure: "temporary" });
  expect(attempt).toHaveBeenCalledTimes(2);
});
