"use client";
import { useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Maximize2, X } from "lucide-react";

export function RefreshAsset() {
  const router = useRouter();
  return <button type="button" className="underline text-teal-800" onClick={() => router.refresh()}>Renew link</button>;
}

export function Preview({
  label,
  children,
  src,
}: {
  label: string;
  children?: ReactNode;
  src?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failedSrc, setFailedSrc] = useState<string>();
  const failed = !!src && failedSrc === src;
  const [expanded, setExpanded] = useState(false);
  if (failed && !expanded)
    return <p>Image preview unavailable. Renew the link below.</p>;
  // Load signed images directly so no public image optimizer caches private files.
  const creative = src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={label}
      referrerPolicy="no-referrer"
      className="block mx-auto max-w-full"
      onError={() => setFailedSrc(src)}
    />
  ) : (
    children
  );
  return (
    <section aria-label="Creative preview" className="w-full min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-600">{label}</h3>
        <button
          type="button"
          aria-haspopup="dialog"
          className="inline-flex items-center gap-1.5 font-semibold hover:underline"
          onClick={() => {
            setExpanded(true);
            dialog.current?.showModal();
          }}
        >
          <Maximize2 size={14} />
          Expand creative
        </button>
      </div>
      <div className="max-h-96 overflow-auto rounded-xl border border-slate-200 bg-slate-50">
        {creative}
      </div>
      <dialog
        ref={dialog}
        aria-label={label}
        className="m-auto w-[95vw] max-w-4xl max-h-[90dvh] rounded-2xl shadow-2xl overflow-auto overscroll-contain backdrop:bg-slate-950/60"
        onClose={() => setExpanded(false)}
      >
        <div className="flex sticky top-0 z-10 bg-white border-b border-slate-200 items-center justify-between gap-2 px-5 py-3 text-sm text-slate-800">
          <strong>{label}</strong>
          <button
            type="button"
            aria-label="Close creative"
            onClick={() => dialog.current?.close()}
            className="rounded p-2 hover:bg-slate-100"
          >
            <X size={20} />
          </button>
        </div>
        {expanded &&
          (failed ? (
            <p className="p-5"><RefreshAsset /></p>
          ) : (
            creative
          ))}
      </dialog>
    </section>
  );
}
