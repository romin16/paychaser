import "server-only";
import { getPool } from "./db";
import { buildPayLink, formatIstDate, formatPaise } from "./format";
import {
  buildSanitizedDecisionContext,
  generateAgentDecision,
  parseClientReply,
  runWithConcurrency,
  type LlmProviderName,
  type LlmUsageLog,
} from "./llm";
import { renderMessageTemplate } from "./llm-guardrails";
import {
  computeAllowedActions,
  computePriority,
  computeRiskBreakdown,
  getIstDateString,
  isWithinSendWindow,
} from "./rules";
import { transitionInvoiceStatus } from "./state-machine";
import type {
  AgentAction,
  ClientLanguage,
  InvoiceStatus,
  MessageDirection,
  MessageStatus,
  PromiseState,
  ReplyIntent,
} from "./types";

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

/**
 * Counts real-clock today's LLM calls in Asia/Kolkata from llm_calls table.
 * This is the ONLY place in business logic permitted to read the system clock (per SPEC.md).
 */
export async function countLlmCallsTodayRealClock(): Promise<number> {
  const pool = getPool();
  const res = await pool.query(
    `SELECT COUNT(*)::int AS count
     FROM llm_calls
     WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date`
  );
  return Number(res.rows[0]?.count ?? 0);
}

export async function recordLlmCall(entry: LlmUsageLog): Promise<void> {
  const pool = getPool();
  await pool.query(
    `INSERT INTO llm_calls (purpose, provider, input_tokens, output_tokens, ok)
     VALUES ($1, $2, $3, $4, $5)`,
    [entry.purpose, entry.provider, entry.inputTokens, entry.outputTokens, entry.ok]
  );
}

export interface AgentRunSummary {
  simNow: string;
  evaluated: number;
  draftsCreated: number;
  waited: number;
  skippedExistingDraft: number;
  skippedPaid: number;
  providerCounts: Record<LlmProviderName, number>;
  details: Array<{
    invoiceId: string;
    invoiceNumber: string;
    outcome: "draft_created" | "wait_only" | "chose_wait" | "skipped_existing_draft" | "skipped_paid";
    action?: AgentAction;
    provider?: LlmProviderName;
    reason?: string;
  }>;
}

/**
 * Runs the PayChaser agent loop (Phase 3):
 * 1. Updates overdue days, broken promises, risk, and priority using settings.sim_now.
 * 2. Computes allowed actions via rules.ts. Skips LLM if only WAIT is allowed or a draft exists.
 * 3. Runs at most 3 LLM calls in parallel.
 * 4. Validates output, renders {amount}, {due_date}, {pay_link}, saves DRAFT + event with full audit context.
 */
export async function runAgentLoop(options?: {
  invoiceIds?: string[];
}): Promise<AgentRunSummary> {
  const pool = getPool();
  const settingsRes = await pool.query(
    `SELECT sim_now, send_from::text AS send_from, send_to::text AS send_to
     FROM settings
     WHERE id = 1`
  );
  if (settingsRes.rows.length === 0) {
    throw new Error("settings row (id = 1) is missing. Run npm run db:seed first.");
  }
  const simNow = toIso(settingsRes.rows[0].sim_now);
  const sendFrom = String(settingsRes.rows[0].send_from);
  const sendTo = String(settingsRes.rows[0].send_to);

  const filterIds = options?.invoiceIds?.length ? options.invoiceIds : null;

  const [invoicesRes, promisesRes, messagesRes, hardshipEventsRes] = await Promise.all([
    filterIds
      ? pool.query(
          `SELECT i.id, i.number, i.amount_paise, i.paid_paise, i.due_date::text AS due_date,
                  i.status, i.pay_token,
                  c.name AS client_name, c.language, c.past_invoices, c.past_late
           FROM invoices i
           JOIN clients c ON c.id = i.client_id
           WHERE i.id = ANY($1::uuid[])`,
          [filterIds]
        )
      : pool.query(
          `SELECT i.id, i.number, i.amount_paise, i.paid_paise, i.due_date::text AS due_date,
                  i.status, i.pay_token,
                  c.name AS client_name, c.language, c.past_invoices, c.past_late
           FROM invoices i
           JOIN clients c ON c.id = i.client_id`
        ),
    pool.query(
      `SELECT invoice_id, state FROM promises`
    ),
    pool.query(
      `SELECT invoice_id, direction, status, body, action, created_at
       FROM messages
       ORDER BY created_at ASC`
    ),
    pool.query(
      `SELECT DISTINCT invoice_id
       FROM events
       WHERE invoice_id IS NOT NULL
         AND (type = 'HARDSHIP_REPORTED' OR detail->>'intent' = 'HARDSHIP')`
    ),
  ]);

  const promisesByInv = new Map<string, PromiseState[]>();
  for (const r of promisesRes.rows) {
    const id = String(r.invoice_id);
    const list = promisesByInv.get(id) ?? [];
    list.push(String(r.state) as PromiseState);
    promisesByInv.set(id, list);
  }

  const messagesByInv = new Map<
    string,
    Array<{
      direction: MessageDirection;
      status: MessageStatus;
      body: string;
      action: AgentAction | null;
      created_at: string;
    }>
  >();
  for (const r of messagesRes.rows) {
    const id = String(r.invoice_id);
    const list = messagesByInv.get(id) ?? [];
    list.push({
      direction: String(r.direction) as MessageDirection,
      status: String(r.status) as MessageStatus,
      body: String(r.body),
      action: r.action ? (String(r.action) as AgentAction) : null,
      created_at: toIso(r.created_at),
    });
    messagesByInv.set(id, list);
  }

  const hardshipSet = new Set(hardshipEventsRes.rows.map((r) => String(r.invoice_id)));

  // Step 1: Recalculate and persist risk & priority for every evaluated invoice.
  const candidates: Array<{
    id: string;
    number: string;
    payToken: string;
    amountPaise: number;
    paidPaise: number;
    dueDate: string;
    status: InvoiceStatus;
    clientName: string;
    language: ClientLanguage;
    pastInvoices: number;
    pastLate: number;
    brokenPromises: number;
    daysOverdue: number;
    allowedActions: AgentAction[];
    messages: Array<{
      direction: MessageDirection;
      status: MessageStatus;
      body: string;
      action: AgentAction | null;
      created_at: string;
    }>;
  }> = [];

  const summary: AgentRunSummary = {
    simNow,
    evaluated: invoicesRes.rows.length,
    draftsCreated: 0,
    waited: 0,
    skippedExistingDraft: 0,
    skippedPaid: 0,
    providerCounts: { sarvam: 0, openai: 0, template: 0, cache: 0 },
    details: [],
  };

  for (const row of invoicesRes.rows) {
    const id = String(row.id);
    const number = String(row.number);
    const amountPaise = Number(row.amount_paise);
    const paidPaise = Number(row.paid_paise);
    const dueDate = String(row.due_date);
    const status = String(row.status) as InvoiceStatus;
    const invPromises = promisesByInv.get(id) ?? [];
    const brokenPromises = invPromises.filter((s) => s === "BROKEN").length;
    const hasOpenPromise = invPromises.includes("OPEN");
    const invMessages = messagesByInv.get(id) ?? [];
    const hasPendingDraft = invMessages.some((m) => m.status === "DRAFT");

    const riskBreakdown =
      status === "PAID"
        ? { daysOverdue: 0, risk: 0 }
        : computeRiskBreakdown(
            {
              dueDate,
              brokenPromises,
              pastInvoices: Number(row.past_invoices),
              pastLate: Number(row.past_late),
            },
            simNow
          );
    const priority =
      status === "PAID" ? 0 : computePriority(amountPaise, paidPaise, riskBreakdown.risk);

    await pool.query(
      `UPDATE invoices SET risk = $1, priority = $2, updated_at = $3 WHERE id = $4`,
      [riskBreakdown.risk, priority, simNow, id]
    );

    if (status === "PAID") {
      summary.skippedPaid += 1;
      summary.details.push({ invoiceId: id, invoiceNumber: number, outcome: "skipped_paid" });
      continue;
    }

    if (hasPendingDraft) {
      summary.skippedExistingDraft += 1;
      summary.details.push({
        invoiceId: id,
        invoiceNumber: number,
        outcome: "skipped_existing_draft",
      });
      continue;
    }

    const allowed = computeAllowedActions(
      {
        status,
        dueDate,
        brokenPromises,
        hasOpenPromise,
        hasHardship: hardshipSet.has(id),
        messages: invMessages.map((m) => ({
          direction: m.direction,
          status: m.status,
          action: m.action,
          created_at: m.created_at,
        })),
        sendFrom,
        sendTo,
      },
      simNow
    );

    // Step 2: If only WAIT is allowed, skip the LLM entirely.
    if (allowed.actions.length === 1 && allowed.actions[0] === "WAIT") {
      summary.waited += 1;
      summary.details.push({
        invoiceId: id,
        invoiceNumber: number,
        outcome: "wait_only",
        action: "WAIT",
        reason: allowed.blockedReasons.join(" ") || "Only WAIT allowed.",
      });
      continue;
    }

    candidates.push({
      id,
      number,
      payToken: String(row.pay_token),
      amountPaise,
      paidPaise,
      dueDate,
      status,
      clientName: String(row.client_name),
      language: String(row.language) as ClientLanguage,
      pastInvoices: Number(row.past_invoices),
      pastLate: Number(row.past_late),
      brokenPromises,
      daysOverdue: riskBreakdown.daysOverdue,
      allowedActions: allowed.actions,
      messages: invMessages,
    });
  }

  // Step 3: At most 3 LLM calls in parallel.
  const results = await runWithConcurrency(candidates, 3, async (c) => {
    const context = buildSanitizedDecisionContext({
      clientName: c.clientName,
      language: c.language,
      status: c.status,
      amountPaise: c.amountPaise,
      paidPaise: c.paidPaise,
      dueDate: c.dueDate,
      daysOverdue: c.daysOverdue,
      brokenPromises: c.brokenPromises,
      pastInvoices: c.pastInvoices,
      pastLate: c.pastLate,
      allowedActions: c.allowedActions,
      messages: c.messages,
    });

    const adapterRes = await generateAgentDecision(context, {
      recordCall: recordLlmCall,
      countCallsToday: countLlmCallsTodayRealClock,
    });

    return { candidate: c, context, adapterRes };
  });

  // Step 4-6: Persist drafts and decision audit events.
  for (const { candidate, context, adapterRes } of results) {
    summary.providerCounts[adapterRes.provider] += 1;
    const { action, reason, message_template } = adapterRes.output;

    if (action === "WAIT") {
      await pool.query(
        `INSERT INTO events (invoice_id, type, actor, detail, created_at)
         VALUES ($1, 'AGENT_DECIDED_WAIT', 'AGENT', $2::jsonb, $3)`,
        [
          candidate.id,
          JSON.stringify({
            action,
            reason,
            provider: adapterRes.provider,
            fallback_reason: adapterRes.fallbackReason,
            allowed_actions: candidate.allowedActions,
            context_seen: context,
          }),
          simNow,
        ]
      );
      summary.waited += 1;
      summary.details.push({
        invoiceId: candidate.id,
        invoiceNumber: candidate.number,
        outcome: "chose_wait",
        action,
        provider: adapterRes.provider,
        reason,
      });
      continue;
    }

    const isEscalationTask = action === "ESCALATE";
    const outstandingPaise = Math.max(0, candidate.amountPaise - candidate.paidPaise);
    const renderedBody = isEscalationTask
      ? "Internal owner task: review and approve escalation. No message will be sent to the client."
      : renderMessageTemplate(message_template, {
          amount: formatPaise(outstandingPaise),
          dueDate: formatIstDate(candidate.dueDate),
          payLink: buildPayLink(candidate.payToken),
          invoiceNumber: candidate.number,
        });

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const msgRes = await client.query(
        `INSERT INTO messages (invoice_id, direction, body, status, action, reason, created_at)
         VALUES ($1, 'OUTBOUND', $2, 'DRAFT', $3, $4, $5)
         ON CONFLICT (invoice_id) WHERE status = 'DRAFT' DO NOTHING
         RETURNING id`,
        [candidate.id, renderedBody, action, reason, simNow]
      );

      if (msgRes.rows.length === 0) {
        await client.query("ROLLBACK");
        summary.skippedExistingDraft += 1;
        summary.details.push({
          invoiceId: candidate.id,
          invoiceNumber: candidate.number,
          outcome: "skipped_existing_draft",
        });
        continue;
      }

      const messageId = String(msgRes.rows[0].id);
      await client.query(
        `INSERT INTO events (invoice_id, type, actor, detail, created_at)
         VALUES ($1, 'AGENT_DRAFT_CREATED', 'AGENT', $2::jsonb, $3)`,
        [
          candidate.id,
          JSON.stringify({
            message_id: messageId,
            action,
            reason,
            provider: adapterRes.provider,
            fallback_reason: adapterRes.fallbackReason,
            allowed_actions: candidate.allowedActions,
            context_seen: context,
          }),
          simNow,
        ]
      );
      await client.query("COMMIT");

      summary.draftsCreated += 1;
      summary.details.push({
        invoiceId: candidate.id,
        invoiceNumber: candidate.number,
        outcome: "draft_created",
        action,
        provider: adapterRes.provider,
        reason,
      });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  return summary;
}

export interface ApprovalActionResult {
  messageId: string;
  invoiceId: string;
  status: "SENT" | "REJECTED" | "ESCALATED_TASK";
  newInvoiceStatus: InvoiceStatus | null;
}

/**
 * Approves a single DRAFT message (with optional edited body), enforces sending window,
 * marks message SENT, logs owner event, and performs state transition if NEW or ESCALATE.
 */
export async function approveDraft(
  messageId: string,
  editedBody?: string
): Promise<ApprovalActionResult> {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const settingsRes = await client.query(
      `SELECT sim_now, send_from::text AS send_from, send_to::text AS send_to
       FROM settings WHERE id = 1`
    );
    if (settingsRes.rows.length === 0) {
      throw new Error("settings row (id = 1) is missing.");
    }
    const simNow = toIso(settingsRes.rows[0].sim_now);
    const sendFrom = String(settingsRes.rows[0].send_from);
    const sendTo = String(settingsRes.rows[0].send_to);

    const msgRes = await client.query(
      `SELECT m.id, m.invoice_id, m.body, m.status, m.action, i.status AS invoice_status
       FROM messages m
       JOIN invoices i ON i.id = m.invoice_id
       WHERE m.id = $1
       FOR UPDATE`,
      [messageId]
    );
    if (msgRes.rows.length === 0) {
      throw new HttpStatusError(404, "Draft not found.");
    }
    const row = msgRes.rows[0];
    if (String(row.status) !== "DRAFT") {
      throw new HttpStatusError(409, `Message is already ${row.status}.`);
    }

    const invoiceId = String(row.invoice_id);
    const invoiceStatus = String(row.invoice_status) as InvoiceStatus;
    const action = row.action ? (String(row.action) as AgentAction) : null;

    // Internal ESCALATE owner tasks send NO client message and only transition invoice state.
    if (action === "ESCALATE") {
      await client.query(
        `UPDATE messages
         SET status = 'REJECTED',
             review_note = 'Internal escalation approved — no client message sent.'
         WHERE id = $1`,
        [messageId]
      );
      await client.query(
        `INSERT INTO events (invoice_id, type, actor, detail, created_at)
         VALUES ($1, 'ESCALATION_TASK_APPROVED', 'OWNER', $2::jsonb, $3)`,
        [invoiceId, JSON.stringify({ message_id: messageId, internal_task: true }), simNow]
      );

      let newInvoiceStatus: InvoiceStatus | null = null;
      if (invoiceStatus !== "PAID" && invoiceStatus !== "ESCALATED") {
        const tr = await transitionInvoiceStatus(
          client,
          {
            invoiceId,
            event: "ESCALATION_APPROVED",
            actor: "OWNER",
            at: simNow,
            detail: { message_id: messageId, internal_task: true },
          },
          { manageTransaction: false }
        );
        newInvoiceStatus = tr.to;
      }

      await client.query("COMMIT");
      return { messageId, invoiceId, status: "ESCALATED_TASK", newInvoiceStatus };
    }

    if (!isWithinSendWindow(simNow, sendFrom, sendTo)) {
      throw new HttpStatusError(
        409,
        `Cannot send outside sending window (${sendFrom.slice(0, 5)}–${sendTo.slice(0, 5)} IST).`
      );
    }

    const originalBody = String(row.body);
    const finalBody = editedBody !== undefined ? editedBody.trim() : originalBody;
    if (!finalBody) {
      throw new HttpStatusError(400, "Message body cannot be empty.");
    }
    const wasEdited = finalBody !== originalBody;

    await client.query(
      `UPDATE messages SET status = 'SENT', body = $1, created_at = $2 WHERE id = $3`,
      [finalBody, simNow, messageId]
    );

    await client.query(
      `INSERT INTO events (invoice_id, type, actor, detail, created_at)
       VALUES ($1, $2, 'OWNER', $3::jsonb, $4)`,
      [
        invoiceId,
        wasEdited ? "DRAFT_EDITED_AND_APPROVED" : "DRAFT_APPROVED",
        JSON.stringify({ message_id: messageId, action, edited: wasEdited }),
        simNow,
      ]
    );

    let newInvoiceStatus: InvoiceStatus | null = null;
    if (invoiceStatus === "NEW") {
      const tr = await transitionInvoiceStatus(
        client,
        {
          invoiceId,
          event: "FIRST_MESSAGE_APPROVED",
          actor: "OWNER",
          at: simNow,
          detail: { message_id: messageId, action },
        },
        { manageTransaction: false }
      );
      newInvoiceStatus = tr.to;
    }

    await client.query("COMMIT");
    return { messageId, invoiceId, status: "SENT", newInvoiceStatus };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function rejectDraft(messageId: string): Promise<ApprovalActionResult> {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const settingsRes = await client.query(`SELECT sim_now FROM settings WHERE id = 1`);
    const simNow = toIso(settingsRes.rows[0]?.sim_now ?? new Date().toISOString());

    const msgRes = await client.query(
      `SELECT id, invoice_id, status, action FROM messages WHERE id = $1 FOR UPDATE`,
      [messageId]
    );
    if (msgRes.rows.length === 0) {
      throw new HttpStatusError(404, "Draft not found.");
    }
    const row = msgRes.rows[0];
    if (String(row.status) !== "DRAFT") {
      throw new HttpStatusError(409, `Message is already ${row.status}.`);
    }
    const invoiceId = String(row.invoice_id);

    await client.query(`UPDATE messages SET status = 'REJECTED' WHERE id = $1`, [messageId]);
    await client.query(
      `INSERT INTO events (invoice_id, type, actor, detail, created_at)
       VALUES ($1, 'DRAFT_REJECTED', 'OWNER', $2::jsonb, $3)`,
      [
        invoiceId,
        JSON.stringify({ message_id: messageId, action: row.action }),
        simNow,
      ]
    );

    await client.query("COMMIT");
    return { messageId, invoiceId, status: "REJECTED", newInvoiceStatus: null };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function approveAllDrafts(): Promise<{
  approvedCount: number;
  results: ApprovalActionResult[];
}> {
  const pool = getPool();
  const settingsRes = await pool.query(
    `SELECT sim_now, send_from::text AS send_from, send_to::text AS send_to
     FROM settings WHERE id = 1`
  );
  if (settingsRes.rows.length === 0) {
    throw new Error("settings row (id = 1) is missing.");
  }
  const simNow = toIso(settingsRes.rows[0].sim_now);
  const sendFrom = String(settingsRes.rows[0].send_from);
  const sendTo = String(settingsRes.rows[0].send_to);

  const draftsRes = await pool.query(
    `SELECT id, action FROM messages WHERE status = 'DRAFT' ORDER BY created_at ASC`
  );
  const hasClientMessageDraft = draftsRes.rows.some(
    (row) => String(row.action ?? "") !== "ESCALATE"
  );
  if (hasClientMessageDraft && !isWithinSendWindow(simNow, sendFrom, sendTo)) {
    throw new HttpStatusError(
      409,
      `Cannot approve client messages outside sending window (${sendFrom.slice(0, 5)}–${sendTo.slice(0, 5)} IST).`
    );
  }
  const results: ApprovalActionResult[] = [];
  for (const row of draftsRes.rows) {
    results.push(await approveDraft(String(row.id)));
  }
  return { approvedCount: results.length, results };
}

export interface ReplyProcessingResult {
  messageId: string;
  invoiceId: string;
  intent: ReplyIntent;
  confidence: number;
  summary: string;
  provider: LlmProviderName;
  needsReview: boolean;
  reviewNote: string | null;
  promisedDate: string | null;
  promisedAmountPaise: number | null;
  newStatus: InvoiceStatus | null;
  agentReRun: AgentRunSummary;
}

/**
 * Saves an inbound simulated client reply, parses it via the LLM adapter (with template fallback),
 * enforces confidence >= 0.6 and non-past promise date guards, never sets PAID, updates promises/state,
 * and re-runs the agent loop for that invoice.
 */
export async function processClientReply(
  invoiceId: string,
  replyText: string
): Promise<ReplyProcessingResult> {
  const pool = getPool();
  const settingsRes = await pool.query(`SELECT sim_now FROM settings WHERE id = 1`);
  if (settingsRes.rows.length === 0) {
    throw new Error("settings row (id = 1) is missing.");
  }
  const simNow = toIso(settingsRes.rows[0].sim_now);
  const todayIst = getIstDateString(simNow);

  const invCheck = await pool.query(
    `SELECT id, amount_paise, paid_paise, status FROM invoices WHERE id = $1`,
    [invoiceId]
  );
  if (invCheck.rows.length === 0) {
    throw new HttpStatusError(404, "Invoice not found.");
  }

  // Call LLM adapter BEFORE opening DB write transaction (never hold row locks across HTTP calls).
  const adapterRes = await parseClientReply(replyText, todayIst, {
    recordCall: recordLlmCall,
    countCallsToday: countLlmCallsTodayRealClock,
  });
  const parsed = adapterRes.output;

  const client = await pool.connect();
  let messageId = "";
  let needsReview = false;
  let reviewNote: string | null = null;
  let promisedDate: string | null = null;
  let promisedAmountPaise: number | null = null;
  let newStatus: InvoiceStatus | null = null;

  try {
    await client.query("BEGIN");
    const lockedRes = await client.query(
      `SELECT id, amount_paise, paid_paise, status FROM invoices WHERE id = $1 FOR UPDATE`,
      [invoiceId]
    );
    const inv = lockedRes.rows[0];
    const currentStatus = String(inv.status) as InvoiceStatus;
    const amountPaise = Number(inv.amount_paise);
    const paidPaise = Number(inv.paid_paise);
    const outstandingPaise = Math.max(0, amountPaise - paidPaise);

    const lowConfidence = parsed.confidence < 0.6;
    const invalidPromiseDate =
      parsed.intent === "PROMISE" &&
      (!parsed.promised_date || parsed.promised_date < todayIst);

    if (lowConfidence) {
      needsReview = true;
      reviewNote = `Low confidence (${Math.round(parsed.confidence * 100)}%) — no automatic state change.`;
    } else if (invalidPromiseDate) {
      needsReview = true;
      reviewNote = parsed.promised_date
        ? `Promised date (${parsed.promised_date}) is in the past vs ${todayIst} — marked Needs review.`
        : "Promise reply is missing a valid date — marked Needs review.";
    } else if (parsed.intent === "CLAIMS_PAID") {
      // Spec: only the payment handler can set PAID.
      needsReview = true;
      reviewNote = "Client claims already paid — verify payment manually before marking PAID.";
    } else if (parsed.intent === "DISPUTE") {
      needsReview = true;
      reviewNote = `Client disputed invoice: ${parsed.summary}`;
    } else if (
      parsed.intent === "PROMISE" &&
      (currentStatus === "DISPUTED" || currentStatus === "ESCALATED" || currentStatus === "PAID")
    ) {
      needsReview = true;
      reviewNote = `Client sent a promise while invoice is ${currentStatus} — owner review required.`;
    }

    const msgRes = await client.query(
      `INSERT INTO messages (invoice_id, direction, body, status, needs_review, review_note, created_at)
       VALUES ($1, 'INBOUND', $2, 'RECEIVED', $3, $4, $5)
       RETURNING id`,
      [invoiceId, replyText.trim(), needsReview, reviewNote, simNow]
    );
    messageId = String(msgRes.rows[0].id);

    if (needsReview) {
      await client.query(
        `UPDATE invoices SET needs_review = TRUE, needs_review_reason = $1, updated_at = $2
         WHERE id = $3`,
        [reviewNote, simNow, invoiceId]
      );
    }

    if (lowConfidence || invalidPromiseDate) {
      await client.query(
        `INSERT INTO events (invoice_id, type, actor, detail, created_at)
         VALUES ($1, 'REPLY_NEEDS_REVIEW', 'CLIENT', $2::jsonb, $3)`,
        [
          invoiceId,
          JSON.stringify({
            message_id: messageId,
            intent: parsed.intent,
            confidence: parsed.confidence,
            promised_date: parsed.promised_date,
            summary: parsed.summary,
            provider: adapterRes.provider,
            reason: reviewNote,
          }),
          simNow,
        ]
      );
    } else if (parsed.intent === "PROMISE" && !needsReview && parsed.promised_date) {
      promisedDate = parsed.promised_date;
      // Spec: a promise with no amount means the full outstanding amount.
      promisedAmountPaise =
        parsed.promised_amount !== null
          ? parsed.promised_amount * 100
          : outstandingPaise;

      await client.query(
        `UPDATE promises SET state = 'SUPERSEDED' WHERE invoice_id = $1 AND state = 'OPEN'`,
        [invoiceId]
      );

      if (promisedAmountPaise > 0) {
        await client.query(
          `INSERT INTO promises (invoice_id, promised_date, amount_paise, paid_before_paise, state, created_at)
           VALUES ($1, $2::date, $3, $4, 'OPEN', $5)`,
          [invoiceId, promisedDate, promisedAmountPaise, paidPaise, simNow]
        );
      }

      const tr = await transitionInvoiceStatus(
        client,
        {
          invoiceId,
          event: "CLIENT_PROMISED",
          actor: "CLIENT",
          at: simNow,
          detail: {
            message_id: messageId,
            intent: "PROMISE",
            promised_date: promisedDate,
            promised_amount_paise: promisedAmountPaise,
            confidence: parsed.confidence,
            summary: parsed.summary,
            provider: adapterRes.provider,
          },
        },
        { manageTransaction: false }
      );
      newStatus = tr.to;
    } else if (parsed.intent === "CLAIMS_PAID") {
      await client.query(
        `INSERT INTO events (invoice_id, type, actor, detail, created_at)
         VALUES ($1, 'REPLY_CLAIMS_PAID', 'CLIENT', $2::jsonb, $3)`,
        [
          invoiceId,
          JSON.stringify({
            message_id: messageId,
            intent: "CLAIMS_PAID",
            confidence: parsed.confidence,
            summary: parsed.summary,
            provider: adapterRes.provider,
          }),
          simNow,
        ]
      );
    } else if (parsed.intent === "DISPUTE" && currentStatus !== "PAID") {
      const tr = await transitionInvoiceStatus(
        client,
        {
          invoiceId,
          event: "CLIENT_DISPUTED",
          actor: "CLIENT",
          at: simNow,
          detail: {
            message_id: messageId,
            intent: "DISPUTE",
            confidence: parsed.confidence,
            summary: parsed.summary,
            provider: adapterRes.provider,
          },
        },
        { manageTransaction: false }
      );
      newStatus = tr.to;
    } else if (parsed.intent === "HARDSHIP") {
      await client.query(
        `INSERT INTO events (invoice_id, type, actor, detail, created_at)
         VALUES ($1, 'HARDSHIP_REPORTED', 'CLIENT', $2::jsonb, $3)`,
        [
          invoiceId,
          JSON.stringify({
            message_id: messageId,
            intent: "HARDSHIP",
            confidence: parsed.confidence,
            summary: parsed.summary,
            provider: adapterRes.provider,
          }),
          simNow,
        ]
      );
    } else {
      await client.query(
        `INSERT INTO events (invoice_id, type, actor, detail, created_at)
         VALUES ($1, 'REPLY_RECEIVED', 'CLIENT', $2::jsonb, $3)`,
        [
          invoiceId,
          JSON.stringify({
            message_id: messageId,
            intent: parsed.intent,
            confidence: parsed.confidence,
            summary: parsed.summary,
            provider: adapterRes.provider,
          }),
          simNow,
        ]
      );
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  // Spec: Agent loop runs after a client reply.
  const agentReRun = await runAgentLoop({ invoiceIds: [invoiceId] });

  return {
    messageId,
    invoiceId,
    intent: parsed.intent,
    confidence: parsed.confidence,
    summary: parsed.summary,
    provider: adapterRes.provider,
    needsReview,
    reviewNote,
    promisedDate,
    promisedAmountPaise,
    newStatus,
    agentReRun,
  };
}

export class HttpStatusError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
