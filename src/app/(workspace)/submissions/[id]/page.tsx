import { Comparison } from "./comparison";
import { queueQuery, withQueue } from "@/lib/review/navigation";
import { versionDecision } from "@/lib/review/history";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { checklist, type Flag } from "@/lib/review/rules";
import { products, channels } from "@/lib/review/intake";
import Link from "next/link";
import { db, getVisibleSubmission, requireUser } from "@/lib/server/access";
import { Badge, LaunchBadge, label } from "../../../ui";
import { review } from "../../../actions";
import { Discussion } from "./discussion";
import { Decisions } from "./decisions";
import { Timeline, time } from "./timeline";

const notices: Record<string, string> = {
  stale:
    "This review changed in another session. Your action wasn’t saved. Check the latest version, status and reviewer below.",
  rationale:
    "Explain why approval is appropriate despite the high-severity findings.",
  reason: "Provide a reason to request changes or reject.",
  flags: "Acknowledge all flagged claims before approval.",
  checklist: "Complete every checklist item before approval.",
  invalid: "Check your input and try again on this version.",
};
export default async function Detail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requireUser(),
    item = await getVisibleSubmission((await params).id);
  const query = await searchParams;
  const queue = queueQuery(query);
  const path = "/submissions/" + item.id;
  const version = item.versions.find((v) =>
    query.version
      ? String(v.versionNumber) === query.version
      : v.id === item.currentVersionId,
  );
  if (!version) notFound();
  const current = version.id === item.currentVersionId,
    closed = ["APPROVED", "REJECTED"].includes(item.status);
  const writable = current && !closed;
  const reviewer = user.role === "REVIEWER",
    mine = item.assigneeId === user.id;
  const canDecide = writable && reviewer && mine && item.status === "IN_REVIEW";
  const people = await db().user.findMany({
    where: { role: "REVIEWER" },
    select: { id: true, name: true },
  });
  const others = people.filter((p) => p.id !== user.id);
  const action = review.bind(null, queue, {
    id: item.id,
    status: item.status,
    assigneeId: item.assigneeId,
    versionId: version.id,
  });
  const flags = (version.precheckFlags ?? []) as Flag[];
  const asset = version.assetKey
    ? (
        await createClient(await cookies())
          .storage.from("campaign-assets")
          .createSignedUrl(version.assetKey, 300)
      ).data?.signedUrl
    : version.assetUrl;
  const sample =
    asset === "https://example.com/" || asset === "https://example.com/revised";
  const notes = version.comments.map((c) => ({
    id: c.id,
    parentId: c.parentId,
    body: c.body,
    quote: c.quote,
    startOffset: c.startOffset,
    endOffset: c.endOffset,
    name: c.user.name,
    time: time(c.createdAt),
  }));
  const decision = versionDecision(version.events);
  const reason = decision?.reason;
  // Identify matching creatives without exposing storage keys in the client payload.
  const creatives = new Map<string | null, number>();
  const drafts = [...item.versions].reverse().map((v) => {
    const reference = v.assetKey ?? v.assetUrl;
    if (!creatives.has(reference)) creatives.set(reference, creatives.size);
    const outcome = versionDecision(v.events);
    return {
      number: v.versionNumber,
      copy: v.copyText,
      flags: (v.precheckFlags ?? []) as Flag[],
      ruleset: v.rulesetId,
      status:
        v.id === item.currentVersionId
          ? item.status
          : (outcome?.to ?? "SUPERSEDED"),
      reason: outcome?.reason,
      creative: creatives.get(reference)!,
      destination: v.targetUrl,
    };
  });
  const latest = item.versions.find((v) => v.id === item.currentVersionId);
  const historicalReviewer = version.events.find(
    (e) =>
      e.action === "STATUS_CHANGED" &&
      (e.metadata as { to?: string }).to === decision?.to,
  )?.actor.name;
  return (
    <>
      <Link
        className="text-sm text-teal-800"
        href={withQueue("/queue", queue) + "#row-" + item.id}
      >
        ← Back to queue
      </Link>
      <div className="flex items-center gap-4 flex-wrap my-4">
        <h1 className="text-3xl font-bold break-words">{item.title}</h1>
        {current ? (
          <Badge status={item.status} />
        ) : (
          <>
            <Badge status={decision?.to ?? "SUPERSEDED"} />
            <span className="text-sm text-slate-500">
              v{version.versionNumber} · Superseded
            </span>
          </>
        )}
        {current && (
          <LaunchBadge status={item.status} launch={item.launchDate} />
        )}
        {drafts.length > 1 && (
          <Comparison
            key={version.id + ":" + drafts.length}
            drafts={drafts}
            selected={version.versionNumber}
          />
        )}
        {current && !reviewer && item.status === "CHANGES_REQUESTED" && (
          <Link className="primary" href={withQueue(path + "/revise", queue)}>
            Revise submission
          </Link>
        )}
      </div>
      <p className="text-sm text-slate-600">
        {products[item.productLine]} · {channels[item.channel]} ·{" "}
        {item.submitter.name} · Launch {time(item.launchDate)}
      </p>
      {query.notice && Object.hasOwn(notices, query.notice) && (
        <p className="mt-4 bg-amber-50 text-amber-900 p-4" role="alert">
          {notices[query.notice]}
        </p>
      )}
      {!current && latest && (
        <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm">
          This draft was superseded.{" "}
          <Link
            className="font-semibold text-teal-800 underline"
            href={withQueue(path, queue)}
          >
            Latest version · v{latest.versionNumber} · {label(item.status)}
          </Link>
        </p>
      )}
      {reason && (
        <p className="mt-4 border-l-4 border-orange-400 bg-orange-50 p-4 break-words">
          <strong>
            {decision?.to === "APPROVED"
              ? "Approval rationale"
              : "Reviewer feedback"}{" "}
            · v{version.versionNumber}
          </strong>
          <br />
          {reason}
        </p>
      )}
      <div className="grid lg:grid-cols-[1.15fr_1fr] items-start gap-6 mt-6">
        <div className="min-w-0 space-y-5">
          <section className="panel p-6 space-y-4">
            <div className="flex justify-between flex-wrap gap-3 items-center">
              <h2 className="eyebrow">
                Campaign copy · v{version.versionNumber}
              </h2>
              <nav aria-label="Versions" className="flex gap-1 flex-wrap">
                {item.versions.map((v) => (
                  <Link
                    key={v.id}
                    href={withQueue(path, queue, {
                      version: String(v.versionNumber),
                    })}
                    aria-current={v.id === version.id ? "page" : undefined}
                    className={
                      "px-3 py-1 rounded-md text-sm " +
                      (v.id === version.id
                        ? "bg-teal-800 text-white"
                        : "bg-slate-100")
                    }
                  >
                    v{v.versionNumber}
                    {v.id === item.currentVersionId ? " · Latest" : ""}
                  </Link>
                ))}
              </nav>
            </div>
            {!writable && (
              <p className="text-sm text-slate-600">
                {current ? "Review closed" : "Earlier version"} · Read-only
              </p>
            )}
            <div className="flex gap-4 flex-wrap text-teal-800 text-sm">
              {sample ? (
                <details className="w-full">
                  <summary className="cursor-pointer font-semibold">
                    Preview sample creative
                  </summary>
                  <div className="mt-3 bg-[#0b2931] text-white rounded-xl p-6">
                    <p className="text-teal-200 font-semibold">
                      ClearPath Financial · {channels[item.channel]}
                    </p>
                    <h3 className="mt-5 text-2xl font-semibold">
                      {item.title}
                    </h3>
                    <p className="mt-3 whitespace-pre-wrap leading-relaxed">
                      {version.copyText}
                    </p>
                    <p className="mt-6 text-teal-200 text-xs">
                      {products[item.productLine]} · Sample v
                      {version.versionNumber}
                    </p>
                  </div>
                  <p className="mt-2 text-xs text-slate-600">
                    Illustration generated from this version’s copy. The saved
                    URL is a{" "}
                    <a
                      className="underline"
                      target="_blank"
                      rel="noreferrer"
                      href={asset}
                    >
                      placeholder
                    </a>
                    .
                  </p>
                </details>
              ) : asset ? (
                <a
                  className="underline"
                  href={asset}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open creative
                  {version.assetKey ? " · link expires in 5 min" : ""}
                </a>
              ) : (
                <p>Asset unavailable. Refresh to retry.</p>
              )}
              {version.targetUrl && (
                <a
                  className="underline"
                  href={version.targetUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open destination
                </a>
              )}
            </div>
            <Discussion
              key={version.id + item.status}
              copy={version.copyText}
              flags={flags}
              notes={notes}
              action={writable ? action : undefined}
            />
          </section>
        </div>
        <aside className="min-w-0 space-y-5">
          <section className="panel p-5 space-y-3">
            <p className="text-sm">
              Reviewer ·{" "}
              <strong>
                {current
                  ? (item.assignee?.name ?? "Unassigned")
                  : (historicalReviewer ?? "Not recorded")}
              </strong>
            </p>
            {writable &&
              reviewer &&
              item.status === "PENDING" &&
              (!item.assigneeId || mine) && (
                <form action={action}>
                  <input type="hidden" name="intent" value="claim" />
                  <button className="primary">
                    {mine ? "Resume review" : "Claim review"}
                  </button>
                </form>
              )}
            {canDecide && others.length > 0 && (
              <form action={action} className="flex gap-2 items-end">
                <input type="hidden" name="intent" value="assign" />
                <label>
                  Transfer to
                  <select required name="reviewer">
                    {others.map((p) => (
                      <option value={p.id} key={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="primary">Reassign</button>
              </form>
            )}
          </section>
          <section className="panel p-5 space-y-3">
            <h2 className="font-bold">
              Copy pre-check · {flags.length}{" "}
              {flags.length === 1 ? "flag" : "flags"}
            </h2>
            <p className="text-xs text-slate-500">
              Ruleset · {version.rulesetId}
            </p>
            {!flags.length && (
              <p className="text-sm">
                No automated warnings. Human review is still required.
              </p>
            )}
            {flags.map((f) => (
              <div
                key={f.id}
                className="rounded-xl bg-amber-50 p-4 text-sm break-words"
              >
                <strong className="text-amber-950">
                  {f.severity === "high" ? "High priority · " : ""}
                  {f.message}
                </strong>
                <p className="my-1 font-mono text-xs">Rule · {f.id}</p>
                {f.why && <p>{f.why}</p>}
                {f.excerpt && <blockquote>“{f.excerpt}”</blockquote>}
                <p className="mt-1">{f.next}</p>
              </div>
            ))}
          </section>
          {canDecide ? (
            <section className="panel p-5">
              <Decisions
                key={version.id}
                number={version.versionNumber}
                action={action}
                checks={checklist(item.productLine)}
                flagged={!!flags.length}
                requiresRationale={flags.some((f) => f.severity === "high")}
              />
            </section>
          ) : (
            reviewer &&
            writable && (
              <section className="panel p-5">
                <h2 className="font-bold">Compliance checklist</h2>
                <ul className="list-disc pl-5 text-sm space-y-2 my-3">
                  {Object.values(checklist(item.productLine)).map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
                <p className="text-xs text-slate-500">
                  Only the assigned reviewer can decide an active review.
                </p>
              </section>
            )
          )}
        </aside>
      </div>
      <Timeline
        queue={queue}
        people={Object.fromEntries(people.map((p) => [p.id, p.name]))}
        events={item.versions.flatMap((v) =>
          v.events.map((e) => ({ ...e, number: v.versionNumber })),
        )}
      />
    </>
  );
}
