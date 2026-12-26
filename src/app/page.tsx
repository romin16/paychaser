import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { DashboardActions } from "@/components/dashboard-actions";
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
import { LANGUAGE_LABELS, formatIstDate, formatIstDateTime, formatPaise } from "@/lib/format";
import { getDashboardData } from "@/lib/queries";
import { INVOICE_STATUSES } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  let data;
  let loadError: string | null = null;

  try {
    data = await getDashboardData();
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Failed to query Postgres.";
  }

  if (loadError || !data) {
    return (
      <AppShell>
        <div className="space-y-6">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
            Collections Dashboard
          </h1>
          <ErrorState
            title="Database connection unavailable"
            message={
              loadError ??
              "Configure DATABASE_URL in .env.local and run npm run db:seed to populate demo data."
            }
          />
        </div>
      </AppShell>
    );
  }

  const kpiCards = [
    {
      label: "Outstanding",
      value: formatPaise(data.totals.outstandingPaise),
      note: "Unpaid balance across open invoices",
    },
    {
      label: "Overdue",
      value: formatPaise(data.totals.overduePaise),
      note: "Past due date vs simulated clock",
    },
    {
      label: "Recovered",
      value: formatPaise(data.totals.recoveredPaise),
      note: "Recorded via simulated payments",
    },
    {
      label: "Promised",
      value: formatPaise(data.totals.promisedPaise),
      note: "Open client payment commitments",
    },
  ];

  return (
    <AppShell simNow={data.settings.sim_now}>
      <div className="space-y-6">
        {/* Header & simulated clock controls */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
              Collections Dashboard
            </h1>
            <p className="flex flex-wrap items-center gap-2 text-sm text-[var(--muted-foreground)]">
              <span>
                {data.totals.invoiceCount} invoices loaded
                {data.totals.needsReviewCount > 0
                  ? ` · ${data.totals.needsReviewCount} flagged for review`
                  : ""}
              </span>
              <span className="inline-flex items-center gap-1 rounded bg-[var(--muted)] px-2 py-0.5 text-xs font-medium text-[var(--foreground)] tabular-nums">
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                {formatIstDateTime(data.settings.sim_now)} IST
              </span>
            </p>
          </div>

          <DashboardActions />
        </div>

        {/* Totals */}
        <section
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
          aria-label="Invoice totals"
        >
          {kpiCards.map((card) => (
            <Card key={card.label}>
              <CardHeader className="pb-2">
                <CardDescription>{card.label}</CardDescription>
                <CardTitle className="text-2xl font-semibold tabular-nums">
                  {card.value}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-[var(--muted-foreground)]">{card.note}</p>
              </CardContent>
            </Card>
          ))}
        </section>

        {/* Priority queue */}
        <section className="space-y-3" aria-labelledby="queue-heading">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="queue-heading" className="text-base font-semibold tracking-tight">
                Priority queue
              </h2>
              <p className="text-sm text-[var(--muted-foreground)]">
                Sorted by outstanding amount × (1 + risk / 100), highest first.
              </p>
            </div>
            <Link
              href="/upload"
              className="inline-flex items-center gap-1 text-sm font-medium text-[var(--primary)] hover:underline"
            >
              Import more via CSV
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {data.queue.length === 0 ? (
            <EmptyState
              title="No invoices found"
              description="Upload a CSV file or run npm run db:seed to populate the 12 fictional demo invoices."
              action={
                <Link href="/upload">
                  <Button variant="outline" size="sm">
                    Upload CSV
                  </Button>
                </Link>
              }
            />
          ) : (
            <>
              {/* Desktop table */}
              <Card className="hidden overflow-hidden md:block">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[var(--border)] bg-[var(--muted)]/60 text-xs font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
                      <tr>
                        <th className="px-4 py-3">Client / Invoice</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Due</th>
                        <th className="px-4 py-3 text-right">Outstanding</th>
                        <th className="px-4 py-3 text-right">Risk</th>
                        <th className="px-4 py-3 text-right">Priority</th>
                        <th className="px-4 py-3">Allowed actions</th>
                        <th className="px-4 py-3" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {data.queue.map((item) => (
                        <tr
                          key={item.id}
                          className="transition-colors hover:bg-[var(--muted)]/40"
                        >
                          <td className="px-4 py-3">
                            <div className="font-medium text-[var(--foreground)]">
                              {item.clientName}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
                              <span className="font-mono">{item.number}</span>
                              <span>·</span>
                              <span>{LANGUAGE_LABELS[item.language]}</span>
                              {item.needsReview ? (
                                <Badge className="border-rose-300 bg-rose-50 px-1.5 py-0 text-[10px] text-rose-900">
                                  <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                                  Needs review
                                </Badge>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge status={item.status} />
                            {item.openPromiseDate ? (
                              <div className="mt-1 text-[11px] text-amber-800">
                                Promise: {formatIstDate(item.openPromiseDate)}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="text-xs font-medium text-[var(--foreground)]">
                              {formatIstDate(item.due_date)}
                            </div>
                            <div className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
                              {item.status === "PAID"
                                ? "Settled"
                                : item.daysOverdue > 0
                                  ? `${item.daysOverdue}d overdue`
                                  : item.daysOverdue === 0
                                    ? "Due today"
                                    : `Due in ${Math.abs(item.daysOverdue)}d`}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-medium tabular-nums">
                            {formatPaise(item.outstandingPaise)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {item.risk.toFixed(1)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            {Math.round(item.priority / 100).toLocaleString("en-IN")}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1">
                              {item.allowedActions.map((act) => (
                                <span
                                  key={act}
                                  className="rounded border border-[var(--border)] bg-[var(--muted)]/60 px-1.5 py-0.5 font-mono text-[10px] text-[var(--foreground)]"
                                >
                                  {act}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Link
                              href={`/cases/${item.id}`}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline whitespace-nowrap"
                            >
                              Open
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Mobile card stack */}
              <div className="grid grid-cols-1 gap-3 md:hidden">
                {data.queue.map((item) => (
                  <Link key={item.id} href={`/cases/${item.id}`} className="block">
                    <Card className="transition-colors hover:bg-[var(--muted)]/30">
                      <CardContent className="space-y-2.5 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-medium text-[var(--foreground)]">
                              {item.clientName}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-xs text-[var(--muted-foreground)]">
                              <span>{item.number}</span>
                              <span>·</span>
                              <span>{LANGUAGE_LABELS[item.language]}</span>
                              {item.needsReview ? (
                                <Badge className="border-rose-300 bg-rose-50 px-1.5 py-0 font-sans text-[10px] text-rose-900">
                                  Needs review
                                </Badge>
                              ) : null}
                            </div>
                          </div>
                          <StatusBadge status={item.status} />
                        </div>

                        {item.openPromiseDate ? (
                          <p className="text-[11px] text-amber-800">
                            Open promise: {formatIstDate(item.openPromiseDate)}
                          </p>
                        ) : null}

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2 text-xs">
                          <span className="font-semibold tabular-nums text-[var(--foreground)]">
                            {formatPaise(item.outstandingPaise)}
                          </span>
                          <span className="tabular-nums text-[var(--muted-foreground)]">
                            Risk {item.risk.toFixed(1)} ·{" "}
                            {item.status === "PAID"
                              ? "Settled"
                              : item.daysOverdue > 0
                                ? `${item.daysOverdue}d overdue`
                                : "Not due"}
                          </span>
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            </>
          )}
        </section>

        {/* Status label legend */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Case status legend</CardTitle>
            <CardDescription className="text-xs">
              Every state pairs color with an explicit text label for accessibility.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {INVOICE_STATUSES.map((status) => (
              <StatusBadge key={status} status={status} />
            ))}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
