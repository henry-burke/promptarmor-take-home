import { demoOrg } from "@/lib/server/limits";
import { LocalTime } from "@/app/local-time";
import { Preview, RefreshAsset } from "./preview";
import { Sample } from "./sample";
import { Comparison } from "./comparison";
import { queueQuery, withQueue } from "@/lib/review/navigation";
import { versionDecision } from "@/lib/review/history";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { checklist, type Flag } from "@/lib/review/rules";
import { products, channels, synthetic } from "@/lib/review/intake";
import Link from "next/link";
import { db, getVisibleSubmission, requireUser } from "@/lib/server/access";
import { Badge, LaunchBadge, label } from "../../../ui";
import { review } from "../../../actions";
import { Discussion } from "./discussion";
import { Decisions } from "./decisions";
import { Timeline } from "./timeline";

const notices: Record<string, string> = {
  asset:
    "We could not verify the snapshot. Request an updated file before approval.",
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
  const query = await searchParams;
  const user = await requireUser(),
    item = await getVisibleSubmission((await params).id, query.version);
  const queue = queueQuery(query);
  const path = "/submissions/" + item.id;
  const version = item.selected;
  const current = version.id === item.currentVersionId,
    closed = ["APPROVED", "REJECTED"].includes(item.status);
  const admin = user.role === "ADMIN";
  const writable = current && !closed && !admin;
  const reviewer = user.role === "REVIEWER",
    mine = item.assigneeId === user.id;
  const canDecide = writable && reviewer && mine && item.status === "IN_REVIEW";
  const people = await db().user.findMany({
    where: {
      role: "REVIEWER",
      organizationId: user.organizationId,
      active: true,
    },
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
  let asset: string | null | undefined = version.assetUrl;
  let image = false;
  if (version.assetKey) {
    const storage = createClient(await cookies()).storage.from(
      "campaign-assets",
    );
    const [signed, info] = await Promise.all([
      storage.createSignedUrl(version.assetKey, 300),
      storage.info(version.assetKey),
    ]);
    asset = signed.data?.signedUrl;
    const mime = info.data?.contentType;
    image = mime === "image/png" || mime === "image/jpeg";
  }
  const sample =
    user.organizationId === demoOrg &&
    !version.assetKey &&
    !!asset &&
    synthetic(asset);
  const notes = version.comments.map((c) => ({
    id: c.id,
    parentId: c.parentId,
    body: c.body,
    quote: c.quote,
    startOffset: c.startOffset,
    endOffset: c.endOffset,
    name: c.user.name,
    time: c.createdAt,
  }));
  const decision = versionDecision(version.events);
  const reason = decision?.reason;
  // Identify matching creatives without exposing storage keys in the client payload.
  const creatives = new Map<string | null, number>();
  const drafts = [...item.versions].reverse().map((v) => {
    const reference = v.assetDigest ?? v.assetKey ?? v.assetUrl;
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
        {current &&
          user.role === "SUBMITTER" &&
          item.status === "CHANGES_REQUESTED" && (
            <Link className="primary" href={withQueue(path + "/revise", queue)}>
              Revise submission
            </Link>
          )}
      </div>
      <p className="text-sm text-slate-600">
        {products[item.productLine]} · {channels[item.channel]} ·{" "}
        {item.submitter.name} · Launch <LocalTime date={item.launchDate} />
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
                {current
                  ? admin
                    ? "Administrator view"
                    : "Review closed"
                  : "Earlier version"}{" "}
                · Read-only
              </p>
            )}
            <div className="flex gap-4 flex-wrap text-teal-800 text-sm">
              {image && asset && (
                <Preview
                  key={version.id}
                  src={asset}
                  label={"Uploaded image · v" + version.versionNumber}
                />
              )}
              {sample ? (
                <Preview
                  key={version.id}
                  label={`Synthetic preview · ${channels[item.channel]} · v${version.versionNumber}`}
                >
                  <Sample
                    channel={item.channel}
                    product={item.productLine}
                    title={item.title}
                    copy={version.copyText}
                  />
                </Preview>
              ) : asset ? (
                <a
                  className="underline"
                  href={asset}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open creative
                  {version.assetUrl &&
                    " · " + new URL(version.assetUrl).hostname}
                  {version.assetKey ? " · link expires in 5 min" : ""}
                </a>
              ) : (
                <p>
                  Asset unavailable. <RefreshAsset />
                </p>
              )}
              {version.assetKey && asset && <RefreshAsset />}
              {version.sourceUrl && (
                <p className="text-sm">
                  Snapshot supplied for{" "}
                  <a
                    className="underline"
                    href={version.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {new URL(version.sourceUrl).hostname}
                  </a>
                  . Review the saved file.
                </p>
              )}
              {version.assetKey && (
                <details className="text-sm text-slate-600">
                  <summary className="cursor-pointer">
                    {version.scanStatus === "clean"
                      ? "Scan passed"
                      : "Unscanned demo file"}{" "}
                    · File evidence
                  </summary>
                  <p className="break-all font-mono text-xs py-2">
                    SHA-256{" "}
                    {version.assetDigest ?? "unavailable for legacy file"}
                  </p>
                </details>
              )}
              {version.targetUrl && (
                <a
                  className="underline"
                  href={version.targetUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open destination · {new URL(version.targetUrl).hostname}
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
        <aside className="min-w-0 space-y-5 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto lg:rounded-2xl">
          {admin &&
            current &&
            ["PENDING", "IN_REVIEW"].includes(item.status) && (
              <form action={action} className="panel p-5 space-y-4">
                <h2 className="font-bold">Manage assignment</h2>
                <label>
                  New reviewer
                  <select name="reviewer">
                    {others
                      .filter((p) => p.id !== item.assigneeId)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Reason for change
                  <textarea name="reason" required maxLength={2000} />
                </label>
                <div className="flex flex-wrap items-center gap-4">
                  {others.some((p) => p.id !== item.assigneeId) && (
                    <button name="intent" value="assign" className="primary">
                      Assign review
                    </button>
                  )}
                  {item.assigneeId && (
                    <button name="intent" value="release" className="underline">
                      Return to queue
                    </button>
                  )}
                </div>
              </form>
            )}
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
                title={item.title}
                available={Boolean(asset && (sample || version.assetDigest))}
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
