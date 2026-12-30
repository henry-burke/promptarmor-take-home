import Link from "next/link";
import { Flag, Plus, SlidersHorizontal } from "lucide-react";
import { db, listVisibleSubmissions, requireUser } from "@/lib/server/access";
import { Badge, label } from "../../ui";
import { Status } from "@prisma/client";
import { filters, urgency } from "@/lib/review/queue";
import { products, channels } from "@/lib/review/intake";

export default async function Queue({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser(),
    reviewer = user.role === "REVIEWER",
    now = new Date();
  const filter = filters(await searchParams, reviewer, now);
  const [rows, reviewers] = await Promise.all([
    listVisibleSubmissions(filter.where),
    db().user.findMany({
      where: { role: "REVIEWER" },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return (
    <>
      <div className="flex flex-wrap justify-between items-center mb-5 gap-3">
        <div>
          <p className="eyebrow">Campaigns</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">
            {reviewer ? "Review queue" : "My submissions"}
          </h1>
        </div>
        {!reviewer && (
          <Link href="/submissions/new" className="primary">
            <Plus size={16} />
            New submission
          </Link>
        )}
      </div>
      <section className="panel">
        <form
          action="/queue"
          key={JSON.stringify(filter)}
          className="grid sm:grid-cols-2 xl:grid-cols-[1fr_1.3fr_1fr_auto_auto] gap-4 p-5 items-end"
        >
          <label>
            Status
            <select name="status" defaultValue={filter.status}>
              <option value="OPEN">Pending & in review</option>
              <option value="ALL">All statuses</option>
              {Object.values(Status).map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Product line
            <select name="product" defaultValue={filter.product || ""}>
              <option value="">All products</option>
              {Object.entries(products).map(([key, value]) => (
                <option key={key} value={key}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label>
            Assignee
            <select name="assignee" defaultValue={filter.assignee || ""}>
              <option value="">Everyone</option>
              <option value="none">Unassigned</option>
              {reviewers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label className="py-3">
            <input
              type="checkbox"
              name="soon"
              value="1"
              defaultChecked={filter.soon}
            />{" "}
            Due within 48h
          </label>
          <button className="primary">
            <SlidersHorizontal size={15} />
            Apply
          </button>
        </form>
        <div className="px-5 pb-4 text-sm flex justify-between">
          <span>
            {rows.length} {rows.length === 1 ? "submission" : "submissions"} ·
            Earliest launch first
          </span>
          <Link href="/queue" className="text-teal-800 underline">
            Reset filters
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                {[
                  "Campaign",
                  "Status",
                  "Assignee",
                  "Flags",
                  "Launch · UTC",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => {
                const flags = row.currentVersion?.precheckFlags,
                  count = Array.isArray(flags) ? flags.length : 0,
                  priority = urgency(row.status, row.launchDate, now);
                return (
                  <tr key={row.id} className="hover:bg-teal-50/40">
                    <td className="min-w-56 max-w-80">
                      <Link
                        className="font-semibold text-teal-900 hover:underline break-words"
                        href={"/submissions/" + row.id}
                      >
                        {row.title}
                      </Link>
                      <p className="text-slate-500 mt-1 text-xs">
                        {products[row.productLine]} · {channels[row.channel]}
                      </p>
                      <p className="text-xs text-slate-500">
                        {row.submitter.name}
                      </p>
                    </td>
                    <td>
                      <Badge status={row.status} />
                    </td>
                    <td>{row.assignee?.name || "Unassigned"}</td>
                    <td>
                      <span
                        className={
                          "flex items-center gap-1 " +
                          (count ? "text-orange-800" : "text-slate-400")
                        }
                      >
                        <Flag size={14} />
                        {count}
                      </span>
                    </td>
                    <td className="whitespace-nowrap">
                      {row.launchDate
                        .toISOString()
                        .slice(0, 16)
                        .replace("T", " ")}
                      {priority && (
                        <p
                          className={
                            priority === "Routine"
                              ? "text-xs text-slate-500"
                              : "text-xs text-red-700 font-bold"
                          }
                        >
                          {priority}
                        </p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <p className="p-10 text-center text-slate-600">
            No submissions match these filters.
          </p>
        )}
      </section>
    </>
  );
}
