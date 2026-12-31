import { LocalTime } from "@/app/local-time";
import { withQueue } from "@/lib/review/navigation";
import { eventText } from "@/lib/review/history";
import type { AuditLog } from "@prisma/client";

type Event = AuditLog & { actor: { name: string }; number: number };
export function time(d: Date) {
  return d.toISOString().slice(0, 19).replace("T", " ") + " UTC";
}
export function Timeline({
  queue,
  events,
  people,
}: {
  queue: string;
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
              to?: string;
              highSeverityRuleIds?: string[];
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
                <strong>{event.actor.name}</strong>{" "}
                {eventText(event, event.number, people)}
                <p className="text-xs text-slate-500 mt-1">
                  <LocalTime date={event.createdAt} /> · {time(event.createdAt)}
                </p>
                {m.reason && (
                  <p className="mt-2 whitespace-pre-wrap">
                    {m.to === "APPROVED" && (
                      <strong>Approval rationale · </strong>
                    )}
                    {m.reason}
                  </p>
                )}
                {m.commentId && (
                  <a
                    className="underline text-teal-800"
                    href={
                      withQueue("", queue, { version: String(event.number) }) +
                      "#comment-" +
                      m.commentId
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
                    {m.acknowledged && <p>Automated flags acknowledged</p>}
                    {m.to === "APPROVED" && !!m.highSeverityRuleIds?.length && (
                      <p>
                        High-severity rules reviewed ·{" "}
                        {m.highSeverityRuleIds.join(", ")}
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
