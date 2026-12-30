import { duration, type throughput } from "@/lib/server/metrics";
import { Inbox, Timer, Flag, CheckCircle2 } from "lucide-react";
export function Metrics({
  stats,
}: {
  stats: Awaited<ReturnType<typeof throughput>>;
}) {
  const cards = [
    {
      name: "Open queue",
      value: stats.open,
      icon: Inbox,
      note: "Pending and in review",
    },
    {
      name: "Auto-flagged",
      value: stats.flagged === null ? "—" : stats.flagged + "%",
      icon: Flag,
      note: "Current versions with flags",
    },
    {
      name: "Approved this week",
      value: stats.approved,
      icon: CheckCircle2,
      note: "Since Monday · UTC",
    },
    {
      name: "Avg. turnaround",
      value: duration(stats.average),
      icon: Timer,
      note: "Submission to final decision",
    },
  ];
  return (
    <section aria-label="Throughput" className="mb-6">
      <p className="mb-2 text-sm text-slate-600">
        All campaigns · Independent of queue filters
      </p>
      <dl className="panel grid grid-cols-2 xl:grid-cols-4 gap-px bg-slate-200">
        {cards.map(({ name, value, icon: Icon, note }) => (
          <div key={name} className="bg-white p-4 sm:p-5">
            <dt className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <Icon className="shrink-0 text-teal-700" size={16} />
              {name}
            </dt>
            <dd className="text-2xl tracking-tight font-bold mt-2 tabular-nums">
              {value}
            </dd>
            <dd className="mt-1 text-xs text-slate-500">{note}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
