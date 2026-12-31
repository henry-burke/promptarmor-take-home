import { LocalTime } from "@/app/local-time";
import { unstable_cache } from "next/cache";
import { queueQuery, withQueue } from "@/lib/review/navigation";
import { Metrics } from "./metrics";
import { throughput } from "@/lib/server/metrics";
import Link from "next/link";
import { Inbox, Flag, Plus, SlidersHorizontal } from "lucide-react";
import { db, listVisibleSubmissions, requireUser } from "@/lib/server/access";
import { Badge, LaunchBadge, label } from "../../ui";
import { Status } from "@prisma/client";
import { filters, pageSize } from "@/lib/review/queue";
import { products, channels } from "@/lib/review/intake";

const summary = unstable_cache(
  (org: string) => throughput(db(), new Date(), org),
  ["workspace-metrics"],
  { revalidate: 30 },
);
export default async function Queue({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser(),
    reviewer = user.role !== "SUBMITTER",
    now = new Date();
  const params = await searchParams;
  const filter = filters(params, reviewer, now);
  const query = queueQuery(params);
  const [results, reviewers, stats] = await Promise.all([
    listVisibleSubmissions(filter.where, filter.page),
    db().user.findMany({
      where: {
        role: "REVIEWER",
        organizationId: user.organizationId,
        active: true,
      },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    reviewer ? summary(user.organizationId) : null,
  ]);
  const rows = results.slice(0, pageSize);
  const more = results.length > pageSize;
  const pageLink = (page: number) =>
    withQueue("/queue", query, { page: String(page) });
  const empty =
    !rows.length &&
    !(await db().submission.findFirst({
      where: {
        archivedAt: null,
        submitter: { organizationId: user.organizationId },
        ...(!reviewer ? { submitterId: user.id } : {}),
      },
      select: { id: true },
    }));
  const caughtUp =
    !rows.length &&
    !empty &&
    filter.status === "OPEN" &&
    !filter.product &&
    !filter.assignee &&
    !filter.metric &&
    !filter.soon &&
    !filter.overdue &&
    !filter.search &&
    filter.page === 1;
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
      {params.limit === "1" && (
        <p role="alert">Too many updates. Wait one minute before retrying.</p>
      )}
      {stats && <Metrics stats={stats} />}
      <section className="panel">
        {filter.metric && (
          <p className="bg-teal-50 px-5 py-3 text-sm font-semibold text-teal-900">
            Showing{" "}
            {filter.metric === "flagged"
              ? "campaigns with findings"
              : filter.metric === "week"
                ? "approvals since Monday UTC"
                : "closed reviews"}{" "}
            · Apply filters to leave this view
          </p>
        )}
        <form
          action="/queue"
          key={query}
          className="grid sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-[1.3fr_1fr_1.2fr_1fr_1fr_auto] gap-4 p-5 items-end"
        >
          <label>
            Campaign
            <input
              type="search"
              name="q"
              maxLength={80}
              defaultValue={filter.search}
              placeholder="Search titles"
            />
          </label>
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
          <label>
            Launch
            <select
              name="soon"
              defaultValue={filter.overdue ? "late" : filter.soon ? "1" : ""}
            >
              <option value="">Any time</option>
              <option value="1">Due within 48h</option>
              <option value="late">Overdue</option>
            </select>
          </label>
          <button className="primary">
            <SlidersHorizontal size={15} />
            Apply
          </button>
        </form>
        <div className="px-5 pb-4 text-sm flex flex-wrap gap-2 justify-between">
          <span>
            {more || filter.page > 1 ? "Showing " : ""}
            {rows.length} {rows.length === 1 ? "submission" : "submissions"} ·
            Earliest launch first
          </span>
          <Link href="/queue" className="text-teal-800 underline">
            Reset filters
          </Link>
        </div>
        {!!rows.length && (
          <div className="overflow-x-auto">
            <table className="queue w-full text-sm">
              <caption className="sr-only">
                Campaigns in launch order, page {filter.page}
              </caption>
              <thead>
                <tr>
                  {[
                    "Campaign",
                    "Status",
                    "Assignee",
                    "Flags",
                    "Launch · Local",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const flags = row.currentVersion?.precheckFlags,
                    count = Array.isArray(flags) ? flags.length : 0;
                  const high =
                    Array.isArray(flags) &&
                    flags.some(
                      (flag) =>
                        flag &&
                        typeof flag === "object" &&
                        "severity" in flag &&
                        flag.severity === "high",
                    );
                  return (
                    <tr
                      id={"row-" + row.id}
                      key={row.id}
                      className="hover:bg-teal-50/40"
                    >
                      <td className="min-w-56 max-w-80">
                        <Link
                          className="font-semibold text-teal-900 hover:underline break-words"
                          href={withQueue("/submissions/" + row.id, query)}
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
                      <td data-label="Status">
                        <Badge status={row.status} />
                      </td>
                      <td data-label="Assignee">
                        {row.assignee?.name || "Unassigned"}
                      </td>
                      <td data-label="Flags">
                        <span
                          className={
                            "flex items-center gap-1 " +
                            (high
                              ? "text-rose-800 font-semibold"
                              : count
                                ? "text-orange-800"
                                : "text-slate-600")
                          }
                        >
                          <Flag size={14} />
                          <span className="sr-only">Flags </span>
                          {count}
                          {high && " · High"}
                        </span>
                      </td>
                      <td
                        data-label="Launch · Local"
                        className="whitespace-nowrap"
                      >
                        <LocalTime date={row.launchDate} />
                        <div className="mt-1">
                          <LaunchBadge
                            status={row.status}
                            launch={row.launchDate}
                            now={now}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {(more || filter.page > 1) && (
          <nav
            aria-label="Queue pages"
            className="flex items-center justify-between border-t border-slate-200 p-5 text-sm font-semibold text-teal-800"
          >
            {filter.page > 1 ? (
              <Link href={pageLink(filter.page - 1)}>← Previous</Link>
            ) : (
              <span />
            )}
            <span className="text-slate-600">Page {filter.page}</span>
            {more ? (
              <Link href={pageLink(filter.page + 1)}>Next →</Link>
            ) : (
              <span />
            )}
          </nav>
        )}
        {!rows.length && (
          <div className="text-center border-t border-slate-100 p-9">
            <Inbox className="mx-auto text-teal-700 mb-3" size={30} />
            <h2 className="text-lg font-semibold">
              {empty
                ? "No submissions yet"
                : caughtUp
                  ? "You’re caught up"
                  : "No submissions match these filters"}
            </h2>
            <p className="mt-2 mb-5 text-sm text-slate-600">
              {empty
                ? reviewer
                  ? "New campaigns will appear here when they’re submitted."
                  : "Send your first campaign for compliance review."
                : caughtUp
                  ? "No campaigns are pending or in review."
                  : "Try a different status, product, assignee or launch window."}
            </p>
            {!empty ? (
              <Link className="primary" href="/queue?status=ALL">
                {caughtUp ? "View all submissions" : "Clear all filters"}
              </Link>
            ) : (
              !reviewer && (
                <Link className="primary" href="/submissions/new">
                  Create first submission
                </Link>
              )
            )}
          </div>
        )}
      </section>
    </>
  );
}
