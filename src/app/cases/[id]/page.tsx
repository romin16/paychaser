import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  MessageSquare,
  Shield,
  TrendingUp,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { ClearReviewButton, PaymentLinkCard } from "@/components/case-controls";
import { ClientReplyForm } from "@/components/client-reply-form";
import { EmptyState, ErrorState } from "@/components/state-views";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  LANGUAGE_LABELS,
  buildPayLink,
  formatActionLabel,
  formatActorLabel,
  formatEventTypeLabel,
  formatIstDate,
  formatIstDateTime,
  formatPaise,
  formatStatusLabel,
} from "@/lib/format";
import { getCaseData } from "@/lib/queries";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function CaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  let data;
  let loadError: string | null = null;
  try {
    data = await getCaseData(id);
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Failed to load case from Postgres.";
  }

  if (loadError) {
    return (
      <AppShell>
        <div className="space-y-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 py-1.5 text-sm font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Dashboard
          </Link>
          <ErrorState title="Database error" message={loadError} />
        </div>
      </AppShell>
    );
  }

  if (!data) {
    return (
      <AppShell>
        <div className="space-y-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 py-1.5 text-sm font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Dashboard
          </Link>
          <EmptyState
            title="Case not found"
            description={`No invoice matched ID "${id}". Check the priority queue on the dashboard.`}
            action={
              <Link href="/" className={buttonVariants({ variant: "outline", size: "sm" })}>
                Go to Dashboard
              </Link>
            }
          />
        </div>
      </AppShell>
    );
  }

  const decisionMessages = data.messages.filter((m) => m.action || m.reason);
  const visibleChatMessages = data.messages.filter(
    (m) => !(m.action === "ESCALATE" && m.status !== "SENT")
  );

  return (
    <AppShell simNow={data.settings.sim_now}>
      <div className="space-y-6">
        <div className="space-y-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 py-1.5 text-sm font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Dashboard
          </Link>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
                  {data.client.name}
                </h1>
                <StatusBadge status={data.invoice.status} />
                {data.invoice.needsReview ? (
                  <Badge className="border-rose-300 bg-rose-50 text-rose-900">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    Needs review
                  </Badge>
                ) : null}
              </div>
              <p className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
                <span className="font-mono">{data.invoice.number}</span>
                <span>·</span>
                <span>{LANGUAGE_LABELS[data.client.language]}</span>
                <span>·</span>
                <span>Due {formatIstDate(data.invoice.dueDate)}</span>
                <span>·</span>
                <span>
                  History: {data.client.pastLate}/{data.client.pastInvoices} late
                </span>
              </p>
              {data.invoice.needsReview ? (
                <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-950">
                  <span>
                    <strong>Flagged for review:</strong>{" "}
                    {data.invoice.needsReviewReason || "Please inspect this case before taking action."}
                  </span>
                  <ClearReviewButton invoiceId={data.invoice.id} />
                </div>
              ) : null}
            </div>

            <div className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-left sm:text-right">
              <p className="text-[11px] text-[var(--muted-foreground)]">Outstanding</p>
              <p className="text-lg font-semibold tabular-nums">
                {formatPaise(data.invoice.outstandingPaise)}
              </p>
            </div>
          </div>

          <PaymentLinkCard
            fullPayUrl={buildPayLink(data.invoice.payToken)}
            payPath={`/pay/${data.invoice.payToken}`}
          />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Simulated chat inbox & reply box */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                Simulated inbox
              </CardTitle>
              <CardDescription>
                Outbound approved reminders and inbound client replies ({LANGUAGE_LABELS[data.client.language]}).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {visibleChatMessages.length === 0 ? (
                <EmptyState
                  title="No messages yet"
                  description="Approved reminders and simulated client replies will appear here."
                />
              ) : (
                <div className="space-y-3">
                  {visibleChatMessages.map((msg) => {
                    const isOutbound = msg.direction === "OUTBOUND";
                    return (
                      <div
                        key={msg.id}
                        className={cn(
                          "flex flex-col gap-1",
                          isOutbound ? "items-end" : "items-start"
                        )}
                      >
                        <div
                          className={cn(
                            "max-w-[90%] rounded-xl border px-3.5 py-2.5 text-sm sm:max-w-[80%]",
                            isOutbound
                              ? "border-teal-200 bg-teal-50 text-teal-950"
                              : "border-[var(--border)] bg-[var(--muted)]/60 text-[var(--foreground)]"
                          )}
                        >
                          <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[var(--muted-foreground)]">
                            <span>{isOutbound ? "Agent (sent)" : "Client"}</span>
                            <span>·</span>
                            <span className="font-mono">{msg.status}</span>
                            {msg.action ? (
                              <>
                                <span>·</span>
                                <span>{formatActionLabel(msg.action)}</span>
                              </>
                            ) : null}
                            {msg.needsReview ? (
                              <Badge className="border-rose-300 bg-rose-50 px-1.5 py-0 text-[10px] text-rose-900">
                                Needs review
                              </Badge>
                            ) : null}
                          </div>
                          <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                          {msg.reviewNote ? (
                            <p className="mt-1.5 text-xs font-medium text-rose-800">
                              {msg.reviewNote}
                            </p>
                          ) : null}
                        </div>
                        <span className="px-1 text-[11px] text-[var(--muted-foreground)] tabular-nums">
                          {formatIstDateTime(msg.createdAt)} IST
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <ClientReplyForm invoiceId={data.invoice.id} />
            </CardContent>
          </Card>

          {/* Right rail: Risk breakdown, Decision trail, Promises */}
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  Risk breakdown
                </CardTitle>
                <CardDescription>
                  min(40, days overdue) + min(30, 15 × broken) + 30 × late ratio
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                  <span className="text-[var(--muted-foreground)]">
                    Overdue ({Math.max(0, data.riskBreakdown.daysOverdue)}d)
                  </span>
                  <span className="font-medium tabular-nums">
                    {data.riskBreakdown.overduePoints.toFixed(2)} / 40
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                  <span className="text-[var(--muted-foreground)]">
                    Broken promises ({data.brokenPromises})
                  </span>
                  <span className="font-medium tabular-nums">
                    {data.riskBreakdown.brokenPromisePoints.toFixed(2)} / 30
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                  <span className="text-[var(--muted-foreground)]">
                    Late history ({data.client.pastLate}/{data.client.pastInvoices})
                  </span>
                  <span className="font-medium tabular-nums">
                    {data.riskBreakdown.historyPoints.toFixed(2)} / 30
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="font-semibold">Total risk</span>
                  <span className="font-semibold tabular-nums">
                    {data.invoice.risk.toFixed(2)} / 100
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  Decision trail
                </CardTitle>
                <CardDescription>
                  Allowed actions computed automatically from the simulated clock.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="space-y-1.5">
                  <p className="font-medium text-[var(--foreground)]">Allowed now</p>
                  <div className="flex flex-wrap gap-1.5">
                    {data.allowed.actions.map((action) => (
                      <span
                        key={action}
                        className="rounded border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-900"
                      >
                        {formatActionLabel(action)}
                      </span>
                    ))}
                  </div>
                </div>

                {data.allowed.blockedReasons.length > 0 ? (
                  <div className="space-y-1 border-t border-[var(--border)] pt-2.5">
                    <p className="font-medium text-[var(--foreground)]">Blocked rules</p>
                    <ul className="list-disc space-y-1 pl-4 text-[var(--muted-foreground)]">
                      {data.allowed.blockedReasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {decisionMessages.length > 0 ? (
                  <div className="space-y-2 border-t border-[var(--border)] pt-2.5">
                    <p className="font-medium text-[var(--foreground)]">Past agent reasons</p>
                    {decisionMessages.map((msg) => (
                      <div key={msg.id} className="rounded-md bg-[var(--muted)]/60 p-2">
                        <span className="font-medium">{formatActionLabel(msg.action)}</span>
                        {msg.reason ? (
                          <p className="mt-0.5 text-[var(--muted-foreground)]">{msg.reason}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  Promises & payments
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {data.promises.length === 0 ? (
                  <p className="text-[var(--muted-foreground)]">No payment promises recorded.</p>
                ) : (
                  <div className="space-y-1.5">
                    {data.promises.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded border border-[var(--border)] px-2.5 py-1.5"
                      >
                        <div>
                          <span className="font-medium tabular-nums">
                            {formatPaise(p.amountPaise)}
                          </span>{" "}
                          <span className="text-[var(--muted-foreground)]">
                            by {formatIstDate(p.promisedDate)}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] font-medium">{p.state}</span>
                      </div>
                    ))}
                  </div>
                )}

                {data.payments.length > 0 ? (
                  <div className="space-y-1.5 border-t border-[var(--border)] pt-2.5">
                    <p className="font-medium text-[var(--foreground)]">Payments recorded</p>
                    {data.payments.map((pay) => (
                      <div
                        key={pay.id}
                        className="flex items-center justify-between text-[var(--muted-foreground)]"
                      >
                        <span className="font-medium text-emerald-800 tabular-nums">
                          {formatPaise(pay.amountPaise)}
                        </span>
                        <span className="tabular-nums">
                          {formatIstDateTime(pay.createdAt)} IST
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Event timeline */}
        <Card>
          <CardHeader>
            <CardTitle>Event timeline</CardTitle>
            <CardDescription>
              Audit log of state transitions, CSV imports, payments, and owner actions.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.events.length === 0 ? (
              <EmptyState
                title="No timeline events yet"
                description="Every state transition writes an event in the same database transaction."
              />
            ) : (
              <ol className="divide-y divide-[var(--border)] text-sm">
                {data.events.map((ev) => (
                  <li
                    key={ev.id}
                    className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[var(--foreground)]">
                          {formatEventTypeLabel(ev.type)}
                        </span>
                        <Badge className="border-[var(--border)] bg-[var(--muted)] px-2 py-0 text-[10px] text-[var(--foreground)]">
                          {formatActorLabel(ev.actor)}
                        </Badge>
                      </div>
                      {ev.detail.reason || ev.detail.summary || ev.detail.from ? (
                        <p className="text-xs text-[var(--muted-foreground)]">
                          {ev.detail.from && ev.detail.to
                            ? `${formatStatusLabel(String(ev.detail.from))} → ${formatStatusLabel(String(ev.detail.to))}`
                            : null}
                          {ev.detail.summary ? `${ev.detail.from ? " · " : ""}${String(ev.detail.summary)}` : null}
                          {ev.detail.reason ? `${ev.detail.from || ev.detail.summary ? " · " : ""}${String(ev.detail.reason)}` : null}
                        </p>
                      ) : null}
                      <details className="text-[11px] text-[var(--muted-foreground)]">
                        <summary className="cursor-pointer hover:text-[var(--foreground)]">
                          Technical details
                        </summary>
                        <pre className="mt-1 max-w-full overflow-x-auto rounded bg-[var(--muted)]/70 p-2 font-mono text-[10px]">
                          {JSON.stringify(ev.detail, null, 2)}
                        </pre>
                      </details>
                    </div>
                    <span className="shrink-0 text-xs text-[var(--muted-foreground)] tabular-nums">
                      {formatIstDateTime(ev.createdAt)} IST
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
