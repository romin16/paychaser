import { transitionInvoiceStatus, type QueryableClient } from "./state-machine.ts";
import type { InvoiceStatus } from "./types.ts";

export class PaymentError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface ProcessPaymentParams {
  payToken: string;
  amountPaise: number;
  idempotencyKey: string;
}

export interface ProcessPaymentResult {
  duplicate: boolean;
  paymentId: string | null;
  invoiceId: string;
  invoiceNumber: string;
  amountPaise: number;
  paidPaise: number;
  outstandingPaise: number;
  status: InvoiceStatus;
  promiseKept: boolean;
}

/**
 * Pure-DB-client transactional payment processor (testable with a mock QueryableClient).
 * Guarantees:
 * - Idempotency via UNIQUE(idempotency_key) ON CONFLICT DO NOTHING (repeated submits count once)
 * - Row-level lock (FOR UPDATE) prevents overpayment races
 * - Only this handler passes source: "PAYMENT_HANDLER" to transitionInvoiceStatus -> PAID
 * - Marks active OPEN promise KEPT when payments during the promise window cover it
 * - Rejects pending DRAFT reminders when invoice reaches PAID
 */
export async function processPaymentWithClient(
  client: QueryableClient,
  params: ProcessPaymentParams
): Promise<ProcessPaymentResult> {
  if (!Number.isSafeInteger(params.amountPaise) || params.amountPaise <= 0) {
    throw new PaymentError(400, "Payment amount must be a positive integer in paise.");
  }
  const key = params.idempotencyKey.trim();
  if (!key) {
    throw new PaymentError(400, "idempotencyKey is required.");
  }

  await client.query("BEGIN");
  try {
    const settingsRes = await client.query(`SELECT sim_now FROM settings WHERE id = 1`);
    if (settingsRes.rows.length === 0) {
      throw new PaymentError(500, "settings row (id = 1) is missing.");
    }
    const rawSimNow = settingsRes.rows[0].sim_now;
    const simNow = rawSimNow instanceof Date ? rawSimNow.toISOString() : String(rawSimNow);

    const invRes = await client.query(
      `SELECT id, number, amount_paise, paid_paise, status
       FROM invoices
       WHERE pay_token = $1
       FOR UPDATE`,
      [params.payToken]
    );
    if (invRes.rows.length === 0) {
      throw new PaymentError(404, "Payment link not found.");
    }

    const inv = invRes.rows[0];
    const invoiceId = String(inv.id);
    const invoiceNumber = String(inv.number);
    const totalAmountPaise = Number(inv.amount_paise);
    const currentPaidPaise = Number(inv.paid_paise);
    const currentStatus = String(inv.status) as InvoiceStatus;
    const outstandingPaise = Math.max(0, totalAmountPaise - currentPaidPaise);

    // Check idempotency FIRST so replaying an identical payment after the invoice is PAID still returns duplicate: true.
    const existingPayRes = await client.query(
      `SELECT id FROM payments WHERE idempotency_key = $1`,
      [key]
    );
    if (existingPayRes.rows.length > 0) {
      await client.query("COMMIT");
      return {
        duplicate: true,
        paymentId: String(existingPayRes.rows[0].id),
        invoiceId,
        invoiceNumber,
        amountPaise: params.amountPaise,
        paidPaise: currentPaidPaise,
        outstandingPaise,
        status: currentStatus,
        promiseKept: false,
      };
    }

    if (currentStatus === "PAID" || outstandingPaise === 0) {
      throw new PaymentError(409, "This invoice is already paid in full.");
    }

    if (params.amountPaise > outstandingPaise) {
      const formatted = new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: outstandingPaise % 100 === 0 ? 0 : 2,
      }).format(outstandingPaise / 100);
      throw new PaymentError(
        400,
        `Payment amount exceeds remaining balance of ${formatted}.`
      );
    }

    const insertRes = await client.query(
      `INSERT INTO payments (invoice_id, amount_paise, idempotency_key, created_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING id`,
      [invoiceId, params.amountPaise, key, simNow]
    );

    if (insertRes.rows.length === 0) {
      await client.query("COMMIT");
      return {
        duplicate: true,
        paymentId: null,
        invoiceId,
        invoiceNumber,
        amountPaise: params.amountPaise,
        paidPaise: currentPaidPaise,
        outstandingPaise,
        status: currentStatus,
        promiseKept: false,
      };
    }

    const paymentId = String(insertRes.rows[0].id);
    const newPaidPaise = currentPaidPaise + params.amountPaise;
    const newOutstandingPaise = Math.max(0, totalAmountPaise - newPaidPaise);

    await client.query(
      `UPDATE invoices SET paid_paise = $1, updated_at = $2 WHERE id = $3`,
      [newPaidPaise, simNow, invoiceId]
    );

    await client.query(
      `INSERT INTO events (invoice_id, type, actor, detail, created_at)
       VALUES ($1, 'PAYMENT_RECORDED', 'SYSTEM', $2::jsonb, $3)`,
      [
        invoiceId,
        JSON.stringify({
          payment_id: paymentId,
          amount_paise: params.amountPaise,
          idempotency_key: key,
          paid_paise: newPaidPaise,
          outstanding_paise: newOutstandingPaise,
        }),
        simNow,
      ]
    );

    // Mark open promise KEPT if payments recorded since promise creation cover it.
    let promiseKept = false;
    const openPromiseRes = await client.query(
      `SELECT id, amount_paise, paid_before_paise
       FROM promises
       WHERE invoice_id = $1 AND state = 'OPEN'`,
      [invoiceId]
    );
    if (openPromiseRes.rows.length > 0) {
      const p = openPromiseRes.rows[0];
      const promisedAmount = Number(p.amount_paise);
      const paidBefore = Number(p.paid_before_paise);
      if (newPaidPaise - paidBefore >= promisedAmount || newPaidPaise >= totalAmountPaise) {
        await client.query(`UPDATE promises SET state = 'KEPT' WHERE id = $1`, [p.id]);
        await client.query(
          `INSERT INTO events (invoice_id, type, actor, detail, created_at)
           VALUES ($1, 'PROMISE_KEPT', 'SYSTEM', $2::jsonb, $3)`,
          [
            invoiceId,
            JSON.stringify({ promise_id: p.id, amount_paise: promisedAmount }),
            simNow,
          ]
        );
        promiseKept = true;
      }
    }

    let finalStatus: InvoiceStatus = currentStatus;
    if (newPaidPaise >= totalAmountPaise) {
      const tr = await transitionInvoiceStatus(
        client,
        {
          invoiceId,
          event: "FULL_PAYMENT_RECEIVED",
          actor: "SYSTEM",
          source: "PAYMENT_HANDLER",
          at: simNow,
          detail: { payment_id: paymentId, amount_paise: params.amountPaise },
        },
        { manageTransaction: false }
      );
      finalStatus = tr.to;

      // Recalculate settled risk/priority to 0 and cancel any pending draft reminder.
      await client.query(
        `UPDATE invoices SET risk = 0, priority = 0, needs_review = FALSE, needs_review_reason = NULL, updated_at = $1
         WHERE id = $2`,
        [simNow, invoiceId]
      );
      await client.query(
        `UPDATE messages
         SET status = 'REJECTED',
             review_note = 'Invoice paid in full before draft was sent.'
         WHERE invoice_id = $1 AND status = 'DRAFT'`,
        [invoiceId]
      );
    }

    await client.query("COMMIT");
    return {
      duplicate: false,
      paymentId,
      invoiceId,
      invoiceNumber,
      amountPaise: params.amountPaise,
      paidPaise: newPaidPaise,
      outstandingPaise: newOutstandingPaise,
      status: finalStatus,
      promiseKept,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  }
}
