import Link from "next/link";
import { CheckCheck, Inbox } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { EmptyState } from "@/components/state-views";
import { Button } from "@/components/ui/button";

export default function ApprovalsPage() {
  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
              Approvals
            </h1>
            <p className="text-sm text-[var(--muted-foreground)]">
              Review agent-drafted messages, reasoning, and allowed actions before anything is sent.
            </p>
          </div>
          <Button disabled title="Bulk approval connects in Phase 3">
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            Approve all
          </Button>
        </div>

        <EmptyState
          icon={<Inbox className="h-5 w-5" aria-hidden="true" />}
          title="No pending drafts"
          description="Only one pending draft is allowed per invoice. When you run the agent in Phase 3, drafts appear here with the model's reason, allowed actions, and approve / edit / reject controls."
          action={
            <Link href="/">
              <Button variant="outline" size="sm">
                Back to Dashboard
              </Button>
            </Link>
          }
        />
      </div>
    </AppShell>
  );
}
