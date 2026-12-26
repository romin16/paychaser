"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FastForward,
  Loader2,
  Play,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatActionLabel, formatIstDate, formatIstDateTime, formatPaise } from "@/lib/format";

interface AgentRunResult {
  evaluated: number;
  draftsCreated: number;
  waited: number;
  skippedExistingDraft: number;
  skippedPaid: number;
  providerCounts: Record<string, number>;
  error?: string;
}

interface SkipDaysApiResult {
  fromSimNow: string;
  toSimNow: string;
  daysSkipped: number;
  promisesBroken: Array<{
    invoiceId: string;
    invoiceNumber: string;
    clientName: string;
    promisedDate: string;
    amountPaise: number;
  }>;
  promisesKept: number;
  prioritiesMoved: Array<{
    invoiceId: string;
    invoiceNumber: string;
    clientName: string;
    oldRank: number;
    newRank: number;
    oldPriority: number;
    newPriority: number;
    oldRisk: number;
    newRisk: number;
    oldStatus: string;
    newStatus: string;
  }>;
  newDrafts: Array<{
    invoiceId: string;
    invoiceNumber: string;
    action: string;
    provider: string;
  }>;
  error?: string;
}

export function DashboardActions() {
  const router = useRouter();
  const [busy, setBusy] = useState<"agent" | "skip" | "reset" | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [agentResult, setAgentResult] = useState<AgentRunResult | null>(null);
  const [skipResult, setSkipResult] = useState<SkipDaysApiResult | null>(null);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  async function handleRunAgent() {
    setBusy("agent");
    setError(null);
    setAgentResult(null);
    setSkipResult(null);
    setResetMessage(null);
    setConfirmReset(false);

    try {
      const res = await fetch("/api/agent/run", { method: "POST" });
      const data = (await res.json()) as AgentRunResult;
      if (!res.ok) {
        setError(data.error || `Run agent failed (HTTP ${res.status})`);
        return;
      }
      setAgentResult(data);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while running agent.");
    } finally {
      setBusy(null);
    }
  }

  async function handleSkipDays() {
    setBusy("skip");
    setError(null);
    setAgentResult(null);
    setSkipResult(null);
    setResetMessage(null);
    setConfirmReset(false);

    try {
      const res = await fetch("/api/clock/skip", { method: "POST" });
      const data = (await res.json()) as SkipDaysApiResult;
      if (!res.ok) {
        setError(data.error || `Skip 3 days failed (HTTP ${res.status})`);
        return;
      }
      setSkipResult(data);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while advancing clock.");
    } finally {
      setBusy(null);
    }
  }

  async function handleResetDemo() {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }

    setBusy("reset");
    setConfirmReset(false);
    setError(null);
    setAgentResult(null);
    setSkipResult(null);
    setResetMessage(null);

    try {
      const res = await fetch("/api/demo/reset", { method: "POST" });
      const data = (await res.json()) as {
        simNow?: string;
        invoiceCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || `Reset demo failed (HTTP ${res.status})`);
        return;
      }
      setResetMessage(
        `Demo restored to ${data.invoiceCount ?? 12} seed invoices at ${
          data.simNow ? formatIstDateTime(data.simNow) : "starting date"
        } IST. Daily LLM call count was preserved.`
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while resetting demo.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={handleRunAgent} disabled={busy !== null}>
          {busy === "agent" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4" aria-hidden="true" />
          )}
          {busy === "agent" ? "Running agent..." : "Run agent"}
        </Button>

        <Button variant="outline" onClick={handleSkipDays} disabled={busy !== null}>
          {busy === "skip" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <FastForward className="h-4 w-4" aria-hidden="true" />
          )}
          {busy === "skip" ? "Skipping..." : "Skip 3 days"}
        </Button>

        {confirmReset ? (
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2 py-1">
            <span className="text-xs font-medium text-rose-950">Restore 12 seed invoices?</span>
            <Button
              size="sm"
              variant="destructive"
              onClick={handleResetDemo}
              disabled={busy !== null}
            >
              Confirm
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setConfirmReset(false)}
              disabled={busy !== null}
            >
              Cancel
            </Button>
          </div>
        ) : (
          <Button variant="outline" onClick={handleResetDemo} disabled={busy !== null}>
            {busy === "reset" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            )}
            {busy === "reset" ? "Resetting..." : "Reset demo"}
          </Button>
        )}
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-950"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-700" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {resetMessage ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-950">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>{resetMessage}</span>
        </div>
      ) : null}

      {agentResult ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-950">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>
              Evaluated {agentResult.evaluated}: created{" "}
              <strong>{agentResult.draftsCreated}</strong> draft(s)/task(s),{" "}
              {agentResult.waited} waiting, {agentResult.skippedExistingDraft} already pending,{" "}
              {agentResult.skippedPaid} paid.
              {" ("}
              {Object.entries(agentResult.providerCounts)
                .filter(([, count]) => count > 0)
                .map(([name, count]) => `${name}: ${count}`)
                .join(", ") || "no LLM calls"}
              {")"}
            </span>
          </span>
          {agentResult.draftsCreated > 0 ? (
            <Link href="/approvals" className="font-semibold text-[var(--primary)] hover:underline">
              Review approvals
            </Link>
          ) : null}
        </div>
      ) : null}

      {skipResult ? (
        <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-950">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 text-sm font-semibold">
              <Clock className="h-4 w-4 text-sky-700" aria-hidden="true" />
              Skipped {skipResult.daysSkipped} days → {formatIstDateTime(skipResult.toSimNow)} IST
            </p>
            {skipResult.newDrafts.length > 0 ? (
              <Link
                href="/approvals"
                className="font-semibold text-[var(--primary)] hover:underline"
              >
                Review {skipResult.newDrafts.length} new draft(s)
              </Link>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {/* Promises broken */}
            <div className="rounded-lg border border-sky-200/80 bg-white/80 p-3">
              <p className="font-semibold text-[var(--foreground)]">
                Promises broken ({skipResult.promisesBroken.length})
              </p>
              {skipResult.promisesBroken.length === 0 ? (
                <p className="mt-1 text-[var(--muted-foreground)]">None broke during this jump.</p>
              ) : (
                <ul className="mt-1.5 space-y-1">
                  {skipResult.promisesBroken.map((p) => (
                    <li key={p.invoiceId} className="text-orange-900">
                      <Link href={`/cases/${p.invoiceId}`} className="font-medium hover:underline">
                        {p.invoiceNumber}
                      </Link>{" "}
                      ({p.clientName}) — {formatPaise(p.amountPaise)} due{" "}
                      {formatIstDate(p.promisedDate)}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Priorities moved */}
            <div className="rounded-lg border border-sky-200/80 bg-white/80 p-3">
              <p className="font-semibold text-[var(--foreground)]">
                Priorities moved ({skipResult.prioritiesMoved.length})
              </p>
              {skipResult.prioritiesMoved.length === 0 ? (
                <p className="mt-1 text-[var(--muted-foreground)]">Queue order stayed unchanged.</p>
              ) : (
                <ul className="mt-1.5 space-y-1">
                  {skipResult.prioritiesMoved.slice(0, 5).map((m) => {
                    const movedUp = m.newRank < m.oldRank;
                    const rankChanged = m.newRank !== m.oldRank;
                    return (
                      <li key={m.invoiceId} className="flex items-center justify-between gap-2">
                        <Link
                          href={`/cases/${m.invoiceId}`}
                          className="truncate font-medium text-[var(--foreground)] hover:underline"
                        >
                          {m.invoiceNumber}
                        </Link>
                        <span className="inline-flex shrink-0 items-center gap-1 tabular-nums text-[var(--muted-foreground)]">
                          {rankChanged ? (
                            <>
                              {movedUp ? (
                                <ArrowUpRight className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                              ) : (
                                <ArrowDownRight className="h-3 w-3 text-rose-700" aria-hidden="true" />
                              )}
                              <span>
                                #{m.oldRank}→#{m.newRank}
                              </span>
                            </>
                          ) : (
                            <span>
                              risk {m.oldRisk.toFixed(0)}→{m.newRisk.toFixed(0)}
                            </span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* New drafts created */}
            <div className="rounded-lg border border-sky-200/80 bg-white/80 p-3">
              <p className="font-semibold text-[var(--foreground)]">
                New drafts / tasks ({skipResult.newDrafts.length})
              </p>
              {skipResult.newDrafts.length === 0 ? (
                <p className="mt-1 text-[var(--muted-foreground)]">No new actions drafted.</p>
              ) : (
                <ul className="mt-1.5 space-y-1">
                  {skipResult.newDrafts.map((d) => (
                    <li key={d.invoiceId} className="flex items-center justify-between gap-2">
                      <Link href={`/cases/${d.invoiceId}`} className="font-mono hover:underline">
                        {d.invoiceNumber}
                      </Link>
                      <span className="rounded border border-[var(--border)] bg-[var(--muted)] px-2 py-0.5 text-[11px] font-medium">
                        {formatActionLabel(d.action)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
