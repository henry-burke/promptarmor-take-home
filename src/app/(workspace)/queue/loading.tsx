import Loading from "../loading";
export default function QueueLoading() {
  return (
    <>
      <div
        aria-hidden
        className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-6 motion-safe:animate-pulse"
      >
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="h-24 bg-slate-200 rounded-xl" />
        ))}
      </div>
      <Loading />
    </>
  );
}
