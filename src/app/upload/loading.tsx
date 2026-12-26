import { AppShell } from "@/components/app-shell";
import { PageLoadingSkeleton } from "@/components/state-views";

export default function UploadLoading() {
  return (
    <AppShell>
      <PageLoadingSkeleton />
    </AppShell>
  );
}
