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
        <p className="whitespace-pre-wrap">{version?.copyText}</p>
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
