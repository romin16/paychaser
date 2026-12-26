import type { AgentAction } from "./llm-guardrails.ts";
import type { InvoiceStatus, MessageDirection, MessageStatus } from "./types.ts";

export const APP_TIMEZONE = "Asia/Kolkata";
const MS_PER_DAY = 86_400_000;
const MS_PER_HOUR = 3_600_000;

export interface RuleMessageInput {
  direction: MessageDirection;
  status: MessageStatus;
  created_at: string; // ISO-8601
  action?: AgentAction | null;
}

export interface RiskInput {
  dueDate: string; // YYYY-MM-DD in Asia/Kolkata
  brokenPromises: number;
  pastInvoices: number;
  pastLate: number;
}

export interface RiskBreakdown {
  daysOverdue: number;
  overduePoints: number;
  brokenPromisePoints: number;
  historyPoints: number;
  risk: number;
}

export interface AllowedActionsInput {
  status: InvoiceStatus;
  dueDate: string; // YYYY-MM-DD
  brokenPromises: number;
  hasOpenPromise: boolean;
  hasHardship: boolean;
  messages: RuleMessageInput[];
  sendFrom: string; // HH:MM or HH:MM:SS
  sendTo: string; // HH:MM or HH:MM:SS
}

export interface AllowedActionsResult {
  actions: AgentAction[];
  blockedReasons: string[];
  daysOverdue: number;
  unansweredReminders: number;
  sentWithin48h: boolean;
  withinSendWindow: boolean;
}

function toDate(simNow: Date | string): Date {
  return simNow instanceof Date ? simNow : new Date(simNow);
}

/**
 * Returns YYYY-MM-DD calendar date in Asia/Kolkata for an explicit timestamp.
 * Never reads the system clock.
 */
export function getIstDateString(simNow: Date | string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(toDate(simNow));
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${year}-${month}-${day}`;
}

/**
 * Returns minutes since 00:00 in Asia/Kolkata (0..1439) for an explicit timestamp.
 */
export function getIstTimeMinutes(simNow: Date | string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(toDate(simNow));
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

export function parseTimeToMinutes(timeStr: string): number {
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr.trim());
  if (!match) {
    throw new Error(`Invalid time string: ${timeStr}`);
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new Error(`Out-of-range time string: ${timeStr}`);
  }
  return hour * 60 + minute;
}

/**
 * Sending window is half-open: [sendFrom, sendTo) in Asia/Kolkata.
 * Default spec window: 09:00 to 19:00 IST.
 */
export function isWithinSendWindow(
  simNow: Date | string,
  sendFrom = "09:00:00",
  sendTo = "19:00:00"
): boolean {
  const current = getIstTimeMinutes(simNow);
  const start = parseTimeToMinutes(sendFrom);
  const end = parseTimeToMinutes(sendTo);
  return current >= start && current < end;
}

function dateStringToUtcMs(dateStr: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid date string (expected YYYY-MM-DD): ${dateStr}`);
  }
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/**
 * Calendar day difference: (simNow IST date) - dueDate.
 * Positive means overdue; 0 means due today; negative means not yet due.
 */
export function computeDaysOverdue(dueDate: string, simNow: Date | string): number {
  const todayIst = getIstDateString(simNow);
  return Math.round((dateStringToUtcMs(todayIst) - dateStringToUtcMs(dueDate)) / MS_PER_DAY);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Spec risk formula (0..100):
 *   min(40, max(0, days_overdue))
 * + min(30, 15 * broken_promises)
 * + (past_invoices === 0 ? 0 : 30 * (past_late / past_invoices))
 */
export function computeRiskBreakdown(
  input: RiskInput,
  simNow: Date | string
): RiskBreakdown {
  const daysOverdue = computeDaysOverdue(input.dueDate, simNow);
  const overduePoints = Math.min(40, Math.max(0, daysOverdue));
  const brokenPromisePoints = Math.min(30, 15 * Math.max(0, input.brokenPromises));
  const historyPoints =
    input.pastInvoices > 0
      ? round2(30 * Math.min(1, Math.max(0, input.pastLate) / input.pastInvoices))
      : 0;
  const risk = round2(Math.min(100, overduePoints + brokenPromisePoints + historyPoints));

  return {
    daysOverdue,
    overduePoints,
    brokenPromisePoints,
    historyPoints,
    risk,
  };
}

/**
 * Spec priority formula:
 *   outstanding_paise * (1 + risk / 100)
 */
export function computePriority(
  amountPaise: number,
  paidPaise: number,
  risk: number
): number {
  const outstanding = Math.max(0, amountPaise - paidPaise);
  return Math.round(outstanding * (1 + risk / 100));
}

/**
 * Counts OUTBOUND SENT reminders strictly after the latest INBOUND RECEIVED reply.
 * If no client reply has been received yet, counts all OUTBOUND SENT reminders.
 */
export function countUnansweredReminders(messages: RuleMessageInput[]): number {
  let latestInboundMs = -Infinity;
  for (const msg of messages) {
    if (msg.direction === "INBOUND" && msg.status === "RECEIVED") {
      const ms = new Date(msg.created_at).getTime();
      if (ms > latestInboundMs) latestInboundMs = ms;
    }
  }
  let count = 0;
  for (const msg of messages) {
    if (msg.direction === "OUTBOUND" && msg.status === "SENT" && msg.action !== "ESCALATE") {
      const ms = new Date(msg.created_at).getTime();
      if (ms > latestInboundMs) count += 1;
    }
  }
  return count;
}

/**
 * True if an OUTBOUND SENT message occurred strictly less than 48 hours before simNow.
 */
export function hasRecentReminderWithin48h(
  messages: RuleMessageInput[],
  simNow: Date | string
): boolean {
  const nowMs = toDate(simNow).getTime();
  for (const msg of messages) {
    if (msg.direction === "OUTBOUND" && msg.status === "SENT" && msg.action !== "ESCALATE") {
      const sentMs = new Date(msg.created_at).getTime();
      const diffMs = nowMs - sentMs;
      if (diffMs >= 0 && diffMs < 48 * MS_PER_HOUR) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Computes the deterministic list of allowed actions for the agent.
 * Resolves spec DISPUTED vs ESCALATE rule:
 * - On DISPUTED cases, reminders (REMIND_GENTLE, REMIND_FIRM, OFFER_INSTALMENT) are blocked,
 *   while WAIT and ESCALATE remain allowed for owner-approved escalation.
 */
export function computeAllowedActions(
  input: AllowedActionsInput,
  simNow: Date | string
): AllowedActionsResult {
  const daysOverdue = computeDaysOverdue(input.dueDate, simNow);
  const unansweredReminders = countUnansweredReminders(input.messages);
  const sentWithin48h = hasRecentReminderWithin48h(input.messages, simNow);
  const withinSendWindow = isWithinSendWindow(simNow, input.sendFrom, input.sendTo);

  const actions: AgentAction[] = ["WAIT"];
  const blockedReasons: string[] = [];

  if (input.status === "PAID") {
    blockedReasons.push("Invoice is already Paid.");
    return { actions, blockedReasons, daysOverdue, unansweredReminders, sentWithin48h, withinSendWindow };
  }

  let remindersBlocked = false;
  if (input.status === "DISPUTED") {
    remindersBlocked = true;
    blockedReasons.push("Case is Disputed — no reminders allowed.");
  }
  if (input.status === "ESCALATED") {
    remindersBlocked = true;
    blockedReasons.push("Case is Escalated — no reminders allowed.");
  }
  if (daysOverdue <= 0) {
    remindersBlocked = true;
    blockedReasons.push("Invoice is not yet overdue.");
  }
  if (input.hasOpenPromise) {
    remindersBlocked = true;
    blockedReasons.push("An open payment promise is active.");
  }
  if (sentWithin48h) {
    remindersBlocked = true;
    blockedReasons.push("Last reminder was sent less than 48 hours ago.");
  }
  if (unansweredReminders >= 4) {
    remindersBlocked = true;
    blockedReasons.push("4 unanswered reminders already sent — no more reminders.");
  }
  if (!withinSendWindow) {
    remindersBlocked = true;
    blockedReasons.push(`Outside sending window (${input.sendFrom.slice(0, 5)}–${input.sendTo.slice(0, 5)} IST).`);
  }

  if (!remindersBlocked) {
    if (daysOverdue > 0 && input.brokenPromises === 0) {
      actions.push("REMIND_GENTLE");
    }
    if (daysOverdue > 7 || input.brokenPromises >= 1) {
      actions.push("REMIND_FIRM");
    }
    if (input.hasHardship || input.brokenPromises >= 1) {
      actions.push("OFFER_INSTALMENT");
    }
  }

  const canEscalate =
    input.status !== "ESCALATED" &&
    (unansweredReminders >= 4 || input.brokenPromises >= 2 || input.status === "DISPUTED");
  if (canEscalate) {
    actions.push("ESCALATE");
  }

  return {
    actions,
    blockedReasons,
    daysOverdue,
    unansweredReminders,
    sentWithin48h,
    withinSendWindow,
  };
}

export function sortByPriorityDesc<
  T extends { priority: number; risk: number; due_date: string }
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (b.risk !== a.risk) return b.risk - a.risk;
    return a.due_date.localeCompare(b.due_date);
  });
}
