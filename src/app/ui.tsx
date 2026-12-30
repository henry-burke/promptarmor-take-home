import { Layers } from "lucide-react";
export function Brand() {
  return (
    <div className="flex items-center gap-3 font-bold text-xl tracking-tight">
      <Layers className="text-teal-300" size={30} />
      ClearPath
    </div>
  );
}
export const label = (s: string) =>
  s
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^./, (c) => c.toUpperCase());
export function Badge({ status }: { status: string }) {
  const color: Record<string, string> = {
    APPROVED: "bg-emerald-50 text-emerald-800",
    PENDING: "bg-amber-50 text-amber-900",
    CHANGES_REQUESTED: "bg-orange-50 text-orange-800",
    IN_REVIEW: "bg-blue-50 text-blue-800",
    REJECTED: "bg-red-50 text-red-800",
  };
  return (
    <span
      className={
        "inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap " +
        color[status]
      }
    >
      <span className="size-1.5 rounded-full bg-current" />
      {label(status)}
    </span>
  );
}
