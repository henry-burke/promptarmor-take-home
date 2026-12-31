import type { AuditLog } from "@prisma/client";

type Meta = {
  from?: string;
  to?: string;
  previousAssigneeId?: string;
  assigneeId?: string;
  parentId?: string;
  reason?: string;
};
type Entry = Pick<AuditLog, "action" | "createdAt" | "metadata">;

export function versionDecision(events: Entry[]) {
  const event = events
    .filter(
      (e) =>
        e.action === "STATUS_CHANGED" &&
        ["APPROVED", "CHANGES_REQUESTED", "REJECTED"].includes(
          (e.metadata as Meta).to ?? "",
        ),
    )
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  return event ? (event.metadata as Meta) : undefined;
}

export function eventText(
  event: Pick<Entry, "action" | "metadata">,
  number: number,
  people: Record<string, string>,
) {
  const m = event.metadata as Meta;
  const version = "v" + number;
  switch (event.action) {
    case "SUBMITTED":
      return "submitted " + version;
    case "VERSION_UPLOADED":
      return "resubmitted as " + version + " for review";
    case "COMMENTED":
      return (m.parentId ? "replied on " : "commented on ") + version;
    case "ASSIGNED": {
      const before = m.previousAssigneeId,
        after = m.assigneeId;
      if (!after && before) return "released " + version + " back to the queue";
      if (!after || before === after)
        return "confirmed the assignment for " + version;
      const from = before
        ? " from " + (people[before] || "the previous reviewer")
        : "";
      return (
        "reassigned " +
        version +
        from +
        " to " +
        (people[after] || "another reviewer")
      );
    }
    case "STATUS_CHANGED":
      switch (m.to) {
        case "IN_REVIEW":
          return (number > 1 ? "resumed review of " : "claimed ") + version;
        case "APPROVED":
          return "approved " + version;
        case "REJECTED":
          return "rejected " + version;
        case "CHANGES_REQUESTED":
          return "requested changes to " + version;
        default:
          return "updated the status of " + version;
      }
  }
}
