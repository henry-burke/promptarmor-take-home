"use client";
import { withQueue } from "@/lib/review/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { channels, products, limit, fileType } from "@/lib/review/intake";
import { ScanText, ArrowRight } from "lucide-react";
type Previous = {
  id: string;
  submissionId: string;
  versionNumber: number;
  copyText: string;
  assetUrl: string | null;
  targetUrl: string | null;
};
export function SubmissionForm({
  previous,
  queue = "",
}: {
  previous?: Previous;
  queue?: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState(
      previous && !previous.assetUrl ? "keep" : "link",
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const dirty = useRef(false);
  const [assetLink, setAssetLink] = useState(previous?.assetUrl ?? "");
  const [length, setLength] = useState(previous?.copyText.length ?? 0);
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (dirty.current) event.preventDefault();
    }
    function leave(event: MouseEvent) {
      if (!dirty.current || event.defaultPrevented || event.button !== 0 ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element && event.target.closest("a");
      if (!link || link.target || link.hash === "#content") return;
      if (!confirm("Discard your unsaved campaign edits?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", leave, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", leave, true);
    };
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    if (previous) {
      data.set("submissionId", previous.submissionId);
      data.set("previousVersionId", previous.id);
    } else {
      const time = new Date(String(data.get("launchDate")));
      if (!(time.getTime() > Date.now()))
        return setError("Choose a future launch time.");
      data.set("launchDate", time.toISOString());
      data.set("requestId", requestId);
    }
    const asset = data.get("asset");
    if (asset instanceof File && asset.size > limit)
      return setError("Choose a file up to 5 MB.");

    setBusy(true);
    setError("");
    try {
      // Keep larger multipart requests below the serverless ingress limit.
      if (asset instanceof File && asset.size > 4 * 1024 * 1024) {
        const signature = new Uint8Array(await asset.slice(0, 8).arrayBuffer());
        if (fileType(signature) !== asset.type) {
          setError("Choose a valid PNG, JPEG or PDF.");
          setBusy(false);
          return;
        }
        const { createClient } = await import("@/utils/supabase/client");
        const client = createClient();
        const {
          data: { user },
        } = await client.auth.getUser();
        if (!user) {
          router.push("/login");
          return;
        }
        const uploadId = crypto.randomUUID();
        const { error } = await client.storage
          .from("campaign-assets")
          .upload(user.id + "/" + uploadId, asset, {
            contentType: asset.type,
            upsert: false,
          });
        if (error) {
          setError("Upload failed. Retry or use an HTTPS link.");
          setBusy(false);
          return;
        }
        data.delete("asset");
        data.set("uploadId", uploadId);
      }
      const response = await fetch("/api/submissions", {
        method: "POST",
        body: data,
      });
      if (response.redirected) {
        router.push("/login");
        return;
      }
      if (response.status === 413) {
        setError("File too large. Choose a smaller file or use an HTTPS link.");
        setBusy(false);
        return;
      }
      const result = await response.json();
      if (response.ok) {
        dirty.current = false;
        window.location.replace(withQueue("/submissions/" + result.id, queue));
        return;
      }
      setError(result.error);
    } catch {
      setError("Could not submit. Check your connection and retry.");
    }
    setBusy(false);
  }
  return (
    <form method="post" encType="multipart/form-data" action="/api/submissions"
      onChange={() => { dirty.current = true; }} onSubmit={submit}
      aria-busy={busy} className="max-w-4xl">
      <fieldset disabled={busy} className="min-w-0 space-y-6">
        <noscript>Enable JavaScript to submit this campaign.</noscript>
        {!previous && (
          <section className="panel p-6 grid sm:grid-cols-2 gap-5">
            <h2 className="sm:col-span-2 text-lg font-semibold">
              Campaign details
            </h2>
            <label>
              Campaign title
              <input
                name="title"
                placeholder="Spring rewards campaign"
                required
                maxLength={140}
              />
            </label>
            <label>
              Target launch · local time
              <input type="datetime-local" name="launchDate" required />
            </label>
            <label>
              Product line
              <select name="productLine" defaultValue="" required>
                <option value="" disabled>
                  Select product
                </option>
                {options(products)}
              </select>
            </label>
            <label>
              Channel
              <select name="channel" defaultValue="" required>
                <option value="" disabled>
                  Select channel
                </option>
                {options(channels)}
              </select>
            </label>
          </section>
        )}
        <section className="panel p-6 space-y-5">
          <label>
            <span className="flex justify-between">Campaign copy
              <span className="font-normal text-slate-600 tabular-nums">{length} / 20,000</span>
            </span>
            <textarea
              name="copyText"
              onChange={(event) => setLength(event.target.value.length)}
              defaultValue={previous?.copyText}
              required
              rows={6}
              maxLength={20000}
              placeholder="Paste the full copy, including disclosures…"
            />
          </label>
          <p className="flex items-start gap-2 text-sm text-teal-800">
            <ScanText size={18} className="shrink-0" />
            Only pasted copy is scanned for risky claims and missing disclosures.
            Reviewers check files and links manually.
          </p>
          <fieldset>
            <legend className="text-sm font-semibold mb-2">Creative asset</legend>
            <div className="flex flex-wrap gap-5 mb-3">
              {(previous && !previous.assetUrl
                ? ["keep", "link", "upload"]
                : ["link", "upload"]
              ).map((v) => (
                <label key={v}>
                  <input
                    type="radio"
                    value={v}
                    checked={mode === v}
                    onChange={() => setMode(v)}
                    name="source"
                  />{" "}
                  {v === "keep"
                    ? "Keep current upload"
                    : v === "link"
                      ? "HTTPS link"
                      : "Upload file"}
                </label>
              ))}
            </div>
            {mode === "keep" ? null : mode === "link" ? (
              <input
                required
                aria-label="Asset URL"
                type="url"
                name="assetUrl"
                value={assetLink}
                onChange={(event) => setAssetLink(event.target.value)}
                placeholder="https://…"
              />
            ) : (
              <label>
                PNG, JPEG or PDF · up to 5 MB
                <input
                  name="asset"
                  required
                  type="file"
                  accept="image/png,image/jpeg,application/pdf"
                />
              </label>
            )}
          </fieldset>
          <label>
            Destination URL (optional)
            <input
              type="url"
              name="targetUrl"
              defaultValue={previous?.targetUrl ?? ""}
              placeholder="https://…"
            />
          </label>
        </section>
        {error && (
          <p role="alert" className="text-red-800 bg-red-50 p-4 rounded-lg">
            {error}
          </p>
        )}
        <div className="flex gap-6 justify-end items-center">
          <Link
            href={
              previous
                ? withQueue("/submissions/" + previous.submissionId, queue)
                : "/queue"
            }
          >
            Cancel
          </Link>
          <button disabled={busy} className="primary">
            {busy
              ? "Submitting…"
              : previous
                ? "Resubmit v" + (previous.versionNumber + 1)
                : "Submit for review"}
            <ArrowRight size={17} />
          </button>
        </div>
      </fieldset>
    </form>
  );
}
function options(values: Record<string, string>) {
  return Object.entries(values).map(([key, name]) => (
    <option key={key} value={key}>
      {name}
    </option>
  ));
}
