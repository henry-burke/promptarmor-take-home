export default function Loading() {
  return (
    <div role="status" className="space-y-6 motion-safe:animate-pulse">
      <span className="sr-only">Loading workspace…</span>
      <div className="h-8 w-52 bg-slate-200 rounded-xl" />
      <div className="panel p-6 grid gap-5">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="space-y-3 border-b border-slate-100 pb-4">
            <div className="rounded h-5 w-2/3 bg-slate-200" />
            <div className="rounded h-4 w-1/3 bg-slate-100" />
          </div>
        ))}
      </div>
    </div>
  );
}
