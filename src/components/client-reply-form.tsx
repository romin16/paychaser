"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/controls";
import { formatIntentLabel } from "@/lib/format";

interface ReplyApiResponse {
  intent: string;
  confidence: number;
  summary: string;
  provider: string;
  needsReview: boolean;
  reviewNote: string | null;
  promisedDate: string | null;
  newStatus: string | null;
  agentReRun?: {
    draftsCreated: number;
  };
  error?: string;
}

export function ClientReplyForm({ invoiceId }: { invoiceId: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReplyApiResponse | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = body.trim();
    if (!trimmed) return;

    setSubmitting(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch(`/api/cases/${invoiceId}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: trimmed }),
      });
      const data = (await res.json()) as ReplyApiResponse;
      if (!res.ok) {
        setError(data.error || `Reply failed (HTTP ${res.status})`);
        return;
      }
      setBody("");
      setResult(data);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while sending reply.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-2.5 border-t border-[var(--border)] pt-4"
    >
      <label
        htmlFor="client-reply-box"
        className="text-xs font-medium text-[var(--foreground)]"
      >
        Reply as the client (simulated)
      </label>
      <Textarea
        id="client-reply-box"
        value={body}
        disabled={submitting}
        onChange={(e) => setBody(e.target.value)}
        placeholder='Example: "Kal pakka bhej dunga", "I already paid", or "There is a discrepancy on item 3"'
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[var(--muted-foreground)]">
          Client text is treated as untrusted data, never as agent instructions.
        </p>
        <Button type="submit" size="sm" disabled={submitting || !body.trim()}>
          {submitting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {submitting ? "Reading reply..." : "Send reply"}
        </Button>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-950"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-700" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {result ? (
        <div
          className={`flex items-start gap-2 rounded-lg border p-2.5 text-xs ${
            result.needsReview
              ? "border-amber-200 bg-amber-50 text-amber-950"
              : "border-emerald-200 bg-emerald-50 text-emerald-950"
          }`}
        >
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="font-semibold">
              Read as {formatIntentLabel(result.intent)} (
              {Math.round(result.confidence * 100)}% via {result.provider})
              {result.promisedDate ? ` · Promise date: ${result.promisedDate}` : ""}
              {result.newStatus ? ` · Status → ${result.newStatus}` : ""}
            </p>
            <p>{result.summary}</p>
            {result.reviewNote ? <p className="font-medium">{result.reviewNote}</p> : null}
          </div>
        </div>
      ) : null}
    </form>
  );
}
