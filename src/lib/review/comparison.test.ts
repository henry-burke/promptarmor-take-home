import { expect, it } from "vitest";
import { compareCopy, findings, initialPair } from "./comparison";
import { checkCopy } from "./rules";

it.each([
  ["Apply today", "Apply today"],
  ["", "New copy"],
  ["Old copy", ""],
  ["Offer 🚀\nCafé  Café", "Offer 🚀\nCafé\tCrédit"],
  ["a ".repeat(10000), "b ".repeat(10000)],
])("reconstructs both copies (case %#)", (a, b) => {
  const { left, right, whole } = compareCopy(a, b);
  expect(left.map((x) => x.text).join("")).toBe(a);
  expect(right.map((x) => x.text).join("")).toBe(b);
  expect([...left, ...right].some((x) => x.changed)).toBe(a !== b);
  expect(whole).toBe(a.length === 20000);
});
it("keeps changed rates together", () => {
  const { left, right } = compareCopy("At 18.9% APR", "At 19.9% APR");
  expect(left.filter((x) => x.changed).map((x) => x.text)).toEqual(["18.9%"]);
  expect(right.filter((x) => x.changed).map((x) => x.text)).toEqual(["19.9%"]);
});
it("tracks rules even if the saved wording changes", () => {
  const old = checkCopy("CREDIT_CARD", "Guaranteed approval. 18% APR.");
  const next = checkCopy("CREDIT_CARD", "Instant cash. 18% APR.");
  const result = findings(
    old.map((f) => ({ ...f, message: "Old wording" })),
    next,
  );
  expect(result.fresh.map((f) => f.id)).toEqual(["risky-instant-cash"]);
  expect(result.resolved.map((f) => f.id)).toEqual([
    "risky-guaranteed-approval",
  ]);
  expect(result.remaining.map((f) => f.id)).toEqual([
    "missing-credit-approval",
  ]);
  expect(result.remaining[0].message).toBe("Missing approval condition");
});
it("compares a selected revision with its predecessor and the first with the latest", () => {
  const drafts = [1, 2, 3].map((number) => ({ number }));
  expect(initialPair(drafts, 1)).toEqual([0, 2]);
  expect(initialPair(drafts, 2)).toEqual([0, 1]);
  expect(initialPair(drafts, 3)).toEqual([1, 2]);
});
it("highlights a removed multiword claim together", () => {
  const { left } = compareCopy(
    "Guaranteed approval for cashback.",
    "Apply for cashback.",
  );
  expect(left.filter((x) => x.changed).map((x) => x.text.trim())).toEqual([
    "Guaranteed approval",
  ]);
});
