import { z } from "zod";

export const CLIENT_LANGUAGES = ["en", "hi", "mr", "hinglish"] as const;
export const clientLanguageSchema = z.enum(CLIENT_LANGUAGES);
export type ClientLanguage = z.infer<typeof clientLanguageSchema>;

export const INVOICE_STATUSES = [
  "NEW",
  "CONTACTED",
  "PROMISED",
  "BROKEN_PROMISE",
  "DISPUTED",
  "ESCALATED",
  "PAID",
] as const;
export const invoiceStatusSchema = z.enum(INVOICE_STATUSES);
export type InvoiceStatus = z.infer<typeof invoiceStatusSchema>;

export const MESSAGE_DIRECTIONS = ["OUTBOUND", "INBOUND"] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];

export const MESSAGE_STATUSES = ["DRAFT", "SENT", "REJECTED", "RECEIVED"] as const;
export const messageStatusSchema = z.enum(MESSAGE_STATUSES);
export type MessageStatus = z.infer<typeof messageStatusSchema>;

export const PROMISE_STATES = ["OPEN", "KEPT", "BROKEN", "SUPERSEDED"] as const;
export const promiseStateSchema = z.enum(PROMISE_STATES);
export type PromiseState = z.infer<typeof promiseStateSchema>;

export const EVENT_ACTORS = ["AGENT", "OWNER", "CLIENT", "SYSTEM"] as const;
export type EventActor = (typeof EVENT_ACTORS)[number];

export const AGENT_ACTIONS = [
  "WAIT",
  "REMIND_GENTLE",
  "REMIND_FIRM",
  "OFFER_INSTALMENT",
  "ESCALATE",
] as const;
export const agentActionSchema = z.enum(AGENT_ACTIONS);
export type AgentAction = z.infer<typeof agentActionSchema>;

export const REPLY_INTENTS = [
  "PROMISE",
  "CLAIMS_PAID",
  "DISPUTE",
  "HARDSHIP",
  "OTHER",
] as const;
export const replyIntentSchema = z.enum(REPLY_INTENTS);
export type ReplyIntent = z.infer<typeof replyIntentSchema>;

export const agentDecisionOutputSchema = z.object({
  action: agentActionSchema,
  reason: z.string().min(1).max(400),
  message_template: z.string().max(1200),
});
export type AgentDecisionOutput = z.infer<typeof agentDecisionOutputSchema>;

export const replyParseOutputSchema = z.object({
  intent: replyIntentSchema,
  promised_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  promised_amount: z.number().int().positive().nullable(),
  confidence: z.number().min(0).max(1),
  summary: z.string().min(1).max(400),
});
export type ReplyParseOutput = z.infer<typeof replyParseOutputSchema>;

export interface ClientRecord {
  id: string;
  name: string;
  phone: string;
  language: ClientLanguage;
  past_invoices: number;
  past_late: number;
}

export interface InvoiceRecord {
  id: string;
  client_id: string;
  number: string;
  amount_paise: number;
  paid_paise: number;
  due_date: string; // YYYY-MM-DD in Asia/Kolkata
  status: InvoiceStatus;
  risk: number;
  priority: number;
  pay_token: string;
  needs_review: boolean;
  needs_review_reason: string | null;
}

export interface MessageRecord {
  id: string;
  invoice_id: string;
  direction: MessageDirection;
  body: string;
  status: MessageStatus;
  action: AgentAction | null;
  reason: string | null;
  needs_review: boolean;
  review_note: string | null;
  created_at: string; // ISO-8601
}

export interface PromiseRecord {
  id: string;
  invoice_id: string;
  promised_date: string; // YYYY-MM-DD
  amount_paise: number;
  paid_before_paise: number;
  state: PromiseState;
  created_at: string; // ISO-8601
}

export interface PaymentRecord {
  id: string;
  invoice_id: string;
  amount_paise: number;
  idempotency_key: string;
  created_at: string; // ISO-8601
}

export interface EventRecord {
  id: string;
  invoice_id: string | null;
  type: string;
  actor: EventActor;
  detail: Record<string, unknown>;
  created_at: string; // ISO-8601
}

export interface SettingsRecord {
  sim_now: string; // ISO-8601 with +05:30 offset
  send_from: string; // HH:MM:SS
  send_to: string; // HH:MM:SS
}

export interface LlmCallRecord {
  id: string;
  purpose: string;
  provider: string;
  input_tokens: number;
  output_tokens: number;
  ok: boolean;
  created_at: string;
}
