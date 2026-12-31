import Link from "next/link";
import { Bell } from "lucide-react";
import { db, scope, requireUser } from "@/lib/server/access";
import { revalidatePath } from "next/cache";
import { LocalTime } from "../local-time";
import { eventText } from "@/lib/review/history";

async function markSeen() {
  "use server";
  const user = await requireUser();
  await db()
    .$executeRaw`INSERT INTO inbox_reads(owner,seen) VALUES (${user.id}::uuid,now()) ON CONFLICT(owner) DO UPDATE SET seen=now()`;
  revalidatePath("/queue", "layout");
}

export async function Inbox() {
  const user = await requireUser();
  const [events, [read], due] = await Promise.all([
    db().auditLog.findMany({
      where: {
        actorId: { not: user.id },
        version: { submission: await scope() },
      },
      select: {
        id: true,
        createdAt: true,
        action: true,
        metadata: true,
        submissionId: true,
        actor: { select: { name: true } },
        version: {
          select: {
            versionNumber: true,
            submission: { select: { title: true } },
          },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 10,
    }),
    db().$queryRaw<
      { seen: Date }[]
    >`SELECT seen FROM inbox_reads WHERE owner=${user.id}::uuid`,
    db().submission.count({
      where: {
        ...(await scope()),
        status: { in: ["IN_REVIEW", "PENDING", "CHANGES_REQUESTED"] },
        launchDate: { lt: new Date(new Date().getTime() + 48 * 3600000) },
      },
    }),
  ]);
  const unread = events.filter((e) => !read || e.createdAt > read.seen).length;
  return (
    <details className="sm:relative text-sm">
      <summary className="flex items-center gap-1 cursor-pointer p-2 rounded-lg hover:bg-slate-100">
        <Bell size={18} />
        <span className="sr-only">Notifications</span>
        {!!unread && (
          <span className="rounded-full bg-teal-800 px-2 text-white">
            {unread}
          </span>
        )}
      </summary>
      <section className="absolute z-30 sm:top-full right-4 sm:right-0 w-[min(85vw,24rem)] max-h-[65vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
        <h2 className="font-bold">Recent activity</h2>
        {!!due && (
          <p className="my-3 text-amber-900">
            {due} due soon or overdue ·{" "}
            <Link href="/queue?status=ALL&soon=1" className="underline">
              Upcoming
            </Link>{" "}
            ·{" "}
            <Link href="/queue?status=ALL&soon=late" className="underline">
              Overdue
            </Link>
          </p>
        )}
        {unread > 0 && (
          <form action={markSeen}>
            <button className="underline text-teal-800 min-h-10">
              Mark all as read
            </button>
          </form>
        )}
        {!events.length && (
          <p className="mt-3">No updates from teammates yet.</p>
        )}
        {events.map((e) => (
          <Link
            key={e.id}
            href={
              "/submissions/" +
              e.submissionId +
              "?version=" +
              e.version.versionNumber
            }
            className="block py-3 border-b border-slate-100 hover:bg-teal-50 break-words"
          >
            <strong>{e.version.submission.title}</strong>
            <br />
            {e.actor.name} {eventText(e, e.version.versionNumber, {})}
            <br />
            <span className="text-xs text-slate-600">
              <LocalTime date={e.createdAt} />
            </span>
          </Link>
        ))}
      </section>
    </details>
  );
}
