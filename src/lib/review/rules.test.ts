import { expect, test } from "vitest";
import { checkCopy } from "./rules";

const card = (copy: string) => checkCopy("CREDIT_CARD", copy);
test.each([
  "0% APR",
  "19.9% APR",
  "APR: 21.25%",
  "APR of 18%",
  "12 % variable APR",
  "APR is 4%",
])("recognizes %s", (rate) => {
  expect(card(rate + ". Subject to credit approval.")).toEqual([]);
});
test.each([
  "APR pending",
  "APR",
  "19.9 APR",
  "Earn 5% back. APR pending",
  "19..9% APR",
  "APR: TBD",
  "19% APRIL",
])("requires a paired percentage in %s", (rate) => {
  expect(card(rate).map((f) => f.id)).toContain("missing-apr");
});
test.each([
  "Approval guaranteed",
  "Approval is guaranteed",
  "We guarantee your approval",
  "Guaranteed-approval",
  "cash instantly",
  "Instant—cash",
  "No risk",
  "zero risk",
  "risk free",
])("flags %s", (claim) => {
  expect(checkCopy("MORTGAGE", claim + ". NMLS #123")).toEqual([
    expect.objectContaining({
      severity: "high",
      why: expect.any(String),
      next: expect.any(String),
    }),
  ]);
});
test.each([
  "No guaranteed approval",
  "Approval is not guaranteed",
  "We don't guarantee approval",
  "We cannot guarantee your approval",
  "Not risk-free",
  "Without instant cash",
  "No guarantee of approval",
  "Approval guaranteedly",
])("does not flag %s", (claim) => {
  expect(checkCopy("MORTGAGE", claim + ". NMLS #123")).toEqual([]);
});
test("a negated disclosure cannot satisfy the condition", () => {
  expect(
    card("0% APR. Not subject to credit approval.").map((f) => f.id),
  ).toEqual(["missing-credit-approval"]);
});
test("keeps one finding per rule and only highlights affirmative occurrences", () => {
  const copy =
    "🎉 No guaranteed approval. Approval guaranteed! Guaranteed\napproval.";
  const flags = checkCopy("MORTGAGE", copy + " NMLS 123");
  expect(flags).toHaveLength(1);
  expect(flags[0].excerpt).toBe("Approval guaranteed");
  expect(flags[0].ranges?.map((r) => copy.slice(r.start, r.end))).toEqual([
    "Approval guaranteed",
    "Guaranteed\napproval",
  ]);
});
