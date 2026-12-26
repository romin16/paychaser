import { Badge } from "@/components/ui/badge";
import type { InvoiceStatus } from "@/lib/types";

const STATUS_META: Record<
  InvoiceStatus,
  { label: string; className: string; dotClass: string }
> = {
  NEW: {
    label: "New",
    className: "border-zinc-300 bg-zinc-100 text-zinc-800",
    dotClass: "bg-zinc-500",
  },
  CONTACTED: {
    label: "Contacted",
    className: "border-sky-200 bg-sky-50 text-sky-900",
    dotClass: "bg-sky-600",
  },
  PROMISED: {
    label: "Promised",
    className: "border-amber-200 bg-amber-50 text-amber-900",
    dotClass: "bg-amber-500",
  },
  BROKEN_PROMISE: {
    label: "Broken promise",
    className: "border-orange-300 bg-orange-50 text-orange-900",
    dotClass: "bg-orange-600",
  },
  DISPUTED: {
    label: "Disputed",
    className: "border-rose-200 bg-rose-50 text-rose-900",
    dotClass: "bg-rose-600",
  },
  ESCALATED: {
    label: "Escalated",
    className: "border-purple-200 bg-purple-50 text-purple-900",
    dotClass: "bg-purple-600",
  },
  PAID: {
    label: "Paid",
    className: "border-emerald-200 bg-emerald-50 text-emerald-900",
    dotClass: "bg-emerald-600",
  },
};

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  const meta = STATUS_META[status];
  return (
    <Badge className={meta.className}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} aria-hidden="true" />
      <span>{meta.label}</span>
    </Badge>
  );
}
