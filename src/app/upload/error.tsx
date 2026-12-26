"use client";

import { AppShell } from "@/components/app-shell";
import { ErrorState } from "@/components/state-views";

export default function UploadError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <AppShell>
      <ErrorState
        title="Unable to load upload screen"
        message={error.message || "Could not render the CSV upload page."}
        onRetry={reset}
      />
    </AppShell>
  );
}
