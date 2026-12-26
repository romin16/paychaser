import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { PayForm } from "@/components/pay-form";
import { StatusBadge } from "@/components/status-badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { formatIstDate, formatIstDateTime, formatPaise } from "@/lib/format";
import { getPaymentPageData } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function PayTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  let data = null;
  let loadError: string | null = null;
  try {
    data = await getPaymentPageData(token);
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Could not load payment details.";
  }

  return (
    <main className="min-h-screen bg-[var(--background)] px-4 py-8 sm:py-14">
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
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--primary)] text-xs font-bold text-white">
                  P
                </span>
                <span className="text-sm font-semibold text-[var(--foreground)]">
                  PayChaser Demo Pay
                </span>
              </div>
              {data ? <StatusBadge status={data.status} /> : null}
            </div>
            <h1 className="pt-2 text-xl font-semibold tracking-tight text-[var(--foreground)]">
              {data ? `${data.invoiceNumber}` : "Invoice payment (Simulated)"}
            </h1>
            <CardDescription className="text-xs">
              {data
                ? `${data.clientName} · Due ${formatIstDate(data.dueDate)}`
                : "Demo payment link"}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            {loadError ? (
              <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
                {loadError}
              </p>
            ) : !data ? (
              <p className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 p-4 text-center text-sm text-[var(--muted-foreground)]">
                This demo payment link was not found. It may have been reset.
              </p>
            ) : (
              <>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 p-4">
                  <div className="flex items-end justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
                        Amount due
                      </p>
                      <p className="mt-1 text-3xl font-semibold tabular-nums text-[var(--foreground)]">
                        {formatPaise(data.outstandingPaise)}
                      </p>
                    </div>
                    <div className="text-right text-xs text-[var(--muted-foreground)] tabular-nums">
                      <p>Total: {formatPaise(data.amountPaise)}</p>
                      <p>Paid: {formatPaise(data.paidPaise)}</p>
                    </div>
                  </div>
                </div>

                <PayForm
                  payToken={data.payToken}
                  outstandingPaise={data.outstandingPaise}
                  isPaid={data.status === "PAID" || data.outstandingPaise === 0}
                />

                {data.recentPayments.length > 0 ? (
                  <div className="space-y-2 border-t border-[var(--border)] pt-4 text-xs">
                    <p className="font-semibold text-[var(--foreground)]">
                      Recorded demo payments
                    </p>
                    {data.recentPayments.map((pay) => (
                      <div
                        key={pay.id}
                        className="flex items-center justify-between text-[var(--muted-foreground)]"
                      >
                        <span className="font-medium text-emerald-800 tabular-nums">
                          {formatPaise(pay.amountPaise)}
                        </span>
                        <span className="tabular-nums">
                          {formatIstDateTime(pay.createdAt)} IST
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>

        <div className="text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 py-2 text-sm font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Return to Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
