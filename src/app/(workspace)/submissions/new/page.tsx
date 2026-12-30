import { requireRole } from "@/lib/server/access";
import Link from "next/link";
export default async function New() {
  await requireRole("SUBMITTER");
  return (
    <>
      <h1 className="heading">New submission</h1>
      <section className="panel p-6">
        Campaign intake is not available yet.{" "}
        <Link className="underline" href="/queue">
          Return to my submissions
        </Link>
      </section>
    </>
  );
}
