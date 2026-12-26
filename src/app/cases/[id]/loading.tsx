import { AppShell } from "@/components/app-shell";
import { PageLoadingSkeleton } from "@/components/state-views";

export default function CaseLoading() {
  return (
    <AppShell>
      <PageLoadingSkeleton />
    </AppShell>
  );
}
