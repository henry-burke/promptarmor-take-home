import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/server/access";
import { demoOrg } from "@/lib/server/limits";
import { createClient } from "@/utils/supabase/server";
import { verify } from "../account";
import { logout } from "../actions";
import { Enroll } from "./enroll";

export default async function Verify({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (process.env.DEMO_ENABLED === "true") redirect("/login");
  const auth = createClient(await cookies()).auth;
  const {
    data: { user },
  } = await auth.getUser();
  if (
    !user ||
    !(await db().user.findFirst({
      where: { id: user.id, active: true, organizationId: { not: demoOrg } },
    }))
  )
    redirect("/login");
  const factor = user.factors?.find(
    (f) => f.status === "verified" && f.factor_type === "totp",
  );
  const { error } = await searchParams;
  return (
    <main className="mx-auto max-w-md p-5 mt-16">
      <section className="panel p-6 space-y-5">
        <h1 className="text-2xl font-bold">Verify your identity</h1>
        {error && (
          <p role="alert">
            {error === "limit"
              ? "Wait a minute before trying again."
              : "Check your code and try again."}
          </p>
        )}
        {factor ? (
          <form action={verify} className="space-y-4">
            <Code id={factor.id} />
          </form>
        ) : (
          <Enroll />
        )}
        <form action={logout}>
          <button className="underline">Sign out</button>
        </form>
      </section>
    </main>
  );
}
function Code({ id }: { id: string }) {
  if (process.env.DEMO_ENABLED === "true") redirect("/login");
  return (
    <>
      <input type="hidden" name="factorId" value={id} />
      <label>
        Authenticator code
        <input
          name="code"
          required
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9]{6}"
        />
      </label>
      <button className="primary">Verify</button>
    </>
  );
}
