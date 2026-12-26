import { AppShell } from "@/components/app-shell";
import { PageLoadingSkeleton } from "@/components/state-views";

export default function ApprovalsLoading() {
  return (
    <AppShell>
      <PageLoadingSkeleton />
    </AppShell>
  );
}
