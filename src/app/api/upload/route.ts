import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { parseAndValidateInvoicesCsv } from "@/lib/csv";
import { getPool } from "@/lib/db";
import { computePriority, computeRiskBreakdown } from "@/lib/rules";

export const dynamic = "force-dynamic";

const MAX_CSV_BYTES = 2 * 1024 * 1024; // 2 MB safety cap
const jsonBodySchema = z.object({
  csv: z.string().min(1, "CSV content is empty").max(MAX_CSV_BYTES),
});

export async function POST(request: Request) {
  try {
    let csvText = "";
    const contentType = request.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: "Please attach a CSV file under field name 'file'." },
          { status: 400 }
        );
      }
      if (file.size === 0) {
        return NextResponse.json({ error: "Uploaded CSV file is empty." }, { status: 400 });
      }
      if (file.size > MAX_CSV_BYTES) {
        return NextResponse.json(
          { error: "CSV file exceeds the 2 MB limit." },
          { status: 400 }
        );
      }
      csvText = await file.text();
    } else {
      const body = jsonBodySchema.safeParse(await request.json().catch(() => null));
      if (!body.success) {
        return NextResponse.json(
          { error: "Provide either multipart/form-data file or JSON { csv: string }." },
          { status: 400 }
        );
      }
      csvText = body.data.csv;
    }

    const parsed = parseAndValidateInvoicesCsv(csvText);
    if (parsed.headerError) {
      return NextResponse.json(
        {
          error: parsed.headerError,
          insertedCount: 0,
          insertedInvoiceNumbers: [],
          rejectedRows: [],
          totalRows: 0,
        },
        { status: 400 }
      );
    }

    const rejectedRows = [...parsed.rejectedRows];
    const insertedInvoiceNumbers: string[] = [];

    if (parsed.validRows.length === 0) {
      return NextResponse.json({
        insertedCount: 0,
        insertedInvoiceNumbers,
        rejectedRows,
        totalRows: parsed.totalRows,
      });
    }

    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const settingsRes = await client.query(
        "SELECT sim_now FROM settings WHERE id = 1"
      );
      if (settingsRes.rows.length === 0) {
        throw new Error("settings row (id = 1) is missing. Run npm run db:seed first.");
      }
      const simNow =
        settingsRes.rows[0].sim_now instanceof Date
          ? settingsRes.rows[0].sim_now.toISOString()
          : String(settingsRes.rows[0].sim_now);

      const candidateNumbers = parsed.validRows.map((r) => r.invoiceNumber);
      const existingRes = await client.query(
        "SELECT number FROM invoices WHERE number = ANY($1::text[])",
        [candidateNumbers]
      );
      const existingSet = new Set(
        existingRes.rows.map((r) => String(r.number).toUpperCase())
      );

      for (const row of parsed.validRows) {
        if (existingSet.has(row.invoiceNumber.toUpperCase())) {
          rejectedRows.push({
            rowNumber: row.rowNumber,
            invoiceNumber: row.invoiceNumber,
            reasons: ["Duplicate invoice_number (already exists in database)"],
          });
          continue;
        }

        const clientRes = await client.query(
          `INSERT INTO clients (name, phone, language, past_invoices, past_late)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id`,
          [row.clientName, row.phone, row.language, row.pastInvoices, row.pastLate]
        );
        const clientId = String(clientRes.rows[0].id);

        const riskBreakdown = computeRiskBreakdown(
          {
            dueDate: row.dueDate,
            brokenPromises: 0,
            pastInvoices: row.pastInvoices,
            pastLate: row.pastLate,
          },
          simNow
        );
        const priority = computePriority(row.amountPaise, 0, riskBreakdown.risk);
        const payToken = crypto.randomBytes(18).toString("base64url");

        const invRes = await client.query(
          `INSERT INTO invoices (
             client_id, number, amount_paise, paid_paise, due_date, status, risk, priority, pay_token, created_at, updated_at
           )
           VALUES ($1, $2, $3, 0, $4::date, 'NEW', $5, $6, $7, $8, $8)
           RETURNING id`,
          [
            clientId,
            row.invoiceNumber,
            row.amountPaise,
            row.dueDate,
            riskBreakdown.risk,
            priority,
            payToken,
            simNow,
          ]
        );
        const invoiceId = String(invRes.rows[0].id);

        await client.query(
          `INSERT INTO events (invoice_id, type, actor, detail, created_at)
           VALUES ($1, 'CSV_IMPORTED', 'OWNER', $2::jsonb, $3)`,
          [
            invoiceId,
            JSON.stringify({
              invoice_number: row.invoiceNumber,
              amount_paise: row.amountPaise,
              due_date: row.dueDate,
              language: row.language,
            }),
            simNow,
          ]
        );

        insertedInvoiceNumbers.push(row.invoiceNumber);
      }

      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }

    rejectedRows.sort((a, b) => a.rowNumber - b.rowNumber);

    return NextResponse.json({
      insertedCount: insertedInvoiceNumbers.length,
      insertedInvoiceNumbers,
      rejectedRows,
      totalRows: parsed.totalRows,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to import CSV.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
