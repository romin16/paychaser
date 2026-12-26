import Link from "next/link";
import { ArrowLeft, CheckCircle2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/controls";
import { formatPaise } from "@/lib/format";

export default async function PayTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  return (
    <div className="min-h-screen bg-[var(--background)] px-4 py-8 sm:py-14">
      <div className="mx-auto max-w-md space-y-6">
        {/* Explicit demo payment banner required by spec */}
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-950">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Demo payment page — no real money</p>
              <p className="mt-0.5 text-xs text-amber-900">
                PayChaser simulates invoice settlement for demonstration purposes only.
              </p>
            </div>
          </div>
        </div>

        <Card>
          <CardHeader className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--primary)] text-xs font-bold text-white">
                P
              </span>
              <span className="text-sm font-semibold text-[var(--foreground)]">
                PayChaser Demo Pay
              </span>
            </div>
            <CardTitle className="pt-2 text-xl">Invoice payment (Simulated)</CardTitle>
            <CardDescription className="break-all font-mono text-xs">
              Payment token: {token}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
                Amount due
              </p>
              <p className="mt-1 text-3xl font-semibold tabular-nums text-[var(--foreground)]">
                {formatPaise(0)}
              </p>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                Empty Phase 1 screen — live invoice lookup connects in Phase 4.
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="demo-amount"
                className="text-xs font-medium text-[var(--foreground)]"
              >
                Payment amount (INR, simulated)
              </label>
              <Input
                id="demo-amount"
                type="number"
                disabled
                placeholder="Will prefill remaining balance in Phase 4"
              />
            </div>

            <Button className="w-full" size="lg" disabled title="Simulated payment handler connects in Phase 4">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Simulate payment
            </Button>

            <p className="text-center text-xs text-[var(--muted-foreground)]">
              Duplicate requests with the same idempotency key will count only once.
            </p>
          </CardContent>
        </Card>

        <div className="text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Return to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
