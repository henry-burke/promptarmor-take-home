import type { AuditLog } from "@prisma/client";
import { label } from "../../../ui";
type Event = AuditLog & { actor: { name: string }; number: number };
export function time(d: Date) {
  return d.toISOString().slice(0, 19).replace("T", " ") + " UTC";
}
export function Timeline({
  events,
  people,
}: {
  events: Event[];
  people: Record<string, string>;
}) {
  return (
    <section className="panel p-6 mt-6">
      <h2 className="font-bold mb-4">Audit timeline</h2>
      <ol className="ml-2 border-l border-slate-200">
        {events
          .sort(
            (a, b) =>
              a.createdAt.getTime() - b.createdAt.getTime() ||
              a.number - b.number,
          )
          .map((event) => {
            const m = event.metadata as {
              reason?: string;
              from?: string;
              to?: string;
              previousAssigneeId?: string;
              assigneeId?: string;
              commentId?: string;
              checklist?: Record<string, boolean>;
              labels?: Record<string, string>;
              acknowledged?: boolean;
            };
            return (
              <li
                className="relative pl-5 pb-5 text-sm break-words"
                key={event.id}
              >
                <span className="absolute -left-1.5 top-1 size-3 bg-teal-600 rounded-full" />
                <strong>{event.actor.name}</strong> · v{event.number} ·{" "}
                {label(event.action)}
                {m.to && event.action !== "ASSIGNED" && (
                  <span>
                    {" "}
                    · {m.from && label(m.from) + " → "}
                    {label(m.to)}
                  </span>
                )}
                {m.assigneeId && (
                  <span>
                    {" "}
                    ·{" "}
                    {m.previousAssigneeId &&
                      people[m.previousAssigneeId] + " → "}
                    {people[m.assigneeId] || m.assigneeId}
                  </span>
                )}
                <p className="text-xs text-slate-500 mt-1">
                  {time(event.createdAt)}
                </p>
                {m.reason && (
                  <p className="mt-2 whitespace-pre-wrap">{m.reason}</p>
                )}
                {m.commentId && (
                  <a
                    className="underline text-teal-800"
                    href={
                      "?version=" + event.number + "#comment-" + m.commentId
                    }
                  >
                    View comment
                  </a>
                )}
                {m.checklist && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-teal-800">
                      Decision record
                    </summary>
                    {Object.entries(m.checklist).map(([id, done]) => (
                      <p key={id}>
                        {done ? "Checked" : "Unchecked"} ·{" "}
                        {m.labels?.[id] || id}
                      </p>
                    ))}
                    {m.acknowledged !== undefined && (
                      <p>
                        Flags acknowledged · {m.acknowledged ? "Yes" : "No"}
                      </p>
                    )}
                  </details>
                )}
              </li>
            );
          })}
      </ol>
    </section>
  );
}
