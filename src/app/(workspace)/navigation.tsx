"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Inbox, Plus } from "lucide-react";

export function Navigation({ reviewer }: { reviewer: boolean }) {
  const path = usePathname();
  const style = "flex gap-3 items-center p-3 rounded-lg hover:bg-white/5 aria-[current=page]:bg-white/10";
  return (
    <nav aria-label="Workspace" className="mt-6 md:mt-12 flex gap-3 flex-wrap md:flex-col text-sm font-medium">
      <Link href="/queue" className={style} aria-current={path === "/queue" ? "page" : undefined}>
        <Inbox size={18} />
        {reviewer ? "Review queue" : "My submissions"}
      </Link>
      {!reviewer && (
        <Link href="/submissions/new" className={style}
          aria-current={path === "/submissions/new" ? "page" : undefined}>
          <Plus size={18} />
          New submission
        </Link>
      )}
    </nav>
  );
}
