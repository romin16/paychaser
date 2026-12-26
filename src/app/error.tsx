"use client";

import { AppShell } from "@/components/app-shell";
import { ErrorState } from "@/components/state-views";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <AppShell>
      <ErrorState
        title="Unable to load dashboard"
        message={error.message || "An unexpected error occurred while rendering the dashboard."}
        onRetry={reset}
      />
    </AppShell>
  );
}
