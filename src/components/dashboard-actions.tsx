"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  FastForward,
  Loader2,
  Play,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface AgentRunResult {
  evaluated: number;
  draftsCreated: number;
  waited: number;
  skippedExistingDraft: number;
  skippedPaid: number;
  providerCounts: Record<string, number>;
  error?: string;
}

export function DashboardActions() {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AgentRunResult | null>(null);

  async function handleRunAgent() {
    setRunning(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch("/api/agent/run", { method: "POST" });
      const data = (await res.json()) as AgentRunResult;
      if (!res.ok) {
        setError(data.error || `Run agent failed (HTTP ${res.status})`);
        return;
      }
      setResult(data);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while running agent.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={handleRunAgent} disabled={running}>
          {running ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4" aria-hidden="true" />
          )}
          {running ? "Running agent..." : "Run agent"}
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

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-950"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-700" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {result ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-950">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>
              Evaluated {result.evaluated}: created <strong>{result.draftsCreated}</strong> draft(s),{" "}
              {result.waited} waiting, {result.skippedExistingDraft} already drafted,{" "}
              {result.skippedPaid} paid.
              {" ("}
              {Object.entries(result.providerCounts)
                .filter(([, count]) => count > 0)
                .map(([name, count]) => `${name}: ${count}`)
                .join(", ") || "no LLM calls"}
              {")"}
            </span>
          </span>
          {result.draftsCreated > 0 ? (
            <Link href="/approvals" className="font-semibold text-[var(--primary)] hover:underline">
              Review drafts
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
