import { demoOrg } from "@/lib/server/limits";
import { readDraft } from "@/lib/server/drafts";
import { requireRole } from "@/lib/server/access";
import { SubmissionForm } from "../submission-form";
export default async function New() {
  const user = await requireRole("SUBMITTER");
  return (
    <>
      <p className="eyebrow">Campaign intake</p>
      <h1 className="heading">New submission</h1>
      <SubmissionForm
        demo={user.organizationId === demoOrg}
        draft={await readDraft("new")}
      />
    </>
  );
}
