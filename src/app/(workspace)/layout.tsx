import { Navigation } from "./navigation";
import { LogOut } from "lucide-react";
import { requireUser } from "@/lib/server/access";
import { logout } from "../actions";
import { Brand } from "../ui";
export default async function Workspace({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser(),
    reviewer = user.role === "REVIEWER";
  return (
    <div className="min-h-screen md:grid md:grid-cols-[216px_minmax(0,1fr)]">
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-white focus:p-4">Skip to content</a>
      <aside className="bg-[#0b2931] text-white p-6">
        <Brand />
        <Navigation reviewer={reviewer} />
      </aside>
      <div className="min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 md:px-10 py-4 flex gap-5 items-center">
          <span className="hidden sm:block text-sm font-medium text-slate-500">
            ClearPath Financial
          </span>
          <div className="ml-auto text-right">
            <strong className="text-sm">{user.name}</strong>
            <p className="text-xs text-slate-500">
              {reviewer ? "Compliance Reviewer" : "Affiliate Marketer"}
            </p>
          </div>
          <form action={logout}>
            <button className="flex gap-2 items-center text-sm text-slate-600 hover:text-teal-800">
              <LogOut size={16} />
              Sign out
            </button>
          </form>
        </header>
        <main id="content" tabIndex={-1} className="p-6 md:p-10 max-w-7xl mx-auto">{children}</main>
      </div>
    </div>
  );
}
