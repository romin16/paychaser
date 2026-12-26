import { z } from "zod";
import type { ClientLanguage } from "./types.ts";

export const REQUIRED_CSV_COLUMNS = [
  "client_name",
  "phone",
  "language",
  "invoice_number",
  "amount_rupees",
  "due_date",
  "past_invoices",
  "past_late",
] as const;

export interface ParsedInvoiceRow {
  rowNumber: number;
  clientName: string;
  phone: string;
  language: ClientLanguage;
  invoiceNumber: string;
  amountPaise: number;
  dueDate: string; // YYYY-MM-DD
  pastInvoices: number;
  pastLate: number;
}

export interface RejectedCsvRow {
  rowNumber: number;
  invoiceNumber: string;
  reasons: string[];
}

export interface CsvParseResult {
  validRows: ParsedInvoiceRow[];
  rejectedRows: RejectedCsvRow[];
  headerError: string | null;
  totalRows: number;
}

/**
 * Parses decimal rupee string strictly into integer paise without floating-point drift.
 * Accepts "45000", "45000.5", "45000.50", optional commas like "45,000.50".
 */
export function parseRupeesToPaise(raw: string): number | null {
  const cleaned = raw.trim().replaceAll(",", "");
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const rupees = Number(match[1]);
  const paisePart = (match[2] ?? "").padEnd(2, "0");
  const totalPaise = rupees * 100 + Number(paisePart);
  if (!Number.isSafeInteger(totalPaise) || totalPaise <= 0) return null;
  return totalPaise;
}

export function isValidCalendarDate(dateStr: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

const rawCsvRowSchema = z
  .object({
    client_name: z.string().trim().min(1, "client_name is required").max(120),
    phone: z
      .string()
      .trim()
      .min(7, "phone must be at least 7 characters")
      .max(24, "phone is too long"),
    language: z
      .string()
      .trim()
      .transform((v) => v.toLowerCase())
      .pipe(
        z.enum(["en", "hi", "mr", "hinglish"], {
          message: "language must be one of: en, hi, mr, hinglish",
        })
      ),
    invoice_number: z
      .string()
      .trim()
      .min(1, "invoice_number is required")
      .max(64, "invoice_number is too long"),
    amount_rupees: z
      .string()
      .trim()
      .refine((v) => parseRupeesToPaise(v) !== null, {
        message: "amount_rupees must be a positive number with at most 2 decimals",
      }),
    due_date: z
      .string()
      .trim()
      .refine((v) => isValidCalendarDate(v), {
        message: "due_date must be a valid YYYY-MM-DD date",
      }),
    past_invoices: z
      .string()
      .trim()
      .regex(/^\d+$/, "past_invoices must be a non-negative integer")
      .transform((v) => Number(v)),
    past_late: z
      .string()
      .trim()
      .regex(/^\d+$/, "past_late must be a non-negative integer")
      .transform((v) => Number(v)),
  })
  .superRefine((data, ctx) => {
    if (data.past_late > data.past_invoices) {
      ctx.addIssue({
        code: "custom",
        path: ["past_late"],
        message: "past_late cannot exceed past_invoices",
      });
    }
  });

/**
 * Minimal RFC-4180 CSV parser handling quoted fields, escaped quotes (""),
 * and CRLF/LF line endings.
 */
export function parseCsvMatrix(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i += 1;
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) {
    rows.push(row);
  }
  return rows;
}

export function parseAndValidateInvoicesCsv(csvText: string): CsvParseResult {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length === 0) {
    return {
      validRows: [],
      rejectedRows: [],
      headerError: "CSV file is empty.",
      totalRows: 0,
    };
  }

  const headers = matrix[0].map((h) => h.trim().toLowerCase());
  const missing = REQUIRED_CSV_COLUMNS.filter((col) => !headers.includes(col));
  if (missing.length > 0) {
    return {
      validRows: [],
      rejectedRows: [],
      headerError: `Missing required CSV column(s): ${missing.join(", ")}`,
      totalRows: 0,
    };
  }

  const colIndex = new Map<string, number>();
  headers.forEach((h, idx) => {
    if (!colIndex.has(h)) colIndex.set(h, idx);
  });

  const validRows: ParsedInvoiceRow[] = [];
  const rejectedRows: RejectedCsvRow[] = [];
  const seenInvoices = new Set<string>();

  for (let i = 1; i < matrix.length; i += 1) {
    const rawRow = matrix[i];
    const rowNumber = i + 1; // 1-indexed including header row
    const record = Object.fromEntries(
      REQUIRED_CSV_COLUMNS.map((col) => [col, rawRow[colIndex.get(col) ?? -1] ?? ""])
    );

    const parsed = rawCsvRowSchema.safeParse(record);
    if (!parsed.success) {
      rejectedRows.push({
        rowNumber,
        invoiceNumber: record.invoice_number.trim() || "(blank)",
        reasons: parsed.error.issues.map((issue) => issue.message),
      });
      continue;
    }

    const invoiceKey = parsed.data.invoice_number.toUpperCase();
    if (seenInvoices.has(invoiceKey)) {
      rejectedRows.push({
        rowNumber,
        invoiceNumber: parsed.data.invoice_number,
        reasons: ["Duplicate invoice_number within CSV file"],
      });
      continue;
    }
    seenInvoices.add(invoiceKey);

    const amountPaise = parseRupeesToPaise(parsed.data.amount_rupees);
    if (amountPaise === null) {
      rejectedRows.push({
        rowNumber,
        invoiceNumber: parsed.data.invoice_number,
        reasons: ["Invalid amount_rupees"],
      });
      continue;
    }

    validRows.push({
      rowNumber,
      clientName: parsed.data.client_name,
      phone: parsed.data.phone,
      language: parsed.data.language,
      invoiceNumber: parsed.data.invoice_number,
      amountPaise,
      dueDate: parsed.data.due_date,
      pastInvoices: parsed.data.past_invoices,
      pastLate: parsed.data.past_late,
    });
  }

  return {
    validRows,
    rejectedRows,
    headerError: null,
    totalRows: matrix.length - 1,
  };
}
