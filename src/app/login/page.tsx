import { ArrowRight, ScanSearch, Send } from "lucide-react";
import { Brand } from "../ui";
import { login } from "../actions";
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <main className="min-h-screen grid place-items-center bg-[#0b2931] px-5 text-white">
      <div className="w-full max-w-lg space-y-8">
        <Brand />
        <section className="rounded-3xl bg-white text-slate-900 p-7 sm:p-10 shadow-2xl">
          <p className="eyebrow">ClearPath Financial</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight">
            Compliance workspace
          </h1>
          <p className="mt-2 mb-7 text-slate-600">
            Choose a demo role to continue.
          </p>
          {(await searchParams).error && (
            <p role="alert" className="text-red-800 mb-4">
              Unable to access this workspace. Please try again.
            </p>
          )}
          {process.env.DEMO_ENABLED === "true" ? (
            <form action={login} className="grid gap-3">
              {[
                {
                  role: "REVIEWER",
                  title: "Compliance Reviewer",
                  description: "Review campaigns and claim work",
                  Icon: ScanSearch,
                },
                {
                  role: "SUBMITTER",
                  title: "Affiliate Marketer",
                  description: "Track submissions and feedback",
                  Icon: Send,
                },
              ].map(({ role, title, description, Icon }) => (
                <button
                  key={role}
                  name="role"
                  value={role}
                  className="flex items-center gap-4 text-left border border-slate-200 rounded-xl p-4 hover:border-teal-600 hover:bg-teal-50"
                >
                  <Icon className="text-teal-700 shrink-0" />
                  <span>
                    <strong>{title}</strong>
                    <span className="block text-sm text-slate-500">
                      {description}
                    </span>
                  </span>
                  <ArrowRight size={18} className="ml-auto" />
                </button>
              ))}
            </form>
          ) : (
            <p>Demo sign-in is disabled.</p>
          )}
        </section>
        <p className="text-sm text-slate-300">
          Shared demo accounts · Use fictional campaign data only
        </p>
      </div>
    </main>
  );
}
