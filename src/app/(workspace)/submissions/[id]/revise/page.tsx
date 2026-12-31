import { queueQuery, withQueue } from "@/lib/review/navigation";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getVisibleSubmission, requireRole } from "@/lib/server/access";
import { products, channels } from "@/lib/review/intake";
import { SubmissionForm } from "../../submission-form";
import { time } from "../timeline";

export default async function Revise({
  params,
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
  params: Promise<{ id: string }>;
}) {
  await requireRole("SUBMITTER");
  const item = await getVisibleSubmission((await params).id);
  const queue = queueQuery(await searchParams);
  const path = "/submissions/" + item.id;
  if (item.status !== "CHANGES_REQUESTED") redirect(withQueue(path, queue));
  const version = item.versions.find((v) => v.id === item.currentVersionId);
  if (!version) notFound();
  const event = version.events.find(
    (e) =>
      e.action === "STATUS_CHANGED" &&
      (e.metadata as { to?: string }).to === "CHANGES_REQUESTED",
  );
  const reason = (event?.metadata as { reason?: string } | undefined)?.reason;
  return (
    <div className="max-w-4xl">
      <Link
        className="text-sm text-teal-800"
        href={withQueue(path, queue, {
          version: String(version.versionNumber),
        })}
      >
        ← View v{version.versionNumber} and discussion
      </Link>
      <h1 className="heading">Revise {item.title}</h1>
      <p className="mb-5 text-sm">
        {products[item.productLine]} · {channels[item.channel]} · Launch{" "}
        {time(item.launchDate)}
      </p>
      <section className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-5 space-y-3">
        <h2 className="font-semibold">
          Changes requested on v{version.versionNumber}
        </h2>
        <p className="whitespace-pre-wrap">
          {reason || "Check the discussion before resubmitting."}
        </p>
        {version.comments
          .filter((c) => c.userId !== item.submitterId && c.body !== reason)
          .map((c) => (
            <div
              key={c.id}
              className="border-l-2 pl-3 border-amber-400 text-sm"
            >
              {c.quote && (
                <blockquote className="italic">“{c.quote}”</blockquote>
              )}
              {c.body}
            </div>
          ))}
      </section>
      <SubmissionForm
        key={version.id}
        queue={queue}
        previous={{
          id: version.id,
          submissionId: item.id,
          versionNumber: version.versionNumber,
          copyText: version.copyText,
          assetUrl: version.assetUrl,
          targetUrl: version.targetUrl,
        }}
      />
    </div>
  );
}
