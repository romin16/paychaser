"use client";

import { AppShell } from "@/components/app-shell";
import { ErrorState } from "@/components/state-views";

export default function ApprovalsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <AppShell>
      <ErrorState
        title="Unable to load approvals"
        message={error.message || "Could not load the approvals queue."}
        onRetry={reset}
      />
    </AppShell>
  );
}
