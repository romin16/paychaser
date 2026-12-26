import { AppShell } from "@/components/app-shell";
import { PageLoadingSkeleton } from "@/components/state-views";

export default function DashboardLoading() {
  return (
    <AppShell>
      <PageLoadingSkeleton />
    </AppShell>
  );
}
