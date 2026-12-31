"use client";
import { useState } from "react";
import { useFormStatus } from "react-dom";
function Buttons({ ready }: { ready: boolean }) {
  const { pending } = useFormStatus();
  return (
    <div className="flex flex-wrap gap-2 text-sm">
      <button
        disabled={pending || !ready}
        className="primary"
        name="intent"
        value="APPROVED"
      >
        Approve
      </button>
      <button
        disabled={pending}
        className="rounded-lg px-3 py-2 border border-slate-300"
        name="intent"
        value="CHANGES_REQUESTED"
      >
        Request changes
      </button>
      <button
        disabled={pending}
        className="px-3 py-2 text-red-800"
        name="intent"
        value="REJECTED"
      >
        Reject
      </button>
    </div>
  );
}
export function Decisions({
  action,
  checks,
  flagged,
  requiresRationale,
  number,
  title,
  available,
}: {
  action: (form: FormData) => Promise<void>;
  checks: Record<string, string>;
  flagged: boolean;
  requiresRationale: boolean;
  number: number;
  title: string;
  available: boolean;
}) {
  const [completed, setCompleted] = useState(0);
  const total = Object.keys(checks).length + Number(flagged);
  const checked = completed === total;
  const [hasReason, setHasReason] = useState(false);
  const ready = available && checked && (!requiresRationale || hasReason);
  const [error, setError] = useState(false);
  return (
    <form
      action={action}
      className="space-y-4"
      onChange={(event) => {
        setCompleted(
          event.currentTarget.querySelectorAll("input:checked").length,
        );
      }}
      onSubmit={(event) => {
        const button = (event.nativeEvent as SubmitEvent)
          .submitter as HTMLButtonElement | null;
        const reason = event.currentTarget.elements.namedItem(
          "reason",
        ) as HTMLTextAreaElement;
        if (
          (requiresRationale || button?.value !== "APPROVED") &&
          !reason.value.trim()
        ) {
          event.preventDefault();
          setError(true);
          reason.focus();
          return;
        }
        if (button?.value === "APPROVED" || button?.value === "REJECTED") {
          const verb = button.value === "APPROVED" ? "Approve" : "Reject";
          const warning = requiresRationale
            ? "High-severity findings remain. "
            : "";
          if (
            !confirm(
              verb +
                " “" +
                title +
                "” v" +
                number +
                "?\n\n" +
                warning +
                "This closes the review and records your decision." +
                (reason.value.trim() ? "\n\n" + reason.value.trim() : ""),
            )
          )
            event.preventDefault();
        }
      }}
    >
      <h2 className="font-bold">Compliance checklist · v{number}</h2>
      <div className="space-y-1 text-sm text-slate-600" aria-live="polite">
        <p>
          {completed} of {total} checks complete
        </p>
        <progress
          aria-label="Review checks"
          className="block w-full h-2 accent-teal-700"
          value={completed}
          max={total}
        />
      </div>
      {Object.entries(checks).map(([id, text]) => (
        <label className="flex gap-3 items-start font-normal" key={id}>
          <input
            className="size-4 shrink-0 mt-0.5"
            type="checkbox"
            name={"check-" + id}
            value="yes"
          />
          {text}
        </label>
      ))}
      {flagged && (
        <label className="flex gap-3">
          <input type="checkbox" name="ack" value="yes" />I reviewed all
          automated flags
        </label>
      )}
      <label>
        Decision reason{requiresRationale && " (required)"}
        {requiresRationale && (
          <span className="block mt-1 text-sm font-normal text-amber-900">
            High-severity findings remain. To approve, explain why the flagged
            language is acceptable. Your rationale will appear in the decision
            record.
          </span>
        )}
        <textarea
          name="reason"
          maxLength={2000}
          required={requiresRationale}
          onChange={(event) => {
            setHasReason(!!event.target.value.trim());
            setError(false);
          }}
          placeholder={
            requiresRationale
              ? "Explain your decision"
              : "Required for changes or rejection"
          }
          rows={3}
        />
      </label>
      {error && (
        <p role="alert" className="text-red-800 text-sm">
          {requiresRationale
            ? "Enter a decision reason."
            : "Explain what needs to change or why you’re rejecting this version."}
        </p>
      )}
      {!checked && (
        <p className="text-xs text-slate-500">
          Complete all checks to approve v{number}.
        </p>
      )}
      {!available && (
        <p role="alert">
          Approval requires an accessible snapshot. Request a new upload for a
          legacy link or missing file.
        </p>
      )}
      {checked && requiresRationale && !hasReason && (
        <p role="status">Enter your rationale to enable approval.</p>
      )}
      <Buttons ready={ready} />
    </form>
  );
}
