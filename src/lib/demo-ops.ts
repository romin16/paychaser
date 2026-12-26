import "server-only";
import { runAgentLoop, type AgentRunSummary } from "./agent";
import { getPool } from "./db";
import { processPaymentWithClient, type ProcessPaymentResult } from "./payments";
import { computePriority, computeRiskBreakdown, getIstDateString, sortByPriorityDesc } from "./rules";
import {
  SEED_CLIENTS,
  SEED_EVENTS,
  SEED_INVOICES,
  SEED_MESSAGES,
  SEED_PAYMENTS,
  SEED_PROMISES,
  SEED_SETTINGS,
} from "./seed-data";
import { transitionInvoiceStatus } from "./state-machine";
import type { InvoiceStatus } from "./types";

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

export async function processSimulatedPayment(params: {
  payToken: string;
  amountPaise: number;
  idempotencyKey: string;
}): Promise<ProcessPaymentResult> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    return await processPaymentWithClient(client, params);
  } finally {
    client.release();
  }
}

export interface BrokenPromiseChange {
  invoiceId: string;
  invoiceNumber: string;
  clientName: string;
  promisedDate: string;
  amountPaise: number;
}

export interface PriorityMovement {
  invoiceId: string;
  invoiceNumber: string;
  clientName: string;
  oldRank: number;
  newRank: number;
  oldPriority: number;
  newPriority: number;
  oldRisk: number;
  newRisk: number;
  oldStatus: InvoiceStatus;
  newStatus: InvoiceStatus;
}

export interface SkipDaysResult {
  fromSimNow: string;
  toSimNow: string;
  daysSkipped: number;
  promisesBroken: BrokenPromiseChange[];
  promisesKept: number;
  prioritiesMoved: PriorityMovement[];
  newDrafts: Array<{
    invoiceId: string;
    invoiceNumber: string;
    action: string;
    provider: string;
  }>;
  agentSummary: AgentRunSummary;
}

/**
 * Advances settings.sim_now by `days` (default 3 days = +72h, preserving IST time of day),
 * breaks any overdue unfulfilled OPEN promises, updates priorities/risks, logs CLOCK_ADVANCED,
 * runs the agent loop, and returns a human-readable diff of everything that changed.
 */
export async function skipSimulatedDays(days = 3): Promise<SkipDaysResult> {
  const pool = getPool();
  const client = await pool.connect();

  let fromSimNow = "";
  let toSimNow = "";
  const promisesBroken: BrokenPromiseChange[] = [];
  let promisesKept = 0;

  const beforeMap = new Map<
    string,
    {
      id: string;
      number: string;
      clientName: string;
      status: InvoiceStatus;
      risk: number;
      priority: number;
      due_date: string;
    }
  >();

  try {
    await client.query("BEGIN");

    const settingsRes = await client.query(
      `SELECT sim_now FROM settings WHERE id = 1 FOR UPDATE`
    );
    if (settingsRes.rows.length === 0) {
      throw new Error("settings row (id = 1) is missing. Run npm run db:seed first.");
    }
    fromSimNow = toIso(settingsRes.rows[0].sim_now);
    const nextDate = new Date(new Date(fromSimNow).getTime() + days * 86_400_000);
    toSimNow = nextDate.toISOString();
    const newTodayIst = getIstDateString(toSimNow);

    // Snapshot before state (ordered by live priority)
    const invBeforeRes = await client.query(`
      SELECT i.id, i.number, i.status, i.risk, i.priority, i.due_date::text AS due_date,
             i.amount_paise, i.paid_paise, c.name AS client_name, c.past_invoices, c.past_late
      FROM invoices i
      JOIN clients c ON c.id = i.client_id
    `);
    for (const r of invBeforeRes.rows) {
      beforeMap.set(String(r.id), {
        id: String(r.id),
        number: String(r.number),
        clientName: String(r.client_name),
        status: String(r.status) as InvoiceStatus,
        risk: Number(r.risk),
        priority: Number(r.priority),
        due_date: String(r.due_date),
      });
    }

    await client.query(`UPDATE settings SET sim_now = $1 WHERE id = 1`, [toSimNow]);

    // Check every OPEN promise whose promised_date ended before newTodayIst
    const openPromisesRes = await client.query(`
      SELECT p.id, p.invoice_id, p.promised_date::text AS promised_date, p.amount_paise, p.paid_before_paise,
             i.number AS invoice_number, i.amount_paise AS inv_amount_paise, i.paid_paise AS inv_paid_paise,
             i.status AS inv_status, c.name AS client_name
      FROM promises p
      JOIN invoices i ON i.id = p.invoice_id
      JOIN clients c ON c.id = i.client_id
      WHERE p.state = 'OPEN'
      FOR UPDATE OF p, i
    `);

    for (const p of openPromisesRes.rows) {
      const promisedDate = String(p.promised_date);
      if (promisedDate >= newTodayIst) continue;

      const invoiceId = String(p.invoice_id);
      const promisedAmount = Number(p.amount_paise);
      const paidBefore = Number(p.paid_before_paise);
      const invPaid = Number(p.inv_paid_paise);
      const invAmount = Number(p.inv_amount_paise);
      const invStatus = String(p.inv_status) as InvoiceStatus;

      if (invPaid - paidBefore >= promisedAmount || invPaid >= invAmount) {
        await client.query(`UPDATE promises SET state = 'KEPT' WHERE id = $1`, [p.id]);
        await client.query(
          `INSERT INTO events (invoice_id, type, actor, detail, created_at)
           VALUES ($1, 'PROMISE_KEPT', 'SYSTEM', $2::jsonb, $3)`,
          [invoiceId, JSON.stringify({ promise_id: p.id, promised_date: promisedDate }), toSimNow]
        );
        promisesKept += 1;
      } else {
        await client.query(`UPDATE promises SET state = 'BROKEN' WHERE id = $1`, [p.id]);
        await client.query(
          `INSERT INTO events (invoice_id, type, actor, detail, created_at)
           VALUES ($1, 'PROMISE_BROKEN', 'SYSTEM', $2::jsonb, $3)`,
          [
            invoiceId,
            JSON.stringify({
              promise_id: p.id,
              promised_date: promisedDate,
              amount_paise: promisedAmount,
            }),
            toSimNow,
          ]
        );

        if (invStatus === "PROMISED") {
          await transitionInvoiceStatus(
            client,
            {
              invoiceId,
              event: "PROMISE_BROKEN",
              actor: "SYSTEM",
              at: toSimNow,
              detail: { promise_id: p.id, promised_date: promisedDate },
            },
            { manageTransaction: false }
          );
        }

        promisesBroken.push({
          invoiceId,
          invoiceNumber: String(p.invoice_number),
          clientName: String(p.client_name),
          promisedDate,
          amountPaise: promisedAmount,
        });
      }
    }

    await client.query(
      `INSERT INTO events (invoice_id, type, actor, detail, created_at)
       VALUES (NULL, 'CLOCK_ADVANCED', 'OWNER', $1::jsonb, $2)`,
      [
        JSON.stringify({
          from: fromSimNow,
          to: toSimNow,
          days,
          promises_broken: promisesBroken.map((b) => b.invoiceNumber),
          promises_kept: promisesKept,
        }),
        toSimNow,
      ]
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  // Re-run agent loop at the new simulated time (updates risk, priority, and drafts new actions)
  const agentSummary = await runAgentLoop();

  // Compute after snapshot & priority/rank movements
  const [afterInvRes, brokenCountRes] = await Promise.all([
    pool.query(`
      SELECT i.id, i.number, i.status, i.risk, i.priority, i.due_date::text AS due_date,
             i.amount_paise, i.paid_paise, c.name AS client_name, c.past_invoices, c.past_late
      FROM invoices i
      JOIN clients c ON c.id = i.client_id
    `),
    pool.query(`SELECT invoice_id, COUNT(*)::int AS cnt FROM promises WHERE state = 'BROKEN' GROUP BY invoice_id`),
  ]);

  const brokenMap = new Map(brokenCountRes.rows.map((r) => [String(r.invoice_id), Number(r.cnt)]));
  const beforeSorted = sortByPriorityDesc(Array.from(beforeMap.values()));
  const beforeRank = new Map(beforeSorted.map((item, idx) => [item.id, idx + 1]));

  const afterItems = afterInvRes.rows.map((r) => {
    const id = String(r.id);
    const status = String(r.status) as InvoiceStatus;
    const riskBreakdown =
      status === "PAID"
        ? { risk: 0 }
        : computeRiskBreakdown(
            {
              dueDate: String(r.due_date),
              brokenPromises: brokenMap.get(id) ?? 0,
              pastInvoices: Number(r.past_invoices),
              pastLate: Number(r.past_late),
            },
            toSimNow
          );
    const priority =
      status === "PAID"
        ? 0
        : computePriority(Number(r.amount_paise), Number(r.paid_paise), riskBreakdown.risk);
    return {
      id,
      number: String(r.number),
      clientName: String(r.client_name),
      status,
      risk: riskBreakdown.risk,
      priority,
      due_date: String(r.due_date),
    };
  });

  const afterSorted = sortByPriorityDesc(afterItems);
  const prioritiesMoved: PriorityMovement[] = [];

  afterSorted.forEach((after, idx) => {
    const newRank = idx + 1;
    const before = beforeMap.get(after.id);
    if (!before) return;
    const oldRank = beforeRank.get(after.id) ?? newRank;
    if (
      before.priority !== after.priority ||
      oldRank !== newRank ||
      before.status !== after.status
    ) {
      prioritiesMoved.push({
        invoiceId: after.id,
        invoiceNumber: after.number,
        clientName: after.clientName,
        oldRank,
        newRank,
        oldPriority: before.priority,
        newPriority: after.priority,
        oldRisk: before.risk,
        newRisk: after.risk,
        oldStatus: before.status,
        newStatus: after.status,
      });
    }
  });

  prioritiesMoved.sort((a, b) => {
    const rankShiftA = Math.abs(a.oldRank - a.newRank);
    const rankShiftB = Math.abs(b.oldRank - b.newRank);
    if (rankShiftB !== rankShiftA) return rankShiftB - rankShiftA;
    return Math.abs(b.newPriority - b.oldPriority) - Math.abs(a.newPriority - a.oldPriority);
  });

  const newDrafts = agentSummary.details
    .filter((d) => d.outcome === "draft_created")
    .map((d) => ({
      invoiceId: d.invoiceId,
      invoiceNumber: d.invoiceNumber,
      action: d.action ?? "REMIND_GENTLE",
      provider: d.provider ?? "template",
    }));

  return {
    fromSimNow,
    toSimNow,
    daysSkipped: days,
    promisesBroken,
    promisesKept,
    prioritiesMoved,
    newDrafts,
    agentSummary,
  };
}

/**
 * Restores the exact 12 fictional seed invoices and starting simulated clock.
 * INTENTIONALLY preserves llm_calls so the daily LLM limit cannot be bypassed via reset.
 */
export async function resetDemoData(): Promise<{
  simNow: string;
  invoiceCount: number;
}> {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Do NOT truncate llm_calls (spec + prompt requirement).
    await client.query(
      `TRUNCATE TABLE events, payments, promises, messages, invoices, clients RESTART IDENTITY CASCADE`
    );

    await client.query(
      `INSERT INTO settings (id, sim_now, send_from, send_to)
       VALUES (1, $1, $2::time, $3::time)
       ON CONFLICT (id) DO UPDATE
       SET sim_now = EXCLUDED.sim_now,
           send_from = EXCLUDED.send_from,
           send_to = EXCLUDED.send_to`,
      [SEED_SETTINGS.sim_now, SEED_SETTINGS.send_from, SEED_SETTINGS.send_to]
    );

    for (const c of SEED_CLIENTS) {
      await client.query(
        `INSERT INTO clients (id, name, phone, language, past_invoices, past_late)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [c.id, c.name, c.phone, c.language, c.past_invoices, c.past_late]
      );
    }

    for (const inv of SEED_INVOICES) {
      await client.query(
        `INSERT INTO invoices (
           id, client_id, number, amount_paise, paid_paise, due_date, status, risk, priority,
           pay_token, needs_review, needs_review_reason, created_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8, $9, $10, $11, $12, $13, $13)`,
        [
          inv.id,
          inv.client_id,
          inv.number,
          inv.amount_paise,
          inv.paid_paise,
          inv.due_date,
          inv.status,
          inv.risk,
          inv.priority,
          inv.pay_token,
          inv.needs_review,
          inv.needs_review_reason,
          SEED_SETTINGS.sim_now,
        ]
      );
    }

    for (const m of SEED_MESSAGES) {
      await client.query(
        `INSERT INTO messages (
           id, invoice_id, direction, body, status, action, reason, needs_review, review_note, created_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          m.id,
          m.invoice_id,
          m.direction,
          m.body,
          m.status,
          m.action,
          m.reason,
          m.needs_review,
          m.review_note,
          m.created_at,
        ]
      );
    }

    for (const p of SEED_PROMISES) {
      await client.query(
        `INSERT INTO promises (id, invoice_id, promised_date, amount_paise, paid_before_paise, state, created_at)
         VALUES ($1, $2, $3::date, $4, $5, $6, $7)`,
        [
          p.id,
          p.invoice_id,
          p.promised_date,
          p.amount_paise,
          p.paid_before_paise,
          p.state,
          p.created_at,
        ]
      );
    }

    for (const pay of SEED_PAYMENTS) {
      await client.query(
        `INSERT INTO payments (id, invoice_id, amount_paise, idempotency_key, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [pay.id, pay.invoice_id, pay.amount_paise, pay.idempotency_key, pay.created_at]
      );
    }

    for (const ev of SEED_EVENTS) {
      await client.query(
        `INSERT INTO events (id, invoice_id, type, actor, detail, created_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
        [ev.id, ev.invoice_id, ev.type, ev.actor, JSON.stringify(ev.detail), ev.created_at]
      );
    }

    await client.query("COMMIT");
    return { simNow: SEED_SETTINGS.sim_now, invoiceCount: SEED_INVOICES.length };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function clearNeedsReviewFlag(invoiceId: string): Promise<{ ok: true }> {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const settingsRes = await client.query(`SELECT sim_now FROM settings WHERE id = 1`);
    const simNow = toIso(settingsRes.rows[0]?.sim_now ?? SEED_SETTINGS.sim_now);

    const invRes = await client.query(
      `SELECT id, needs_review_reason FROM invoices WHERE id = $1 FOR UPDATE`,
      [invoiceId]
    );
    if (invRes.rows.length === 0) {
      throw new Error("Invoice not found.");
    }
    const previousReason = invRes.rows[0].needs_review_reason ?? null;

    await client.query(
      `UPDATE invoices SET needs_review = FALSE, needs_review_reason = NULL, updated_at = $1
       WHERE id = $2`,
      [simNow, invoiceId]
    );
    await client.query(
      `UPDATE messages SET needs_review = FALSE WHERE invoice_id = $1 AND needs_review = TRUE`,
      [invoiceId]
    );
    await client.query(
      `INSERT INTO events (invoice_id, type, actor, detail, created_at)
       VALUES ($1, 'REVIEW_FLAG_CLEARED', 'OWNER', $2::jsonb, $3)`,
      [invoiceId, JSON.stringify({ previous_reason: previousReason }), simNow]
    );

    await client.query("COMMIT");
    return { ok: true };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
