import { Download, FileSpreadsheet, UploadCloud } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { EmptyState } from "@/components/state-views";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const EXPECTED_COLUMNS = [
  "client_name",
  "phone",
  "language",
  "invoice_number",
  "amount_rupees",
  "due_date",
  "past_invoices",
  "past_late",
];

export default function UploadPage() {
  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
              Upload invoices CSV
            </h1>
            <p className="text-sm text-[var(--muted-foreground)]">
              Validate every row with Zod before inserting invoices as integer paise.
            </p>
          </div>
          <a
            href="/sample-invoices.csv"
            download
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 text-sm font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--muted)]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download sample CSV
          </a>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
              CSV import (Phase 2)
            </CardTitle>
            <CardDescription>
              Required columns:
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {EXPECTED_COLUMNS.map((col) => (
                <code
                  key={col}
                  className="rounded border border-[var(--border)] bg-[var(--muted)] px-2 py-0.5 font-mono text-xs text-[var(--foreground)]"
                >
                  {col}
                </code>
              ))}
            </div>

            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)] px-6 py-10 text-center">
              <UploadCloud className="h-8 w-8 text-[var(--muted-foreground)]" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-[var(--foreground)]">
                  Drop a CSV file here once Phase 2 upload is enabled
                </p>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Invalid or duplicate rows will be listed below with clear validation reasons.
                </p>
              </div>
              <Button disabled title="CSV parsing and DB insert connect in Phase 2">
                Select CSV file
              </Button>
            </div>
          </CardContent>
        </Card>

        <section className="space-y-3" aria-labelledby="rejected-rows-heading">
          <h2 id="rejected-rows-heading" className="text-base font-semibold tracking-tight">
            Rejected rows
          </h2>
          <EmptyState
            title="No rejected rows"
            description="After uploading a CSV file in Phase 2, any invalid row will appear here with the exact column and validation reason."
          />
        </section>
      </div>
    </AppShell>
  );
}
