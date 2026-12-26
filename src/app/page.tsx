import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  FastForward,
  Play,
  RotateCcw,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { EmptyState } from "@/components/state-views";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatIstDateTime, formatPaise } from "@/lib/format";
import { SEED_SETTINGS } from "@/lib/seed-data";
import { INVOICE_STATUSES } from "@/lib/types";

const KPI_CARDS = [
  { label: "Outstanding", value: formatPaise(0), note: "Unpaid balance across open invoices" },
  { label: "Overdue", value: formatPaise(0), note: "Past due date vs simulated clock" },
  { label: "Recovered", value: formatPaise(0), note: "Recorded via simulated payments" },
  { label: "Promised", value: formatPaise(0), note: "Open client payment commitments" },
];

export default function DashboardPage() {
  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header & simulated clock controls */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
              Collections Dashboard
            </h1>
            <p className="flex flex-wrap items-center gap-2 text-sm text-[var(--muted-foreground)]">
              <span>Prioritized overdue invoices and human-approved follow-ups.</span>
              <span className="inline-flex items-center gap-1 rounded bg-[var(--muted)] px-2 py-0.5 text-xs font-medium text-[var(--foreground)] tabular-nums">
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                {formatIstDateTime(SEED_SETTINGS.sim_now)} IST
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button disabled title="Agent loop connects in Phase 3">
              <Play className="h-4 w-4" aria-hidden="true" />
              Run agent
            </Button>
            <Button variant="outline" disabled title="Simulated clock connects in Phase 4">
              <FastForward className="h-4 w-4" aria-hidden="true" />
              Skip 3 days
            </Button>
            <Button variant="outline" disabled title="Demo reset connects in Phase 4">
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reset demo
            </Button>
          </div>
        </div>

        {/* Totals */}
        <section
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
          aria-label="Invoice totals"
        >
          {KPI_CARDS.map((card) => (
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

        {/* Priority queue (Phase 1 empty state) */}
        <section className="space-y-3" aria-labelledby="queue-heading">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="queue-heading" className="text-base font-semibold tracking-tight">
                Priority queue
              </h2>
              <p className="text-sm text-[var(--muted-foreground)]">
                Sorted by outstanding amount weighted by risk score (highest first).
              </p>
            </div>
            <Link
              href="/cases/20000000-0000-4000-8000-000000000104"
              className="inline-flex items-center gap-1 text-sm font-medium text-[var(--primary)] hover:underline"
            >
              Preview empty case screen
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <EmptyState
            title="No live invoices loaded yet (Phase 1 shell)"
            description="Schema and 12 fictional seed invoices across all 7 states and 4 languages (EN, HI, MR, Hinglish) are ready in sql/001_schema.sql and sql/002_seed.sql. Queue loading and scoring connect in Phase 2 once Postgres is linked."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link href="/upload">
                  <Button variant="outline" size="sm">
                    Go to CSV Upload
                  </Button>
                </Link>
                <Link href="/approvals">
                  <Button variant="secondary" size="sm">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    View Approvals
                  </Button>
                </Link>
              </div>
            }
          />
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
