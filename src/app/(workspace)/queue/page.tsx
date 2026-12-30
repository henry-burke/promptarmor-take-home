import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { listVisibleSubmissions, requireUser } from "@/lib/server/access";
import { Badge, label } from "../../ui";
export default async function Queue() {
  const user = await requireUser(),
    rows = await listVisibleSubmissions();
  return (
    <>
      <p className="eyebrow">Campaigns</p>
      <h1 className="heading">
        {user.role === "REVIEWER" ? "Review queue" : "My submissions"}
      </h1>
      <section className="panel divide-y divide-slate-100">
        {rows.map((row) => (
          <Link
            key={row.id}
            href={"/submissions/" + row.id}
            className="grid gap-4 items-center lg:grid-cols-[2fr_1fr_1fr_auto] p-6 hover:bg-teal-50/50"
          >
            <div>
              <strong>{row.title}</strong>
              <p className="text-sm text-slate-500 mt-1">
                {label(row.productLine)} · {label(row.channel)} ·{" "}
                {row.submitter.name}
              </p>
            </div>
            <div className="text-sm">
              <span className="block text-xs text-slate-500 mb-1">
                Launch date · UTC
              </span>
              {row.launchDate.toLocaleDateString("en-US", {
                dateStyle: "medium",
                timeZone: "UTC",
              })}
            </div>
            <div>
              <Badge status={row.status} />
            </div>
            <ChevronRight
              className="hidden lg:block text-slate-400"
              size={18}
            />
          </Link>
        ))}
        {!rows.length && <p className="p-6">No submissions yet.</p>}
      </section>
    </>
  );
}
