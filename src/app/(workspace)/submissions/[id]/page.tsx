import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import type { Flag } from "@/lib/review/rules";
import Link from "next/link";
import { getVisibleSubmission, requireUser } from "@/lib/server/access";
import { Badge, label } from "../../../ui";
import { claim } from "../../../actions";
export default async function Detail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser(),
    item = await getVisibleSubmission((await params).id),
    version = item.currentVersion;
  const flags = (version?.precheckFlags ?? []) as Flag[];
  const asset = version?.assetKey
    ? (
        await createClient(await cookies())
          .storage.from("campaign-assets")
          .createSignedUrl(version.assetKey, 300)
      ).data?.signedUrl
    : version?.assetUrl;
  return (
    <>
      <Link className="text-teal-800" href="/queue">
        ← Back to queue
      </Link>
      <h1 className="heading">{item.title}</h1>
      <section className="panel p-7 space-y-6">
        <Badge status={item.status} />
        <p>
          {label(item.productLine)} · {label(item.channel)} · Submitted by{" "}
          {item.submitter.name}
        </p>
        <p className="eyebrow">Campaign copy · v{version?.versionNumber}</p>
        <p className="whitespace-pre-wrap break-words">{version?.copyText}</p>
        <div className="flex flex-wrap gap-5 text-sm text-teal-800">
          {asset ? (
            <a
              className="underline"
              href={asset}
              target="_blank"
              rel="noreferrer"
            >
              Open creative{version?.assetKey ? " · link expires in 5 min" : ""}
            </a>
          ) : (
            <p>Asset unavailable. Refresh to retry.</p>
          )}
          {version?.targetUrl && (
            <a
              className="underline"
              target="_blank"
              rel="noreferrer"
              href={version.targetUrl}
            >
              Open destination
            </a>
          )}
        </div>
        <div className="border-t border-slate-200 pt-5 space-y-3">
          <h2 className="font-bold">
            Copy pre-check · {flags.length}{" "}
            {flags.length === 1 ? "flag" : "flags"}
          </h2>
          {!flags.length && (
            <p>No automated warnings. Human review is still required.</p>
          )}
          {flags.map((f) => (
            <section
              key={f.id}
              className="rounded-xl bg-amber-50 p-4 break-words"
            >
              <strong className="text-amber-950">
                {f.severity === "high" ? "High priority · " : ""}
                {f.message}
              </strong>
              {f.excerpt && <blockquote>“{f.excerpt}”</blockquote>}
              <p className="text-sm mt-1">{f.next}</p>
            </section>
          ))}
        </div>
        {version?.comments.map((c) => (
          <blockquote key={c.id} className="border-l-4 border-teal-600 pl-4">
            {c.body}
          </blockquote>
        ))}
        <p>Reviewer · {item.assignee?.name ?? "Unassigned"}</p>
        {user.role === "REVIEWER" &&
          item.status === "PENDING" &&
          !item.assigneeId && (
            <form action={claim.bind(null, item.id)}>
              <button className="bg-teal-800 text-white rounded-lg px-5 py-3">
                Claim review
              </button>
            </form>
          )}
      </section>
    </>
  );
}
