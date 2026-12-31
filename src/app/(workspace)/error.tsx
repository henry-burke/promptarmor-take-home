"use client";

import Link from "next/link";

export default function WorkspaceError({ error, reset }: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section role="alert" className="panel max-w-lg space-y-4 p-6">
      <h1 className="text-xl font-bold">We couldn’t load this workspace</h1>
      <p>Try again. If you just submitted a change, check the queue before sending it again.</p>
      {error.digest && <p className="text-sm text-slate-600">Reference {error.digest}</p>}
      <div className="flex gap-5 items-center">
        <button className="primary" onClick={reset}>Try again</button>
        <Link className="underline" href="/queue">Back to queue</Link>
      </div>
    </section>
  );
}
