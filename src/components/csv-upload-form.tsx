"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, FileSpreadsheet, Loader2, UploadCloud } from "lucide-react";
import { EmptyState } from "@/components/state-views";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface RejectedRow {
  rowNumber: number;
  invoiceNumber: string;
  reasons: string[];
}

interface UploadResult {
  insertedCount: number;
  insertedInvoiceNumbers: string[];
  rejectedRows: RejectedRow[];
  totalRows: number;
  error?: string;
}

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

export function CsvUploadForm() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [selectedName, setSelectedName] = useState<string | null>(null);

  async function uploadFile(file: File) {
    setError(null);
    setResult(null);
    setSelectedName(file.name);
    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as UploadResult;
      if (!res.ok) {
        setError(data.error || `Upload failed with HTTP ${res.status}`);
        return;
      }
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while uploading CSV.");
    } finally {
      setSubmitting(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void uploadFile(file);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
            CSV import
          </CardTitle>
          <CardDescription>
            Each row is checked automatically; invalid or duplicate entries are listed below without blocking valid rows.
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

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={cn(
              "flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center transition-colors",
              dragging
                ? "border-[var(--primary)] bg-teal-50/60"
                : "border-[var(--border)] bg-[var(--background)]"
            )}
          >
            {submitting ? (
              <Loader2 className="h-8 w-8 animate-spin text-[var(--primary)]" aria-hidden="true" />
            ) : (
              <UploadCloud className="h-8 w-8 text-[var(--muted-foreground)]" aria-hidden="true" />
            )}
            <div className="space-y-1">
              <p className="text-sm font-medium text-[var(--foreground)]">
                {submitting
                  ? `Validating and importing ${selectedName ?? "CSV"}...`
                  : "Drop a CSV file here, or click to select one"}
              </p>
              <p className="text-xs text-[var(--muted-foreground)]">
                Languages: en, hi, mr, hinglish · Date format: YYYY-MM-DD · Max 2 MB
              </p>
            </div>

            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadFile(file);
              }}
            />
            <Button
              disabled={submitting}
              onClick={() => inputRef.current?.click()}
            >
              {submitting ? "Importing..." : "Select CSV file"}
            </Button>
          </div>

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-950"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
              <p>{error}</p>
            </div>
          ) : null}

          {result ? (
            <div className="flex flex-col gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                <div className="space-y-0.5">
                  <p className="font-semibold">
                    Imported {result.insertedCount} of {result.totalRows} row(s)
                    {result.rejectedRows.length > 0
                      ? ` · ${result.rejectedRows.length} rejected`
                      : ""}
                  </p>
                  {result.insertedInvoiceNumbers.length > 0 ? (
                    <p className="text-xs text-emerald-900">
                      Added: {result.insertedInvoiceNumbers.join(", ")}
                    </p>
                  ) : null}
                </div>
              </div>
              <Link href="/">
                <Button variant="outline" size="sm">
                  View Dashboard
                </Button>
              </Link>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <section className="space-y-3" aria-labelledby="rejected-rows-heading">
        <h2 id="rejected-rows-heading" className="text-base font-semibold tracking-tight">
          Rejected rows
        </h2>

        {result && result.rejectedRows.length > 0 ? (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border)] bg-[var(--muted)]/60 text-xs font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
                  <tr>
                    <th className="px-4 py-3">CSV Row</th>
                    <th className="px-4 py-3">Invoice</th>
                    <th className="px-4 py-3">Reasons</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {result.rejectedRows.map((row) => (
                    <tr key={`${row.rowNumber}-${row.invoiceNumber}`}>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums">
                        #{row.rowNumber}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {row.invoiceNumber}
                      </td>
                      <td className="px-4 py-3 text-xs text-rose-900">
                        {row.reasons.join("; ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ) : (
          <EmptyState
            title="No rejected rows"
            description="Any row with missing columns, bad dates, invalid amounts, past_late > past_invoices, or duplicate invoice numbers will appear here with the exact reason."
          />
        )}
      </section>
    </div>
  );
}
