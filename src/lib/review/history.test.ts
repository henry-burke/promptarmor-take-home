import { expect, test } from "vitest";
import { versionDecision, eventText } from "./history";
import { queueQuery, withQueue } from "./navigation";

test("history uses the selected decision and ignores later comments", () => {
  const decision = {
    action: "STATUS_CHANGED" as const,
    createdAt: new Date(2),
    metadata: { to: "CHANGES_REQUESTED", reason: "Revise this" },
  };
  expect(
    versionDecision([
      { ...decision, action: "COMMENTED", createdAt: new Date(3) },
      decision,
      { ...decision, createdAt: new Date(1), metadata: { to: "IN_REVIEW" } },
    ]),
  ).toEqual(decision.metadata);
  expect(versionDecision([])).toBeUndefined();
});
test("timeline describes claims, resumes, decisions and real transfers", () => {
  const people = { a: "Alex", b: "Blair" };
  const entry = {
    action: "STATUS_CHANGED" as const,
    metadata: { to: "IN_REVIEW", previousAssigneeId: "a", assigneeId: "a" },
  };
  expect(eventText(entry, 1, people)).toBe("claimed v1");
  expect(eventText(entry, 2, people)).toBe("resumed review of v2");
  expect(
    eventText(
      { ...entry, metadata: { ...entry.metadata, to: "APPROVED" } },
      2,
      people,
    ),
  ).toBe("approved v2");
  expect(
    eventText(
      {
        action: "ASSIGNED",
        metadata: { previousAssigneeId: "a", assigneeId: "b" },
      },
      1,
      people,
    ),
  ).toBe("reassigned v1 from Alex to Blair");
});
test("queue context survives navigation without accepting a free-form return URL", () => {
  const params = {
    status: "OPEN",
    product: "CREDIT_CARD",
    assignee: "none",
    soon: "1",
  };
  const q = queueQuery({
    ...params,
    version: "1",
    notice: "stale",
    returnTo: "https://example.com",
  });
  expect(q).toBe(new URLSearchParams(params).toString());
  expect(withQueue("/queue", q)).toBe("/queue?" + q);
  expect(withQueue("", q, { version: "2" })).toBe("?" + q + "&version=2");
  expect(withQueue("/queue", "returnTo=other&status=ALL%26other")).toBe(
    "/queue",
  );
});

test("search and page survive review navigation as isolated query values", () => {
  const q = queueQuery({ q: "A&B #2", page: "2", notice: "stale" });
  expect(withQueue("/queue", q)).toBe("/queue?page=2&q=A%26B+%232");
  expect(queueQuery({ page: "999999", q: " " })).toBe("");
});
