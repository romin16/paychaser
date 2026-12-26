import Link from "next/link";
import { ArrowLeft, MessageSquare, Send, Shield, TrendingUp } from "lucide-react";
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
import { Textarea } from "@/components/ui/controls";

export default async function CaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="space-y-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Dashboard
          </Link>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
                  Case view
                </h1>
                <StatusBadge status="NEW" />
              </div>
              <p className="break-all font-mono text-xs text-[var(--muted-foreground)]">
                Case ID: {id}
              </p>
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
                Outbound approved reminders and inbound client replies in English, Hindi, Marathi, or Hinglish.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <EmptyState
                title="No messages in this thread yet"
                description="Message history and multilingual reply parsing connect in Phase 3 once Postgres and the LLM adapter are wired."
              />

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

          {/* Risk breakdown */}
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  Risk breakdown
                </CardTitle>
                <CardDescription>
                  Formula: min(40, days overdue) + min(30, 15 × broken promises) + 30 × late ratio.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                  <span className="text-[var(--muted-foreground)]">Overdue component (0–40)</span>
                  <span className="font-medium tabular-nums">—</span>
                </div>
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                  <span className="text-[var(--muted-foreground)]">Broken promises (0–30)</span>
                  <span className="font-medium tabular-nums">—</span>
                </div>
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                  <span className="text-[var(--muted-foreground)]">Late history (0–30)</span>
                  <span className="font-medium tabular-nums">—</span>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="font-semibold">Total risk (0–100)</span>
                  <span className="font-semibold tabular-nums">—</span>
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
                  Allowed actions computed by code and model choices logged per run.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-[var(--muted-foreground)]">
                  No decisions recorded yet (Phase 3).
                </p>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Event timeline */}
        <Card>
          <CardHeader>
            <CardTitle>Event timeline</CardTitle>
            <CardDescription>
              Audit log of state transitions, promises, payments, and owner approvals.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <EmptyState
              title="No timeline events yet"
              description="Every state transition writes an event in the same database transaction. Timeline entries will populate in Phase 2."
            />
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
