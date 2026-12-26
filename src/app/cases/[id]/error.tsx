"use client";

import { AppShell } from "@/components/app-shell";
import { ErrorState } from "@/components/state-views";

export default function CaseError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <AppShell>
      <ErrorState
        title="Unable to load case"
        message={error.message || "Could not render this case screen."}
        onRetry={reset}
      />
    </AppShell>
  );
}
