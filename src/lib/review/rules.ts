import type { ProductLine } from "@prisma/client";
export const rulesetId = "clearpath-v1";
export type Flag = {
  id: string;
  severity: "warning" | "high";
  message: string;
  next: string;
  excerpt?: string;
};
const claims = [
  [
    "guaranteed-approval",
    /\bguaranteed\s+approval\b/i,
    "Invite readers to apply without promising approval.",
  ],
  [
    "risk-free",
    /\brisk(?:\s*[-‐‑–]\s*|\s+)free\b/i,
    "Explain relevant risks and limitations.",
  ],
  [
    "instant-cash",
    /\binstant\s+cash\b/i,
    "State the actual funding timeline and conditions.",
  ],
] as const;
export function checkCopy(product: ProductLine, copy: string) {
  const flags: Flag[] = [];
  for (const [id, re, next] of claims) {
    const excerpt = copy.match(re)?.[0];
    if (excerpt)
      flags.push({
        id: "risky-" + id,
        severity: "high",
        excerpt,
        message: "Potentially misleading claim",
        next,
      });
  }
  function missing(id: string, message: string, next: string) {
    flags.push({ id: "missing-" + id, severity: "warning", message, next });
  }
  if (product === "MORTGAGE") {
    if (!/\bnmls\s*(?:id|number)?\s*[:#-]?\s*#?\s*\d+\b/i.test(copy))
      missing(
        "nmls",
        "Missing NMLS identifier",
        "Include NMLS followed by the numeric identifier.",
      );
  } else {
    if (!/\bapr\b/i.test(copy))
      missing("apr", "Missing APR disclosure", "Include the applicable APR.");
    if (!/\bsubject\s+to\s+credit\s+approval\b/i.test(copy))
      missing(
        "credit-approval",
        "Missing approval condition",
        "Add “Subject to credit approval”.",
      );
  }
  return flags;
}

export function checklist(product: ProductLine) {
  const productChecks = {
    PERSONAL_LOAN: {
      apr: "Loan APR matches the offer",
      creditApproval: "Credit approval condition is visible",
      terms: "Fees and repayment terms are accurate",
    },
    CREDIT_CARD: {
      apr: "Purchase APR matches the offer",
      creditApproval: "Credit approval condition is visible",
      rewards: "Rewards, fees and exclusions are clear",
    },
    MORTGAGE: {
      nmls: "NMLS identifier matches the lender",
      qualification: "Prequalification is distinguished from approval",
    },
  };
  return {
    ...productChecks[product],
    claims: "Claims are supported and not misleading",
    creative: "Creative and destination match the submitted offer",
  };
}
