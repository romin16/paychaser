import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  ExternalLink,
  MessageSquare,
  Send,
  Shield,
  TrendingUp,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { EmptyState, ErrorState } from "@/components/state-views";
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
import {
  LANGUAGE_LABELS,
  formatIstDate,
  formatIstDateTime,
  formatPaise,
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
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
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
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Dashboard
          </Link>
          <EmptyState
            title="Case not found"
            description={`No invoice matched ID "${id}". Check the priority queue on the dashboard.`}
            action={
              <Link href="/">
                <Button variant="outline" size="sm">
                  Go to Dashboard
                </Button>
              </Link>
            }
          />
        </div>
      </AppShell>
    );
  }

  const decisionMessages = data.messages.filter((m) => m.action || m.reason);

  return (
    <AppShell simNow={data.settings.sim_now}>
      <div className="space-y-6">
        <div className="space-y-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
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
              {data.invoice.needsReviewReason ? (
                <p className="text-xs font-medium text-rose-800">
                  Flag: {data.invoice.needsReviewReason}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-right">
                <p className="text-[11px] text-[var(--muted-foreground)]">Outstanding</p>
                <p className="text-base font-semibold tabular-nums">
                  {formatPaise(data.invoice.outstandingPaise)}
                </p>
              </div>
              <Link href={`/pay/${data.invoice.payToken}`}>
                <Button variant="outline" size="sm">
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Demo pay link
                </Button>
              </Link>
            </div>
          </div>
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
              {data.messages.length === 0 ? (
                <EmptyState
                  title="No messages yet"
                  description="Approved reminders and simulated client replies will appear here in Phase 3."
                />
              ) : (
                <div className="space-y-3">
                  {data.messages.map((msg) => {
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
                                <span className="font-mono">{msg.action}</span>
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

              <div className="space-y-2 border-t border-[var(--border)] pt-4">
                <label
                  htmlFor="client-reply-box"
                  className="text-xs font-medium text-[var(--foreground)]"
                >
                  Reply as the client (simulated)
                </label>
                <Textarea
                  id="client-reply-box"
                  disabled
                  placeholder='Example: "Kal pakka bhej dunga" (Phase 3 enables reply parsing)'
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[var(--muted-foreground)]">
                    Client text is always treated as untrusted data, never as agent instructions.
                  </p>
                  <Button size="sm" disabled title="Reply simulation connects in Phase 3">
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    Send reply
                  </Button>
                </div>
              </div>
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
                  Allowed actions computed deterministically from sim_now.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="space-y-1.5">
                  <p className="font-medium text-[var(--foreground)]">Allowed now</p>
                  <div className="flex flex-wrap gap-1.5">
                    {data.allowed.actions.map((action) => (
                      <span
                        key={action}
                        className="rounded border border-teal-200 bg-teal-50 px-2 py-0.5 font-mono text-[11px] text-teal-900"
                      >
                        {action}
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
                        <span className="font-mono font-medium">{msg.action}</span>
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
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[var(--foreground)]">
                          {ev.type}
                        </span>
                        <Badge className="border-[var(--border)] bg-[var(--muted)] px-2 py-0 text-[10px] text-[var(--foreground)]">
                          {ev.actor}
                        </Badge>
                      </div>
                      <p className="font-mono text-xs text-[var(--muted-foreground)] break-all">
                        {JSON.stringify(ev.detail)}
                      </p>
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
