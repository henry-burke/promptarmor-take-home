"use client";
import { LocalTime } from "@/app/local-time";
import type { Flag } from "@/lib/review/rules";
import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { MessageSquare } from "lucide-react";

type Note = {
  id: string;
  name: string;
  body: string;
  parentId: string | null;
  quote: string | null;
  startOffset: number | null;
  endOffset: number | null;
  time: Date;
};
type Action = (form: FormData) => Promise<void>;
function Post({ text }: { text: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="primary" disabled={pending}>
      {pending ? "Posting…" : text}
    </button>
  );
}
export function Discussion({
  copy,
  flags,
  notes,
  action,
}: {
  copy: string;
  flags: Flag[];
  notes: Note[];
  action?: Action;
}) {
  const area = useRef<HTMLParagraphElement>(null);
  const [selection, setSelection] = useState<{
    start: number;
    end: number;
    quote: string;
  } | null>(null);
  function select() {
    const selected = window.getSelection(),
      root = area.current;
    if (!root || !selected?.rangeCount || !action) return;
    const range = selected.getRangeAt(0);
    if (
      !root.contains(range.commonAncestorContainer) ||
      !range.toString().trim()
    )
      return;
    const before = range.cloneRange();
    before.selectNodeContents(root);
    before.setEnd(range.startContainer, range.startOffset);
    const start = before.toString().length,
      end = start + range.toString().length;
    setSelection({ start, end, quote: copy.slice(start, end) });
  }
  const highlights = flags.flatMap((f) => {
    if (!f.excerpt) return [];
    const start = copy.indexOf(f.excerpt);
    const ranges =
      f.ranges ?? (start < 0 ? [] : [{ start, end: start + f.excerpt.length }]);
    return ranges.map((range) => ({
      ...range,
      title: f.id + " · " + (f.why ?? f.message),
    }));
  });
  const boundaries = [
    ...new Set([
      0,
      copy.length,
      ...highlights.flatMap((h) => [h.start, h.end]),
      ...notes.flatMap((n) =>
        n.startOffset !== null && n.endOffset !== null
          ? [n.startOffset, n.endOffset]
          : [],
      ),
    ]),
  ].sort((a, b) => a - b);
  const replies = new Map<string, Note[]>();
  for (const note of notes) {
    if (!note.parentId) continue;
    if (!replies.has(note.parentId)) replies.set(note.parentId, []);
    replies.get(note.parentId)?.push(note);
  }
  function note(n: Note) {
    return (
      <div className="space-y-2 text-sm">
        <p className="font-semibold">
          {n.name}{" "}
          <span className="text-xs font-normal text-slate-500">
            <LocalTime date={n.time} />
          </span>
        </p>
        {n.quote && (
          <blockquote className="border-l-2 border-amber-500 pl-3 text-slate-600">
            “{n.quote}”
          </blockquote>
        )}
        <p className="whitespace-pre-wrap">{n.body}</p>
      </div>
    );
  }
  return (
    <>
      <p
        ref={area}
        tabIndex={0}
        onPointerUp={select}
        onKeyUp={select}
        className="whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-5 leading-7"
      >
        {boundaries.slice(1).map((end, i) => {
          const start = boundaries[i],
            text = copy.slice(start, end);
          const anchor = notes.find(
            (n) =>
              n.startOffset !== null &&
              n.endOffset !== null &&
              n.startOffset <= start &&
              n.endOffset >= end,
          );
          const hit = highlights.find((h) => h.start <= start && h.end >= end);
          return hit ? (
            <mark
              key={start}
              className={
                anchor
                  ? "bg-amber-200 underline decoration-rose-700 decoration-2 underline-offset-4"
                  : "bg-rose-100 text-rose-950 underline decoration-rose-700 underline-offset-4"
              }
              title={[hit.title, anchor?.body].filter(Boolean).join(" · ")}
            >
              {text}
            </mark>
          ) : anchor ? (
            <mark key={start} className="bg-amber-200" title={anchor.body}>
              {text}
            </mark>
          ) : (
            text
          );
        })}
      </p>
      <h2 className="font-bold flex items-center gap-2">
        <MessageSquare size={18} />
        Discussion ({notes.length})
      </h2>
      {action && (
        <details className="text-sm">
          <summary className="cursor-pointer text-teal-800 py-2">
            Attach a quote with the keyboard
          </summary>
          <label>
            Use Shift and the arrow keys to select text
            <textarea
              readOnly
              rows={5}
              value={copy}
              onSelect={(e) => {
                const { selectionStart: start, selectionEnd: end } =
                  e.currentTarget;
                const quote = copy.slice(start, end);
                if (quote.trim()) setSelection({ start, end, quote });
              }}
            />
          </label>
        </details>
      )}
      {action && (
        <form action={action} className="space-y-3">
          <input type="hidden" name="intent" value="comment" />
          {selection ? (
            <div className="p-3 rounded bg-amber-50 text-sm break-words">
              <input type="hidden" name="start" value={selection.start} />
              <input type="hidden" name="end" value={selection.end} />
              <input type="hidden" name="quote" value={selection.quote} />“
              {selection.quote}”{" "}
              <button
                type="button"
                className="underline"
                onClick={() => setSelection(null)}
              >
                Clear selection
              </button>
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              Select text in the copy to attach a comment, or leave a general
              note.
            </p>
          )}
          <textarea
            name="body"
            aria-label="Comment"
            required
            maxLength={3000}
            rows={3}
            placeholder="Add feedback…"
          />
          <Post text="Post comment" />
        </form>
      )}
      {notes
        .filter((n) => !n.parentId)
        .map((n) => (
          <article
            id={"comment-" + n.id}
            key={n.id}
            className="space-y-3 border-t border-slate-200 pt-4 break-words target:bg-teal-50"
          >
            {note(n)}
            {replies.get(n.id)?.map((reply) => (
              <div
                key={reply.id}
                id={"comment-" + reply.id}
                className="ml-4 border-l-2 border-teal-100 pl-4 target:bg-teal-50"
              >
                {note(reply)}
              </div>
            ))}
            {action && (
              <details>
                <summary className="cursor-pointer text-sm text-teal-800">
                  Reply
                </summary>
                <form action={action} className="space-y-2">
                  <input type="hidden" name="intent" value="comment" />
                  <input type="hidden" name="parentId" value={n.id} />
                  <textarea
                    aria-label={"Reply to " + n.name}
                    name="body"
                    required
                    maxLength={3000}
                  />
                  <Post text="Send reply" />
                </form>
              </details>
            )}
          </article>
        ))}
    </>
  );
}
