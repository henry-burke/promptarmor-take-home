import { Layers } from "lucide-react";
export function Brand() {
  return (
    <div className="flex items-center gap-3 font-bold text-xl tracking-tight">
      <Layers className="text-teal-300" size={30} />
      ClearPath
    </div>
  );
}
export const label = (s: string) =>
  s
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^./, (c) => c.toUpperCase());
export function Badge({ status }: { status: string }) {
  const color: Record<string, string> = {
    APPROVED: "bg-emerald-50 text-emerald-800",
    PENDING: "bg-amber-50 text-amber-900",
    CHANGES_REQUESTED: "bg-orange-50 text-orange-800",
    IN_REVIEW: "bg-blue-50 text-blue-800",
    REJECTED: "bg-red-50 text-red-800",
  };
  return (
    <span
      className={
        "inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap " +
        color[status]
      }
    >
      <span className="size-1.5 rounded-full bg-current" />
      {label(status)}
    </span>
  );
}

import type { Status } from "@prisma/client";
import { urgency } from "@/lib/review/queue";
import { Clock3, AlarmClock, AlertTriangle } from "lucide-react";
export function LaunchBadge({
  status,
  launch,
  now = new Date(),
}: {
  status: Status;
  launch: Date;
  now?: Date;
}) {
  const priority = urgency(status, launch, now);
  if (!priority) return null;
  const [Icon, style, description] = (
    {
      Overdue: [
        AlertTriangle,
        "bg-rose-100 text-rose-900",
        "Launch time has passed",
      ],
      Urgent: [
        AlarmClock,
        "bg-orange-100 text-orange-900",
        "Launch in under 48 hours",
      ],
      Routine: [
        Clock3,
        "bg-slate-100 text-slate-700",
        "Launch in at least 48 hours",
      ],
    } as const
  )[priority];
  return (
    <span
      title={description}
      className={
        "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold " +
        style
      }
    >
      <Icon size={13} />
      {priority}
    </span>
  );
}
