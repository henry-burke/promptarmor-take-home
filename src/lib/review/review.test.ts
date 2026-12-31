import { test, expect } from "vitest";
import { checkCopy } from "./rules";
import { filters, urgency, windowMs } from "./queue";
import { fileType, intake } from "./intake";
test.each([
  ["PERSONAL_LOAN", "12% Apr. Subject to   CREDIT\napproval.", []],
  ["PERSONAL_LOAN", "april", ["missing-apr", "missing-credit-approval"]],
  ["CREDIT_CARD", "APR", ["missing-apr", "missing-credit-approval"]],
  ["MORTGAGE", "NMLS ID #123", []],
  ["MORTGAGE", "APR. NMLS ID", ["missing-nmls"]],
  [
    "CREDIT_CARD",
    "Guaranteed   APPROVAL. Risk-free. Instant\tcash. 15% APR. Subject to credit approval.",
    ["risky-guaranteed-approval", "risky-risk-free", "risky-instant-cash"],
  ],
] as const)("scan %s %s", (product, copy, ids) =>
  expect(checkCopy(product, copy).map((f) => f.id)).toEqual(ids),
);
test("original excerpt and advice", () =>
  expect(checkCopy("MORTGAGE", "NMLS 123 RISK‑free")[0]).toMatchObject({
    excerpt: "RISK‑free",
    severity: "high",
    next: expect.any(String),
  }));
test("launch window", () => {
  const now = new Date(0);
  for (const [time, result] of [
    [-1, "Overdue"],
    [0, "Urgent"],
    [windowMs - 1, "Urgent"],
    [windowMs, "Routine"],
  ] as const)
    expect(urgency("PENDING", new Date(time), now)).toBe(result);
  for (const status of ["APPROVED", "REJECTED"] as const)
    expect(urgency(status, now, now)).toBeNull();
  expect(filters({ soon: "1" }, true, now).where.launchDate).toEqual({
    gte: now,
    lt: new Date(windowMs),
  });
  expect(filters({}, true, now).status).toBe("OPEN");
  expect(filters({}, false, now).status).toBe("ALL");
});
test("reject unsafe URLs, blank fields, past dates and invalid files", () => {
  const input = {
    requestId: crypto.randomUUID(),
    title: "Card",
    productLine: "CREDIT_CARD",
    channel: "EMAIL",
    launchDate: new Date(Date.now() + windowMs).toISOString(),
    copyText: "Apply today",
    assetUrl: "https://example.com",
  };
  expect(intake.safeParse(input).success).toBe(true);
  for (const change of [
    { title: " " },
    { copyText: "" },
    { assetUrl: "http://example.com" },
    { targetUrl: "javascript:alert(1)" },
    { launchDate: new Date(0).toISOString() },
  ])
    expect(intake.safeParse({ ...input, ...change }).success).toBe(false);
  expect(fileType(Buffer.from("html"))).toBeUndefined();
  expect(fileType(Buffer.from("%PDF-1.5"))).toBe("application/pdf");
});

import { duration, mondayUTC } from "../server/metrics";
test("calendar weeks begin at midnight Monday UTC", () => {
  expect(mondayUTC(new Date("2026-12-27T23:59:59Z")).toISOString()).toBe(
    "2026-12-21T00:00:00.000Z",
  );
  expect(mondayUTC(new Date("2026-12-28T00:00:00Z")).toISOString()).toBe(
    "2026-12-28T00:00:00.000Z",
  );
});
test("turnaround distinguishes short decisions and no data", () => {
  expect(duration(null)).toBe("—");
  expect(duration(15000)).toBe("<1 min");
  expect(duration(3660000)).toBe("1h 1m");
});

test("queue search treats wildcard characters as literal text", () => {
  const f = filters({ q: "  20%_offer  ", page: "3" }, true, new Date());
  expect(f.where.title).toEqual({ contains: "20\\%\\_offer", mode: "insensitive" });
  expect(f.page).toBe(3);
  expect(filters({ page: "-1", q: ["a", "b"] }, false, new Date())).toMatchObject({
    page: 1, search: "",
  });
});

test("overdue excludes closed decisions and the exact launch instant", () => {
  const now = new Date();
  expect(filters({ soon: "late", status: "ALL" }, true, now).where).toMatchObject({
    launchDate: { lt: now },
    NOT: { status: { in: ["APPROVED", "REJECTED"] } },
  });
});

test("reject ambiguous creative URLs", () => {
  for (const assetUrl of [
    "https://user@example.com", "https://example.com/\u202Etxt",
    "https://example.com\\other", "https://example.com/\u0001",
  ]) expect(intake.shape.assetUrl.safeParse(assetUrl).success).toBe(false);
});

test("long turnaround uses days and hours", () => {
  expect(duration(49 * 3600000)).toBe("2d 1h");
});
