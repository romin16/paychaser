"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Loader2,
  ShieldAlert,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/state-views";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Textarea } from "@/components/ui/controls";
import {
  LANGUAGE_LABELS,
  formatActionLabel,
  formatIstDate,
  formatIstDateTime,
  formatPaise,
} from "@/lib/format";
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
  const [busyDecision, setBusyDecision] = useState<"approve" | "reject" | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [expandedTech, setExpandedTech] = useState<Record<string, boolean>>({});

  async function handleSingle(
    messageId: string,
    decision: "approve" | "reject",
    originalBody: string,
    isEscalationTask: boolean
  ) {
    setBusyId(messageId);
    setBusyDecision(decision);
    setError(null);
    setNotice(null);

    try {
      const currentBody = (editedBodies[messageId] ?? originalBody).trim();
      const payload =
        decision === "approve" && !isEscalationTask && currentBody !== originalBody.trim()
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
          ? isEscalationTask
            ? "Escalation approved — case moved to ESCALATED (no client message sent)."
            : "Draft approved and marked SENT."
          : isEscalationTask
            ? "Escalation task dismissed."
            : "Draft rejected."
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setBusyId(null);
      setBusyDecision(null);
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
      setNotice(`Approved ${data.approvedCount ?? 0} item(s).`);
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
            Review every drafted client message and internal escalation task before anything changes.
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
          title="No pending approvals"
          description="Only one pending draft or task is allowed per invoice. Press Run agent on the Dashboard to generate recommendations for eligible overdue invoices."
          action={
            <Link href="/" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Back to Dashboard
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {drafts.map((draft) => {
            const isBusy = busyId === draft.messageId || bulkBusy;
            const isEscalationTask = draft.action === "ESCALATE";
            const currentBody = editedBodies[draft.messageId] ?? draft.body;
            const isEdited = !isEscalationTask && currentBody.trim() !== draft.body.trim();
            const showTech = Boolean(expandedTech[draft.messageId]);

            return (
              <Card
                key={draft.messageId}
                className={isEscalationTask ? "border-purple-200 bg-purple-50/20" : undefined}
              >
                <CardHeader className="pb-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle>{draft.clientName}</CardTitle>
                        <StatusBadge status={draft.invoiceStatus} />
                        {isEscalationTask ? (
                          <Badge className="border-purple-300 bg-purple-100 text-[11px] text-purple-950">
                            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                            Internal task · No client message
                          </Badge>
                        ) : draft.action ? (
                          <Badge className="border-teal-200 bg-teal-50 text-[11px] font-medium text-teal-900">
                            {formatActionLabel(draft.action)}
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
                  {/* Plain-language Why */}
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/40 p-3 text-sm">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                      Why
                    </p>
                    <p className="mt-1 text-sm text-[var(--foreground)]">
                      {draft.reason || "Recommended based on overdue status and payment history."}
                    </p>
                  </div>

                  {isEscalationTask ? (
                    <div className="rounded-lg border border-purple-200 bg-purple-50/70 p-3.5 text-sm text-purple-950">
                      <p className="font-medium">Owner escalation task</p>
                      <p className="mt-0.5 text-xs text-purple-900">
                        Approving changes this invoice&apos;s status to <strong>ESCALATED</strong> and pauses automated reminders. No message is sent to the client.
                      </p>
                    </div>
                  ) : (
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
                  )}

                  {/* Collapsed Technical details */}
                  <div className="border-t border-[var(--border)] pt-3">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTech((prev) => ({
                          ...prev,
                          [draft.messageId]: !prev[draft.messageId],
                        }))
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                    >
                      {showTech ? (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      Technical details
                    </button>

                    {showTech ? (
                      <div className="mt-3 space-y-3 rounded-lg border border-[var(--border)] bg-[var(--muted)]/30 p-3 text-xs">
                        <div className="flex flex-wrap items-center gap-3">
                          <span>
                            <strong className="text-[var(--foreground)]">Source:</strong>{" "}
                            {draft.provider
                              ? (PROVIDER_LABELS[draft.provider] ?? draft.provider)
                              : "Unknown"}
                          </span>
                          <span>
                            <strong className="text-[var(--foreground)]">Action:</strong>{" "}
                            <code className="font-mono">{draft.action ?? "—"}</code>
                          </span>
                        </div>

                        {draft.fallbackReason ? (
                          <div className="rounded border border-amber-200 bg-amber-50 p-2 text-amber-950">
                            <span className="font-semibold">Provider fallback reason:</span>{" "}
                            <span className="break-all font-mono text-[11px]">
                              {draft.fallbackReason}
                            </span>
                          </div>
                        ) : null}

                        <div className="space-y-1">
                          <p className="font-semibold text-[var(--foreground)]">
                            Allowed actions computed by code
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {draft.allowedActions.length > 0 ? (
                              draft.allowedActions.map((act) => (
                                <span
                                  key={act}
                                  className="rounded border border-[var(--border)] bg-[var(--card)] px-2 py-0.5 text-[11px]"
                                >
                                  {formatActionLabel(act)}{" "}
                                  <code className="font-mono text-[10px] text-[var(--muted-foreground)]">
                                    ({act})
                                  </code>
                                </span>
                              ))
                            ) : (
                              <span className="text-[var(--muted-foreground)]">Not recorded</span>
                            )}
                          </div>
                        </div>

                        {draft.contextSeen ? (
                          <div className="space-y-1">
                            <p className="font-semibold text-[var(--foreground)]">
                              What the agent saw (phone number excluded)
                            </p>
                            <pre className="max-h-60 overflow-auto rounded-lg border border-[var(--border)] bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-zinc-100">
                              {JSON.stringify(draft.contextSeen, null, 2)}
                            </pre>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isBusy}
                      onClick={() =>
                        handleSingle(draft.messageId, "reject", draft.body, isEscalationTask)
                      }
                    >
                      {busyId === draft.messageId && busyDecision === "reject" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {busyId === draft.messageId && busyDecision === "reject"
                        ? isEscalationTask
                          ? "Dismissing..."
                          : "Rejecting..."
                        : isEscalationTask
                          ? "Dismiss task"
                          : "Reject"}
                    </Button>
                    <Button
                      size="sm"
                      disabled={isBusy || (!isEscalationTask && !currentBody.trim())}
                      onClick={() =>
                        handleSingle(draft.messageId, "approve", draft.body, isEscalationTask)
                      }
                    >
                      {busyId === draft.messageId && busyDecision === "approve" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {busyId === draft.messageId && busyDecision === "approve"
                        ? "Approving..."
                        : isEscalationTask
                          ? "Approve escalation"
                          : isEdited
                            ? "Save & Approve"
                            : "Approve"}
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
