"use client";
import { useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Columns2,
  Minus,
  Plus,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  compareCopy,
  findings,
  initialPair,
  type Draft,
} from "@/lib/review/comparison";
import type { Flag } from "@/lib/review/rules";
import { Badge } from "../../../ui";

function Copy({
  parts,
  added,
}: {
  parts: ReturnType<typeof compareCopy>["left"];
  added: boolean;
}) {
  return (
    <p className="whitespace-pre-wrap leading-7 text-slate-800">
      {parts.map(({ text, changed }, i) => {
        if (!changed) return text;
        return added ? (
          <ins
            key={i}
            className="bg-emerald-100 text-emerald-950 decoration-emerald-700 underline-offset-4"
          >
            {text}
          </ins>
        ) : (
          <del
            key={i}
            className="bg-rose-100 text-rose-950 decoration-rose-700"
          >
            {text}
          </del>
        );
      })}
    </p>
  );
}

function Finding({
  flag,
  kind,
}: {
  flag: Flag;
  kind: "Resolved" | "New" | "Still flagged";
}) {
  const resolved = kind === "Resolved";
  const Icon = resolved ? CheckCircle2 : TriangleAlert;
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3 text-sm">
      <span
        className={
          "w-28 inline-flex gap-2 items-center font-semibold " +
          (resolved
            ? "text-emerald-800"
            : kind === "New"
              ? "text-rose-800"
              : "text-amber-800")
        }
      >
        <Icon size={16} />
        {kind}
      </span>
      <div className="flex-1 min-w-44">
        <p className="font-semibold">
          {flag.excerpt ? "“" + flag.excerpt + "”" : flag.message}
        </p>
        {!resolved && <p className="mt-1 text-slate-600">{flag.next}</p>}
      </div>
      <span className="text-xs text-slate-500">
        {flag.severity === "high" ? "High priority" : "Warning"}
      </span>
    </li>
  );
}

function Changes({ before, after }: { before: Draft; after: Draft }) {
  const { left, right, whole } = useMemo(
    () => compareCopy(before.copy, after.copy),
    [before.copy, after.copy],
  );
  const { fresh, resolved, remaining } = findings(before.flags, after.flags);
  const same = before.copy === after.copy;
  const creativeChanged = before.creative !== after.creative;
  const destinationChanged = before.destination !== after.destination;
  const differentPolicy = before.ruleset !== after.ruleset;
  return (
    <div className="space-y-5 px-5 pb-6 sm:px-7">
      {before.reason && (
        <div className="text-sm border-l-2 pl-3 border-amber-400">
          <strong>Feedback on v{before.number}</strong>
          <p className="whitespace-pre-wrap mt-1">{before.reason}</p>
        </div>
      )}
      <section
        aria-label="Copy changes"
        className="rounded-xl border border-slate-200 overflow-hidden"
      >
        <div className="grid md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
          {[before, after].map((draft, index) => (
            <section className="min-w-0" key={draft.number}>
              <div className="flex flex-wrap items-center gap-2 bg-slate-50 border-b border-slate-200 p-4">
                <h3 className="font-bold">v{draft.number}</h3>
                <Badge status={draft.status} />
                {!same && (index ? right : left).some((p) => p.changed) && (
                  <span
                    className={
                      "ml-auto flex items-center text-xs gap-1 font-semibold " +
                      (index ? "text-emerald-800" : "text-rose-800")
                    }
                  >
                    {index ? <Plus size={16} /> : <Minus size={16} />}
                    {index ? "Added" : "Removed"}
                  </span>
                )}
              </div>
              <div className="p-5">
                <Copy parts={index ? right : left} added={!!index} />
              </div>
            </section>
          ))}
        </div>
        {(same || whole) && (
          <p className="border-t border-slate-200 p-3 text-sm text-slate-600">
            {same
              ? "Campaign copy is unchanged."
              : "Extensive rewrite. Both drafts are marked in full."}
          </p>
        )}
      </section>
      {(creativeChanged || destinationChanged) && (
        <section className="space-y-1 text-sm text-slate-700">
          {creativeChanged && (
            <p>
              Creative reference changed. Open each version to inspect the
              assets.
            </p>
          )}
          {destinationChanged && (
            <p>
              Destination changed from {before.destination || "no URL"} to{" "}
              {after.destination || "no URL"}.
            </p>
          )}
        </section>
      )}
      <section aria-label="Compliance changes">
        <h3 className="font-bold">Compliance findings</h3>
        <div
          className="mt-2 mb-3 flex flex-wrap gap-2 text-xs font-semibold"
          aria-live="polite"
        >
          <span className="rounded-md px-3 py-2 bg-emerald-50 text-emerald-900">
            {resolved.length} resolved
          </span>
          <span className="rounded-md px-3 py-2 bg-rose-50 text-rose-900">
            {fresh.length} new
          </span>
          <span className="rounded-md px-3 py-2 bg-slate-100 text-slate-700">
            {remaining.length} still flagged
          </span>
        </div>
        {differentPolicy && (
          <p className="bg-amber-50 text-amber-950 text-sm p-3 rounded-lg">
            The rules changed from {before.ruleset} to {after.ruleset}. A
            warning may disappear because a rule changed.
          </p>
        )}
        <ul className="divide-y divide-slate-100">
          {fresh.map((flag) => (
            <Finding key={flag.id} flag={flag} kind="New" />
          ))}
          {remaining.map((flag) => (
            <Finding key={flag.id} flag={flag} kind="Still flagged" />
          ))}
          {resolved.map((flag) => (
            <Finding key={flag.id} flag={flag} kind="Resolved" />
          ))}
        </ul>
        <p className="text-xs text-slate-600 mt-2">
          {before.flags.length + after.flags.length === 0
            ? "Neither version triggered an automated warning."
            : "Resolved means the newer version no longer triggered that rule."}{" "}
          Human review is still required.
        </p>
      </section>
    </div>
  );
}

export function Comparison({
  drafts,
  selected,
}: {
  drafts: Draft[];
  selected: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [[from, to], setPair] = useState(() => initialPair(drafts, selected));
  const [open, setOpen] = useState(false);
  const before = drafts[from],
    after = drafts[to];
  return (
    <>
      <button
        type="button"
        className="inline-flex items-center gap-2 rounded-lg border border-teal-700 bg-white px-4 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-50"
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        <Columns2 size={17} />
        Compare versions
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="comparison-heading"
        className="m-auto w-[95vw] max-w-5xl max-h-[90dvh] rounded-2xl text-slate-900 shadow-2xl backdrop:bg-slate-950/55 overscroll-contain"
        onClose={() => setOpen(false)}
      >
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 sm:px-7 py-4 flex items-center justify-between gap-3">
          <h2 id="comparison-heading" className="font-bold text-lg">
            Compare versions
          </h2>
          <button
            aria-label="Close comparison"
            className="rounded-md p-2 hover:bg-slate-100"
            onClick={() => dialog.current?.close()}
          >
            <X size={19} />
          </button>
        </header>
        <div className="flex gap-3 items-center px-5 sm:px-7 py-4 text-sm">
          {drafts.length === 2 ? (
            <p className="font-semibold flex gap-3 items-center">
              v{before.number}
              <ArrowRight size={16} />v{after.number}
            </p>
          ) : (
            <>
              <label>
                Earlier version
                <select
                  value={from}
                  onChange={(e) => setPair([Number(e.target.value), to])}
                >
                  {drafts.map(
                    (d, i) =>
                      i < to && (
                        <option key={d.number} value={i}>
                          v{d.number}
                        </option>
                      ),
                  )}
                </select>
              </label>
              <ArrowRight size={16} />
              <label>
                Later version
                <select
                  value={to}
                  onChange={(e) => setPair([from, Number(e.target.value)])}
                >
                  {drafts.map(
                    (d, i) =>
                      i > from && (
                        <option key={d.number} value={i}>
                          v{d.number}
                        </option>
                      ),
                  )}
                </select>
              </label>
            </>
          )}
          <span className="ml-auto text-xs text-slate-500">Read-only</span>
        </div>
        {open && <Changes before={before} after={after} />}
      </dialog>
    </>
  );
}
