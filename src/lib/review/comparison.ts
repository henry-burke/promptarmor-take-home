import { diffArrays } from "diff";
import type { Flag } from "./rules";

export type Draft = {
  number: number;
  copy: string;
  flags: Flag[];
  ruleset: string;
  status: string;
  reason?: string;
  creative: number;
  destination: string | null;
};

export function findings(before: Flag[], after: Flag[]) {
  const old = new Map(before.map((f) => [f.id, f]));
  const next = new Map(after.map((f) => [f.id, f]));
  return {
    fresh: [...next.values()].filter((f) => !old.has(f.id)),
    resolved: [...old.values()].filter((f) => !next.has(f.id)),
    remaining: [...next.values()].filter((f) => old.has(f.id)),
  };
}

type Span = { text: string; changed: boolean };
// Keep amounts, rates and whitespace intact, including non-Latin text.
function tokens(text: string) {
  return text.match(/\p{N}+(?:[.,]\p{N}+)*%?|[\p{L}\p{M}]+|\s+|[^\s]/gu) ?? [];
}
function append(parts: Span[], text: string, changed: boolean) {
  const last = parts.at(-1);
  // A shared space can split a replaced phrase into separate highlights.
  const previous = parts.at(-2);
  if (
    changed &&
    last &&
    !last.changed &&
    /^[ \t]+$/.test(last.text) &&
    previous?.changed
  ) {
    previous.text += last.text + text;
    parts.pop();
    return;
  }
  if (last?.changed === changed) last.text += text;
  else if (text) parts.push({ text, changed });
}
export function compareCopy(before: string, after: string) {
  const left: Span[] = [],
    right: Span[] = [];
  // Bound the work on wholesale rewrites of long campaigns.
  const diff = diffArrays(tokens(before), tokens(after), {
    maxEditLength: 750,
  });
  if (!diff)
    return {
      left: [{ text: before, changed: true }],
      right: [{ text: after, changed: true }],
      whole: true,
    };
  for (const part of diff) {
    const text = part.value.join("");
    if (!part.added) append(left, text, part.removed);
    if (!part.removed) append(right, text, part.added);
  }
  return { left, right, whole: false };
}

export function initialPair(drafts: Pick<Draft, "number">[], selected: number) {
  const index = drafts.findIndex((d) => d.number === selected);
  return index > 0
    ? ([index - 1, index] as const)
    : ([0, drafts.length - 1] as const);
}
