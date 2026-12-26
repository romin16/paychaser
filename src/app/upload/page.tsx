import { Download } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { CsvUploadForm } from "@/components/csv-upload-form";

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

        <CsvUploadForm />
      </div>
    </AppShell>
  );
}
