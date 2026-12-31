import Link from "next/link";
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
      href: "/queue?status=OPEN",
      value: stats.open,
      icon: Inbox,
      note: "Pending and in review",
    },
    {
      name: "Auto-flagged",
      href: "/queue?status=ALL&metric=flagged",
      value: stats.flagged === null ? "—" : stats.flagged + "%",
      icon: Flag,
      note: "Current versions with flags",
    },
    {
      name: "Approved this week",
      href: "/queue?status=APPROVED&metric=week",
      value: stats.approved,
      icon: CheckCircle2,
      note: "Since Monday · UTC",
    },
    {
      name: "Avg. turnaround",
      href: "/queue?status=ALL&metric=closed",
      value: duration(stats.average),
      icon: Timer,
      note: "Submission to final decision",
    },
  ];
  return (
    <section aria-label="Throughput" className="mb-6">
      <p className="mb-2 text-sm text-slate-600">
        All campaigns · Metrics cached for 30 seconds · Select a metric to view
        campaigns
      </p>
      <dl className="panel grid grid-cols-2 xl:grid-cols-4 gap-px bg-slate-200">
        {cards.map(({ name, value, icon: Icon, note, href }) => (
          <div
            key={name}
            className="relative bg-white hover:bg-teal-50 focus-within:bg-teal-50 p-4 sm:p-5"
          >
            <dt className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <Icon className="shrink-0 text-teal-700" size={16} />
              <Link
                className="after:absolute after:inset-0 hover:underline"
                href={href}
              >
                {name}
              </Link>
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
