"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCheck,
  Eye,
  Loader2,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/state-views";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Textarea } from "@/components/ui/controls";
import { LANGUAGE_LABELS, formatIstDate, formatIstDateTime, formatPaise } from "@/lib/format";
import type { ApprovalDraftItem } from "@/lib/queries";

const PROVIDER_LABELS: Record<string, string> = {
  sarvam: "Sarvam",
  openai: "OpenAI fallback",
  template: "Fixed template",
  cache: "Cached",
};

export function ApprovalsClient({ drafts }: { drafts: ApprovalDraftItem[] }) {
  const router = useRouter();
  const [editedBodies, setEditedBodies] = useState<Record<string, string>>(() =>
    Object.fromEntries(drafts.map((d) => [d.messageId, d.body]))
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [expandedContext, setExpandedContext] = useState<Record<string, boolean>>({});

  async function handleSingle(
    messageId: string,
    decision: "approve" | "reject",
    originalBody: string
  ) {
    setBusyId(messageId);
    setError(null);
    setNotice(null);

    try {
      const currentBody = (editedBodies[messageId] ?? originalBody).trim();
      const payload =
        decision === "approve" && currentBody !== originalBody.trim()
          ? { decision, body: currentBody }
          : { decision };

      const res = await fetch(`/api/approvals/${messageId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string; status?: string };
      if (!res.ok) {
        setError(data.error || `Request failed (HTTP ${res.status})`);
        return;
      }
      setNotice(
        decision === "approve"
          ? "Draft approved and marked SENT."
          : "Draft rejected."
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleApproveAll() {
    setBulkBusy(true);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch("/api/approvals/approve-all", { method: "POST" });
      const data = (await res.json()) as { error?: string; approvedCount?: number };
      if (!res.ok) {
        setError(data.error || `Approve all failed (HTTP ${res.status})`);
        return;
      }
      setNotice(`Approved ${data.approvedCount ?? 0} draft(s).`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
            Approvals
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Inspect what the agent saw, what it chose, and why before sending any message.
          </p>
        </div>
        <Button
          disabled={drafts.length === 0 || bulkBusy || busyId !== null}
          onClick={handleApproveAll}
        >
          {bulkBusy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
          )}
          Approve all ({drafts.length})
        </Button>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-950"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
          {notice}
        </div>
      ) : null}

      {drafts.length === 0 ? (
        <EmptyState
          title="No pending drafts"
          description="Only one pending draft is allowed per invoice. Press Run agent on the Dashboard to generate drafts for eligible overdue invoices."
          action={
            <Link href="/">
              <Button variant="outline" size="sm">
                Back to Dashboard
              </Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {drafts.map((draft) => {
            const isBusy = busyId === draft.messageId || bulkBusy;
            const currentBody = editedBodies[draft.messageId] ?? draft.body;
            const isEdited = currentBody.trim() !== draft.body.trim();
            const showContext = Boolean(expandedContext[draft.messageId]);

            return (
              <Card key={draft.messageId}>
                <CardHeader className="pb-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle>{draft.clientName}</CardTitle>
                        <StatusBadge status={draft.invoiceStatus} />
                        {draft.action ? (
                          <Badge className="border-teal-200 bg-teal-50 font-mono text-[11px] text-teal-900">
                            Chose: {draft.action}
                          </Badge>
                        ) : null}
                        {draft.provider ? (
                          <Badge className="border-[var(--border)] bg-[var(--muted)] text-[11px] text-[var(--foreground)]">
                            {PROVIDER_LABELS[draft.provider] ?? draft.provider}
                          </Badge>
                        ) : null}
                      </div>
                      <CardDescription className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono">{draft.invoiceNumber}</span>
                        <span>·</span>
                        <span>{LANGUAGE_LABELS[draft.language]}</span>
                        <span>·</span>
                        <span className="tabular-nums">{formatPaise(draft.outstandingPaise)}</span>
                        <span>·</span>
                        <span>Due {formatIstDate(draft.dueDate)}</span>
                        <span>·</span>
                        <span>Drafted {formatIstDateTime(draft.createdAt)} IST</span>
                      </CardDescription>
                    </div>
                    <Link
                      href={`/cases/${draft.invoiceId}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline whitespace-nowrap"
                    >
                      Open case
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* What it chose & why */}
                  <div className="grid grid-cols-1 gap-3 rounded-lg border border-[var(--border)] bg-[var(--muted)]/40 p-3 text-xs md:grid-cols-2">
                    <div className="space-y-1">
                      <p className="font-semibold text-[var(--foreground)]">Why the agent chose this</p>
                      <p className="text-[var(--muted-foreground)]">
                        {draft.reason || "No reason recorded."}
                      </p>
                      {draft.fallbackReason ? (
                        <p className="text-[11px] text-amber-800">
                          Fallback note: {draft.fallbackReason}
                        </p>
                      ) : null}
                    </div>
                    <div className="space-y-1.5">
                      <p className="font-semibold text-[var(--foreground)]">
                        Allowed actions computed by code
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {draft.allowedActions.length > 0 ? (
                          draft.allowedActions.map((act) => (
                            <span
                              key={act}
                              className="rounded border border-[var(--border)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[10px]"
                            >
                              {act}
                            </span>
                          ))
                        ) : (
                          <span className="text-[var(--muted-foreground)]">Not recorded</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* What the agent saw (sanitized — phone number never sent) */}
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedContext((prev) => ({
                          ...prev,
                          [draft.messageId]: !prev[draft.messageId],
                        }))
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--primary)] hover:underline"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      {showContext
                        ? "Hide what the agent saw"
                        : "Show what the agent saw (phone number excluded)"}
                    </button>

                    {showContext && draft.contextSeen ? (
                      <pre className="max-h-60 overflow-auto rounded-lg border border-[var(--border)] bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-zinc-100">
                        {JSON.stringify(draft.contextSeen, null, 2)}
                      </pre>
                    ) : null}
                  </div>

                  {/* Editable draft body */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor={`draft-${draft.messageId}`}
                      className="text-xs font-medium text-[var(--foreground)]"
                    >
                      Draft message {isEdited ? "(edited)" : ""}
                    </label>
                    <Textarea
                      id={`draft-${draft.messageId}`}
                      value={currentBody}
                      disabled={isBusy}
                      onChange={(e) =>
                        setEditedBodies((prev) => ({
                          ...prev,
                          [draft.messageId]: e.target.value,
                        }))
                      }
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => handleSingle(draft.messageId, "reject", draft.body)}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      Reject
                    </Button>
                    <Button
                      size="sm"
                      disabled={isBusy || !currentBody.trim()}
                      onClick={() => handleSingle(draft.messageId, "approve", draft.body)}
                    >
                      {busyId === draft.messageId ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {isEdited ? "Save & Approve" : "Approve"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
