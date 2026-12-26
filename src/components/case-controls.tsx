"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Copy, ExternalLink, Link2, Loader2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";

export function PaymentLinkCard({
  fullPayUrl,
  payPath,
}: {
  fullPayUrl: string;
  payPath: string;
}) {
  const [copied, setCopied] = useState(false);
  const [displayUrl, setDisplayUrl] = useState(fullPayUrl);

  useEffect(() => {
    if (fullPayUrl.startsWith("http://localhost:3000/") && typeof window !== "undefined") {
      setDisplayUrl(`${window.location.origin}${payPath}`);
    }
  }, [fullPayUrl, payPath]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(displayUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3.5">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-950">
            <Link2 className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            Simulated payment link
          </p>
          <p className="truncate font-mono text-xs text-teal-900" title={displayUrl}>
            {displayUrl}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleCopy}>
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {copied ? "Copied" : "Copy link"}
          </Button>
          <Link href={payPath} className={buttonVariants({ size: "sm" })}>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Open pay page
          </Link>
        </div>
      </div>
    </div>
  );
}

export function ClearReviewButton({ invoiceId }: { invoiceId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClear() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/cases/${invoiceId}/review`, {
        method: "POST",
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setError(data.error || `Failed (HTTP ${res.status})`);
        return;
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1">
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={handleClear}
        className="border-rose-300 bg-white text-rose-900 hover:bg-rose-50"
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {busy ? "Clearing..." : "Clear review flag"}
      </Button>
      {error ? <p className="text-[11px] text-rose-800">{error}</p> : null}
    </div>
  );
}
