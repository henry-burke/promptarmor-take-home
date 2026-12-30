import { requireRole } from "@/lib/server/access";
import { SubmissionForm } from "../submission-form";
export default async function New() {
  await requireRole("SUBMITTER");
  return (
    <>
      <p className="eyebrow">Campaign intake</p>
      <h1 className="heading">New submission</h1>
      <SubmissionForm />
    </>
  );
}
