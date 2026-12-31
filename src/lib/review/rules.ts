import type { ProductLine } from "@prisma/client";
export const rulesetId = "clearpath-v2";
export type Flag = {
  id: string;
  severity: "warning" | "high";
  message: string;
  next: string;
  excerpt?: string;
  // Earlier snapshots only stored the first excerpt.
  why?: string;
  ranges?: { start: number; end: number }[];
};
const claims = [
  [
    "guaranteed-approval",
    /\b(?:guaranteed[\s‐‑–—-]+approval|approval\s+(?:(?:is|always|is always|is absolutely)\s+)?guaranteed|guarantee\s+(?:your\s+)?approval)\b/gi,
    "The wording implies approval regardless of eligibility.",
    "Invite readers to apply without promising approval.",
  ],
  [
    "risk-free",
    /\b(?:risk[\s‐‑–—-]*free|zero[\s‐‑–—-]+risk|no\s+risk)\b/gi,
    "The offer appears to eliminate all risk.",
    "Explain relevant risks and limitations.",
  ],
  [
    "instant-cash",
    /\b(?:instant[\s‐‑–—-]+cash|cash\s+instantly)\b/gi,
    "The wording promises immediate access to funds.",
    "State the actual funding timeline and conditions.",
  ],
] as const;
// Only suppress direct negations. A later affirmative occurrence still counts.
const negated =
  /\b(?:no|not|never|without|cannot|can['’]t|don['’]t|doesn['’]t|isn['’]t)(?:\s+(?:a|an|any|offer|promise|provide|get|be|necessarily))?\s+$/i;
function isNegated(copy: string, start: number) {
  return negated.test(copy.slice(Math.max(0, start - 80), start));
}
const numericApr =
  /(?<![\w.,+−-])\d+(?:\.\d+)?\s*%\s*(?:(?:variable|fixed|introductory)\s+)?APR\b|\bAPR\s*(?:(?:of|is)\s+|[:=]\s*)?\d+(?:\.\d+)?\s*%/i;

export function checkCopy(product: ProductLine, copy: string) {
  const flags: Flag[] = [];
  for (const [id, re, why, next] of claims) {
    const ranges = [];
    for (const match of copy.matchAll(re)) {
      const start = match.index;
      if (isNegated(copy, start)) continue;
      ranges.push({ start, end: start + match[0].length });
    }
    if (ranges.length)
      flags.push({
        id: "risky-" + id,
        severity: "high",
        excerpt: copy.slice(ranges[0].start, ranges[0].end),
        ranges,
        message: "Potentially misleading claim",
        why,
        next,
      });
  }
  function missing(id: string, message: string, why: string, next: string) {
    flags.push({
      id: "missing-" + id,
      severity: "warning",
      message,
      why,
      next,
    });
  }
  if (product === "MORTGAGE") {
    if (!/\bnmls\s*(?:id|number)?\s*[:#-]?\s*#?\s*\d+\b/i.test(copy))
      missing(
        "nmls",
        "Missing NMLS identifier",
        "The mortgage copy has no numeric lender identifier next to NMLS.",
        "Include NMLS followed by the numeric identifier.",
      );
  } else {
    if (!numericApr.test(copy))
      missing(
        "apr",
        "Missing APR disclosure",
        "The check found no percentage paired with APR.",
        "Include the applicable rate, such as “19.9% APR”.",
      );
    const conditions = copy.matchAll(/\bsubject\s+to\s+credit\s+approval\b/gi);
    if (![...conditions].some((match) => !isNegated(copy, match.index)))
      missing(
        "credit-approval",
        "Missing approval condition",
        "The copy does not state the expected credit approval condition.",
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
