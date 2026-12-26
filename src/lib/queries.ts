import "server-only";
import { getPool } from "./db";
import {
  computeAllowedActions,
  computePriority,
  computeRiskBreakdown,
  sortByPriorityDesc,
  type AllowedActionsResult,
  type RiskBreakdown,
} from "./rules";
import type {
  AgentAction,
  ClientLanguage,
  EventActor,
  InvoiceStatus,
  MessageDirection,
  MessageStatus,
  PromiseState,
  SettingsRecord,
} from "./types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface DashboardInvoiceItem {
  id: string;
  number: string;
  clientName: string;
  language: ClientLanguage;
  amountPaise: number;
  paidPaise: number;
  outstandingPaise: number;
  due_date: string;
  status: InvoiceStatus;
  risk: number;
  priority: number;
  daysOverdue: number;
  brokenPromises: number;
  openPromiseDate: string | null;
  openPromiseAmountPaise: number | null;
  allowedActions: AgentAction[];
  payToken: string;
  needsReview: boolean;
  needsReviewReason: string | null;
}

export interface DashboardData {
  settings: SettingsRecord;
  totals: {
    outstandingPaise: number;
    overduePaise: number;
    recoveredPaise: number;
    promisedPaise: number;
    invoiceCount: number;
    needsReviewCount: number;
  };
  queue: DashboardInvoiceItem[];
}

export interface CaseDetailData {
  settings: SettingsRecord;
  invoice: {
    id: string;
    number: string;
    amountPaise: number;
    paidPaise: number;
    outstandingPaise: number;
    dueDate: string;
    status: InvoiceStatus;
    risk: number;
    priority: number;
    payToken: string;
    needsReview: boolean;
    needsReviewReason: string | null;
  };
  client: {
    id: string;
    name: string;
    phone: string;
    language: ClientLanguage;
    pastInvoices: number;
    pastLate: number;
  };
  riskBreakdown: RiskBreakdown;
  allowed: AllowedActionsResult;
  brokenPromises: number;
  messages: Array<{
    id: string;
    direction: MessageDirection;
    body: string;
    status: MessageStatus;
    action: AgentAction | null;
    reason: string | null;
    needsReview: boolean;
    reviewNote: string | null;
    createdAt: string;
  }>;
  promises: Array<{
    id: string;
    promisedDate: string;
    amountPaise: number;
    paidBeforePaise: number;
    state: PromiseState;
    createdAt: string;
  }>;
  payments: Array<{
    id: string;
    amountPaise: number;
    idempotencyKey: string;
    createdAt: string;
  }>;
  events: Array<{
    id: string;
    type: string;
    actor: EventActor;
    detail: Record<string, unknown>;
    createdAt: string;
  }>;
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

async function fetchSettings(): Promise<SettingsRecord> {
  const pool = getPool();
  const res = await pool.query(
    `SELECT sim_now, send_from::text AS send_from, send_to::text AS send_to
     FROM settings
     WHERE id = 1`
  );
  if (res.rows.length === 0) {
    throw new Error("settings row (id = 1) is missing. Run npm run db:seed first.");
  }
  const row = res.rows[0];
  return {
    sim_now: toIso(row.sim_now),
    send_from: String(row.send_from),
    send_to: String(row.send_to),
  };
}

export async function getDashboardData(): Promise<DashboardData> {
  const pool = getPool();
  const settings = await fetchSettings();

  const [invoicesRes, promisesRes, messagesRes, hardshipEventsRes] = await Promise.all([
    pool.query(`
      SELECT
        i.id,
        i.number,
        i.amount_paise,
        i.paid_paise,
        i.due_date::text AS due_date,
        i.status,
        i.pay_token,
        i.needs_review,
        i.needs_review_reason,
        c.name AS client_name,
        c.language,
        c.past_invoices,
        c.past_late
      FROM invoices i
      JOIN clients c ON c.id = i.client_id
    `),
    pool.query(`
      SELECT invoice_id, promised_date::text AS promised_date, amount_paise, state
      FROM promises
    `),
    pool.query(`
      SELECT invoice_id, direction, status, action, created_at
      FROM messages
    `),
    pool.query(`
      SELECT DISTINCT invoice_id
      FROM events
      WHERE invoice_id IS NOT NULL
        AND (type = 'HARDSHIP_REPORTED' OR detail->>'intent' = 'HARDSHIP')
    `),
  ]);

  const promisesByInvoice = new Map<
    string,
    Array<{ promised_date: string; amount_paise: number; state: PromiseState }>
  >();
  for (const row of promisesRes.rows) {
    const id = String(row.invoice_id);
    const list = promisesByInvoice.get(id) ?? [];
    list.push({
      promised_date: String(row.promised_date),
      amount_paise: Number(row.amount_paise),
      state: String(row.state) as PromiseState,
    });
    promisesByInvoice.set(id, list);
  }

  const messagesByInvoice = new Map<
    string,
    Array<{
      direction: MessageDirection;
      status: MessageStatus;
      action: AgentAction | null;
      created_at: string;
    }>
  >();
  for (const row of messagesRes.rows) {
    const id = String(row.invoice_id);
    const list = messagesByInvoice.get(id) ?? [];
    list.push({
      direction: String(row.direction) as MessageDirection,
      status: String(row.status) as MessageStatus,
      action: row.action ? (String(row.action) as AgentAction) : null,
      created_at: toIso(row.created_at),
    });
    messagesByInvoice.set(id, list);
  }

  const hardshipInvoiceIds = new Set(
    hardshipEventsRes.rows.map((r) => String(r.invoice_id))
  );

  let outstandingPaise = 0;
  let overduePaise = 0;
  let recoveredPaise = 0;
  let promisedPaise = 0;
  let needsReviewCount = 0;

  const items: DashboardInvoiceItem[] = invoicesRes.rows.map((row) => {
    const id = String(row.id);
    const amountPaise = Number(row.amount_paise);
    const paidPaise = Number(row.paid_paise);
    const outstanding = Math.max(0, amountPaise - paidPaise);
    const status = String(row.status) as InvoiceStatus;
    const dueDate = String(row.due_date);
    const invPromises = promisesByInvoice.get(id) ?? [];
    const brokenPromises = invPromises.filter((p) => p.state === "BROKEN").length;
    const openPromise = invPromises.find((p) => p.state === "OPEN") ?? null;
    const invMessages = messagesByInvoice.get(id) ?? [];

    const riskBreakdown =
      status === "PAID"
        ? { daysOverdue: 0, overduePoints: 0, brokenPromisePoints: 0, historyPoints: 0, risk: 0 }
        : computeRiskBreakdown(
            {
              dueDate,
              brokenPromises,
              pastInvoices: Number(row.past_invoices),
              pastLate: Number(row.past_late),
            },
            settings.sim_now
          );

    const priority = status === "PAID" ? 0 : computePriority(amountPaise, paidPaise, riskBreakdown.risk);
    const allowed = computeAllowedActions(
      {
        status,
        dueDate,
        brokenPromises,
        hasOpenPromise: openPromise !== null,
        hasHardship: hardshipInvoiceIds.has(id),
        messages: invMessages,
        sendFrom: settings.send_from,
        sendTo: settings.send_to,
      },
      settings.sim_now
    );

    recoveredPaise += paidPaise;
    if (status !== "PAID") {
      outstandingPaise += outstanding;
      if (riskBreakdown.daysOverdue > 0) {
        overduePaise += outstanding;
      }
    }
    if (openPromise) {
      promisedPaise += openPromise.amount_paise;
    }
    const needsReview = Boolean(row.needs_review);
    if (needsReview) needsReviewCount += 1;

    return {
      id,
      number: String(row.number),
      clientName: String(row.client_name),
      language: String(row.language) as ClientLanguage,
      amountPaise,
      paidPaise,
      outstandingPaise: outstanding,
      due_date: dueDate,
      status,
      risk: riskBreakdown.risk,
      priority,
      daysOverdue: riskBreakdown.daysOverdue,
      brokenPromises,
      openPromiseDate: openPromise?.promised_date ?? null,
      openPromiseAmountPaise: openPromise?.amount_paise ?? null,
      allowedActions: allowed.actions,
      payToken: String(row.pay_token),
      needsReview,
      needsReviewReason: row.needs_review_reason ? String(row.needs_review_reason) : null,
    };
  });

  return {
    settings,
    totals: {
      outstandingPaise,
      overduePaise,
      recoveredPaise,
      promisedPaise,
      invoiceCount: items.length,
      needsReviewCount,
    },
    queue: sortByPriorityDesc(items),
  };
}

export async function getCaseData(id: string): Promise<CaseDetailData | null> {
  if (!UUID_REGEX.test(id)) {
    return null;
  }

  const pool = getPool();
  const settings = await fetchSettings();

  const invRes = await pool.query(
    `SELECT
       i.id,
       i.number,
       i.amount_paise,
       i.paid_paise,
       i.due_date::text AS due_date,
       i.status,
       i.pay_token,
       i.needs_review,
       i.needs_review_reason,
       c.id AS client_id,
       c.name AS client_name,
       c.phone AS client_phone,
       c.language AS client_language,
       c.past_invoices,
       c.past_late
     FROM invoices i
     JOIN clients c ON c.id = i.client_id
     WHERE i.id = $1`,
    [id]
  );

  if (invRes.rows.length === 0) {
    return null;
  }

  const row = invRes.rows[0];
  const [messagesRes, promisesRes, paymentsRes, eventsRes] = await Promise.all([
    pool.query(
      `SELECT id, direction, body, status, action, reason, needs_review, review_note, created_at
       FROM messages
       WHERE invoice_id = $1
       ORDER BY created_at ASC`,
      [id]
    ),
    pool.query(
      `SELECT id, promised_date::text AS promised_date, amount_paise, paid_before_paise, state, created_at
       FROM promises
       WHERE invoice_id = $1
       ORDER BY created_at DESC`,
      [id]
    ),
    pool.query(
      `SELECT id, amount_paise, idempotency_key, created_at
       FROM payments
       WHERE invoice_id = $1
       ORDER BY created_at DESC`,
      [id]
    ),
    pool.query(
      `SELECT id, type, actor, detail, created_at
       FROM events
       WHERE invoice_id = $1
       ORDER BY created_at DESC`,
      [id]
    ),
  ]);

  const messages = messagesRes.rows.map((m) => ({
    id: String(m.id),
    direction: String(m.direction) as MessageDirection,
    body: String(m.body),
    status: String(m.status) as MessageStatus,
    action: m.action ? (String(m.action) as AgentAction) : null,
    reason: m.reason ? String(m.reason) : null,
    needsReview: Boolean(m.needs_review),
    reviewNote: m.review_note ? String(m.review_note) : null,
    createdAt: toIso(m.created_at),
  }));

  const promises = promisesRes.rows.map((p) => ({
    id: String(p.id),
    promisedDate: String(p.promised_date),
    amountPaise: Number(p.amount_paise),
    paidBeforePaise: Number(p.paid_before_paise),
    state: String(p.state) as PromiseState,
    createdAt: toIso(p.created_at),
  }));

  const payments = paymentsRes.rows.map((p) => ({
    id: String(p.id),
    amountPaise: Number(p.amount_paise),
    idempotencyKey: String(p.idempotency_key),
    createdAt: toIso(p.created_at),
  }));

  const events = eventsRes.rows.map((e) => ({
    id: String(e.id),
    type: String(e.type),
    actor: String(e.actor) as EventActor,
    detail: (e.detail ?? {}) as Record<string, unknown>,
    createdAt: toIso(e.created_at),
  }));

  const status = String(row.status) as InvoiceStatus;
  const amountPaise = Number(row.amount_paise);
  const paidPaise = Number(row.paid_paise);
  const dueDate = String(row.due_date);
  const brokenPromises = promises.filter((p) => p.state === "BROKEN").length;
  const hasOpenPromise = promises.some((p) => p.state === "OPEN");
  const hasHardship = events.some(
    (e) => e.type === "HARDSHIP_REPORTED" || e.detail.intent === "HARDSHIP"
  );

  const riskBreakdown = computeRiskBreakdown(
    {
      dueDate,
      brokenPromises,
      pastInvoices: Number(row.past_invoices),
      pastLate: Number(row.past_late),
    },
    settings.sim_now
  );

  const effectiveRisk = status === "PAID" ? 0 : riskBreakdown.risk;
  const priority = status === "PAID" ? 0 : computePriority(amountPaise, paidPaise, effectiveRisk);

  const allowed = computeAllowedActions(
    {
      status,
      dueDate,
      brokenPromises,
      hasOpenPromise,
      hasHardship,
      messages: messages.map((m) => ({
        direction: m.direction,
        status: m.status,
        action: m.action,
        created_at: m.createdAt,
      })),
      sendFrom: settings.send_from,
      sendTo: settings.send_to,
    },
    settings.sim_now
  );

  return {
    settings,
    invoice: {
      id: String(row.id),
      number: String(row.number),
      amountPaise,
      paidPaise,
      outstandingPaise: Math.max(0, amountPaise - paidPaise),
      dueDate,
      status,
      risk: effectiveRisk,
      priority,
      payToken: String(row.pay_token),
      needsReview: Boolean(row.needs_review),
      needsReviewReason: row.needs_review_reason ? String(row.needs_review_reason) : null,
    },
    client: {
      id: String(row.client_id),
      name: String(row.client_name),
      phone: String(row.client_phone),
      language: String(row.client_language) as ClientLanguage,
      pastInvoices: Number(row.past_invoices),
      pastLate: Number(row.past_late),
    },
    riskBreakdown,
    allowed,
    brokenPromises,
    messages,
    promises,
    payments,
    events,
  };
}

export interface ApprovalDraftItem {
  messageId: string;
  invoiceId: string;
  invoiceNumber: string;
  clientName: string;
  language: ClientLanguage;
  invoiceStatus: InvoiceStatus;
  outstandingPaise: number;
  dueDate: string;
  body: string;
  action: AgentAction | null;
  reason: string | null;
  provider: string | null;
  fallbackReason: string | null;
  allowedActions: AgentAction[];
  contextSeen: Record<string, unknown> | null;
  createdAt: string;
}

export interface PaymentPageData {
  invoiceNumber: string;
  clientName: string;
  amountPaise: number;
  paidPaise: number;
  outstandingPaise: number;
  dueDate: string;
  status: InvoiceStatus;
  payToken: string;
  recentPayments: Array<{
    id: string;
    amountPaise: number;
    createdAt: string;
  }>;
}

export async function getPaymentPageData(token: string): Promise<PaymentPageData | null> {
  const cleaned = token.trim();
  if (!cleaned) return null;

  const pool = getPool();
  const invRes = await pool.query(
    `SELECT
       i.id,
       i.number,
       i.amount_paise,
       i.paid_paise,
       i.due_date::text AS due_date,
       i.status,
       i.pay_token,
       c.name AS client_name
     FROM invoices i
     JOIN clients c ON c.id = i.client_id
     WHERE i.pay_token = $1`,
    [cleaned]
  );

  if (invRes.rows.length === 0) return null;
  const row = invRes.rows[0];
  const invoiceId = String(row.id);

  const paymentsRes = await pool.query(
    `SELECT id, amount_paise, created_at
     FROM payments
     WHERE invoice_id = $1
     ORDER BY created_at DESC
     LIMIT 5`,
    [invoiceId]
  );

  const amountPaise = Number(row.amount_paise);
  const paidPaise = Number(row.paid_paise);

  return {
    invoiceNumber: String(row.number),
    clientName: String(row.client_name),
    amountPaise,
    paidPaise,
    outstandingPaise: Math.max(0, amountPaise - paidPaise),
    dueDate: String(row.due_date),
    status: String(row.status) as InvoiceStatus,
    payToken: String(row.pay_token),
    recentPayments: paymentsRes.rows.map((p) => ({
      id: String(p.id),
      amountPaise: Number(p.amount_paise),
      createdAt: toIso(p.created_at),
    })),
  };
}

export interface ApprovalsPageData {
  settings: SettingsRecord;
  drafts: ApprovalDraftItem[];
  llmCallsToday: number;
  dailyLimit: number;
}

export async function getApprovalsData(): Promise<ApprovalsPageData> {
  const pool = getPool();
  const settings = await fetchSettings();

  const [draftsRes, eventsRes, llmRes] = await Promise.all([
    pool.query(`
      SELECT
        m.id AS message_id,
        m.invoice_id,
        m.body,
        m.action,
        m.reason,
        m.created_at,
        i.number AS invoice_number,
        i.amount_paise,
        i.paid_paise,
        i.due_date::text AS due_date,
        i.status AS invoice_status,
        c.name AS client_name,
        c.language
      FROM messages m
      JOIN invoices i ON i.id = m.invoice_id
      JOIN clients c ON c.id = i.client_id
      WHERE m.status = 'DRAFT'
      ORDER BY i.priority DESC, m.created_at ASC
    `),
    pool.query(`
      SELECT detail, created_at
      FROM events
      WHERE type = 'AGENT_DRAFT_CREATED'
      ORDER BY created_at DESC
    `),
    pool.query(`
      SELECT COUNT(*)::int AS count
      FROM llm_calls
      WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date
    `),
  ]);

  const auditByMessageId = new Map<string, Record<string, unknown>>();
  for (const row of eventsRes.rows) {
    const detail = (row.detail ?? {}) as Record<string, unknown>;
    const msgId = detail.message_id ? String(detail.message_id) : null;
    if (msgId && !auditByMessageId.has(msgId)) {
      auditByMessageId.set(msgId, detail);
    }
  }

  const drafts: ApprovalDraftItem[] = draftsRes.rows.map((row) => {
    const messageId = String(row.message_id);
    const audit = auditByMessageId.get(messageId) ?? null;
    const allowedActions = Array.isArray(audit?.allowed_actions)
      ? (audit.allowed_actions as AgentAction[])
      : [];
    const contextSeen =
      audit?.context_seen && typeof audit.context_seen === "object"
        ? (audit.context_seen as Record<string, unknown>)
        : null;

    return {
      messageId,
      invoiceId: String(row.invoice_id),
      invoiceNumber: String(row.invoice_number),
      clientName: String(row.client_name),
      language: String(row.language) as ClientLanguage,
      invoiceStatus: String(row.invoice_status) as InvoiceStatus,
      outstandingPaise: Math.max(0, Number(row.amount_paise) - Number(row.paid_paise)),
      dueDate: String(row.due_date),
      body: String(row.body),
      action: row.action ? (String(row.action) as AgentAction) : null,
      reason: row.reason ? String(row.reason) : null,
      provider: audit?.provider ? String(audit.provider) : null,
      fallbackReason: audit?.fallback_reason ? String(audit.fallback_reason) : null,
      allowedActions,
      contextSeen,
      createdAt: toIso(row.created_at),
    };
  });

  const rawLimit = process.env.LLM_DAILY_CALL_LIMIT;
  const dailyLimit =
    rawLimit && Number.isFinite(Number(rawLimit)) ? Math.floor(Number(rawLimit)) : 50;

  return {
    settings,
    drafts,
    llmCallsToday: Number(llmRes.rows[0]?.count ?? 0),
    dailyLimit,
  };
}
