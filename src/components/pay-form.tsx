"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Copy, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/controls";
import { formatPaise } from "@/lib/format";

interface PayResponse {
  duplicate: boolean;
  paymentId: string | null;
  invoiceNumber: string;
  amountPaise: number;
  paidPaise: number;
  outstandingPaise: number;
  status: string;
  promiseKept: boolean;
  error?: string;
}

export function PayForm({
  payToken,
  outstandingPaise,
  isPaid,
}: {
  payToken: string;
  outstandingPaise: number;
  isPaid: boolean;
}) {
  const router = useRouter();
  const [amountRupees, setAmountRupees] = useState(() =>
    outstandingPaise > 0 ? String(outstandingPaise / 100) : ""
  );
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PayResponse | null>(null);
  const [lastAttempt, setLastAttempt] = useState<{
    amountPaise: number;
    key: string;
  } | null>(null);

  async function submitPayment(amountPaise: number, key: string) {
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch(`/api/pay/${payToken}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountPaise, idempotencyKey: key }),
      });
      const data = (await res.json()) as PayResponse;
      if (!res.ok) {
        setError(data.error || `Payment failed (HTTP ${res.status})`);
        return;
      }
      setReceipt(data);
      setLastAttempt({ amountPaise, key });
      if (!data.duplicate && data.outstandingPaise > 0) {
        setAmountRupees(String(data.outstandingPaise / 100));
        setIdempotencyKey(crypto.randomUUID());
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = amountRupees.trim().replaceAll(",", "");
    const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
    if (!match) {
      setError("Enter a valid positive amount in INR (up to 2 decimal places).");
      return;
    }
    const paise = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
    if (!Number.isSafeInteger(paise) || paise <= 0) {
      setError("Payment amount must be greater than zero.");
      return;
    }
    void submitPayment(paise, idempotencyKey);
  }

  return (
    <div className="space-y-4">
      {isPaid && !receipt ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-center text-emerald-950">
          <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-700" aria-hidden="true" />
          <p className="mt-2 font-semibold">Paid in full (Simulated)</p>
          <p className="mt-0.5 text-xs text-emerald-900">
            No balance remains on this demo invoice.
          </p>
        </div>
      ) : null}

      {!isPaid ? (
        <form onSubmit={handleFormSubmit} className="space-y-4">
          <div className="space-y-2">
            <label
              htmlFor="demo-amount"
              className="text-xs font-medium text-[var(--foreground)]"
            >
              Payment amount (INR, simulated)
            </label>
            <Input
              id="demo-amount"
              type="text"
              inputMode="decimal"
              value={amountRupees}
              disabled={submitting}
              onChange={(e) => setAmountRupees(e.target.value)}
              placeholder="e.g. 5000"
            />
            <p className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
              Remaining balance: {formatPaise(outstandingPaise)} (partial or full allowed)
            </p>
          </div>

          <Button className="w-full" size="lg" type="submit" disabled={submitting}>
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            )}
            {submitting ? "Processing..." : "Simulate payment"}
          </Button>
        </form>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-950"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {receipt ? (
        <div
          className={`space-y-2.5 rounded-lg border p-3.5 text-xs ${
            receipt.duplicate
              ? "border-amber-200 bg-amber-50 text-amber-950"
              : "border-emerald-200 bg-emerald-50 text-emerald-950"
          }`}
        >
          <div className="flex items-start gap-2">
            {receipt.duplicate ? (
              <Copy className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            )}
            <div className="space-y-0.5">
              <p className="font-semibold">
                {receipt.duplicate
                  ? "Duplicate payment ignored (idempotency worked)"
                  : receipt.status === "PAID"
                    ? "Full payment recorded — invoice marked PAID"
                    : "Partial payment recorded"}
              </p>
              <p className="tabular-nums">
                Paid so far: {formatPaise(receipt.paidPaise)} · Remaining:{" "}
                {formatPaise(receipt.outstandingPaise)}
              </p>
              {receipt.promiseKept ? (
                <p className="font-medium">Open payment promise marked KEPT.</p>
              ) : null}
            </div>
          </div>

          {lastAttempt ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
              disabled={submitting}
              onClick={() => void submitPayment(lastAttempt.amountPaise, lastAttempt.key)}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Replay same submit (test idempotency)
            </Button>
          ) : null}
        </div>
      ) : null}

      <p className="text-center text-xs text-[var(--muted-foreground)]">
        Repeated submits with the same idempotency key are counted only once.
      </p>
    </div>
  );
}
