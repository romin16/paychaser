"use client";

import { ErrorState } from "@/components/state-views";

export default function PayError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <ErrorState
        title="Unable to load payment page"
        message={error.message || "Could not load this demo payment link."}
        onRetry={reset}
      />
    </div>
  );
}
