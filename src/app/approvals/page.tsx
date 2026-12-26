import { AppShell } from "@/components/app-shell";
import { ApprovalsClient } from "@/components/approvals-client";
import { ErrorState } from "@/components/state-views";
import { getApprovalsData } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function ApprovalsPage() {
  let data;
  let loadError: string | null = null;

  try {
    data = await getApprovalsData();
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Could not load pending drafts.";
  }

  if (loadError || !data) {
    return (
      <AppShell>
        <div className="space-y-6">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
            Approvals
          </h1>
          <ErrorState
            title="Unable to load approvals"
            message={loadError ?? "Check your DATABASE_URL connection."}
          />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell simNow={data.settings.sim_now}>
      <div className="space-y-4">
        <div className="flex justify-end">
          <span className="rounded-full border border-[var(--border)] bg-[var(--muted)]/60 px-3 py-1 text-xs font-medium text-[var(--muted-foreground)] tabular-nums">
            LLM calls today (IST): {data.llmCallsToday} / {data.dailyLimit}
          </span>
        </div>
        <ApprovalsClient drafts={data.drafts} />
      </div>
    </AppShell>
  );
}
