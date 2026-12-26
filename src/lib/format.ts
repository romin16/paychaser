export const APP_TIMEZONE = "Asia/Kolkata";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

const inrWholeFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export function formatPaise(paise: number): string {
  const rupees = paise / 100;
  return Number.isInteger(rupees)
    ? inrWholeFormatter.format(rupees)
    : inrFormatter.format(rupees);
}

/**
 * Formats an ISO timestamp strictly in Asia/Kolkata.
 * Always pass an explicit timestamp (e.g. settings.sim_now), never call Date.now().
 */
export function formatIstDateTime(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: APP_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

export function formatIstDate(dateOrIso: string): string {
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(dateOrIso)
    ? `${dateOrIso}T00:00:00+05:30`
    : dateOrIso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: APP_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(normalized));
}

export const LANGUAGE_LABELS = {
  en: "English",
  hi: "Hindi",
  mr: "Marathi",
  hinglish: "Hinglish",
} as const;

export const ACTION_LABELS: Record<string, string> = {
  WAIT: "Wait",
  REMIND_GENTLE: "Gentle reminder",
  REMIND_FIRM: "Firm reminder",
  OFFER_INSTALMENT: "Offer instalment",
  ESCALATE: "Escalate to owner",
};

export function formatActionLabel(action: string | null | undefined): string {
  if (!action) return "—";
  return ACTION_LABELS[action] ?? action;
}

export const INTENT_LABELS: Record<string, string> = {
  PROMISE: "Payment promise",
  CLAIMS_PAID: "Claims already paid",
  DISPUTE: "Dispute",
  HARDSHIP: "Hardship",
  OTHER: "Other / unclear",
};

export function formatIntentLabel(intent: string | null | undefined): string {
  if (!intent) return "—";
  return INTENT_LABELS[intent] ?? intent;
}

export const EVENT_TYPE_LABELS: Record<string, string> = {
  DEMO_SEEDED: "Demo data loaded",
  CSV_IMPORTED: "Imported from CSV",
  STATUS_CHANGED: "Case status changed",
  AGENT_DRAFT_CREATED: "Agent prepared a draft",
  AGENT_DECIDED_WAIT: "Agent decided to wait",
  DRAFT_APPROVED: "Draft approved and sent",
  DRAFT_EDITED_AND_APPROVED: "Draft edited, approved, and sent",
  DRAFT_REJECTED: "Draft rejected",
  ESCALATION_TASK_APPROVED: "Escalation approved (no message sent)",
  PROMISE_BROKEN: "Payment promise broken",
  PROMISE_KEPT: "Payment promise kept",
  PAYMENT_RECORDED: "Simulated payment recorded",
  REPLY_NEEDS_REVIEW: "Reply flagged for review",
  REPLY_CLAIMS_PAID: "Client claimed payment sent",
  HARDSHIP_REPORTED: "Client reported difficulty",
  REPLY_RECEIVED: "Client reply received",
  REVIEW_FLAG_CLEARED: "Review flag cleared by owner",
  CLOCK_ADVANCED: "Simulated clock advanced",
};

export function formatEventTypeLabel(type: string): string {
  return EVENT_TYPE_LABELS[type] ?? type;
}

export const STATUS_LABELS: Record<string, string> = {
  NEW: "New",
  CONTACTED: "Contacted",
  PROMISED: "Promised",
  BROKEN_PROMISE: "Broken promise",
  DISPUTED: "Disputed",
  ESCALATED: "Escalated",
  PAID: "Paid",
};

export function formatStatusLabel(status: string | null | undefined): string {
  if (!status) return "—";
  return STATUS_LABELS[status] ?? status;
}

export const ACTOR_LABELS: Record<string, string> = {
  AGENT: "Agent",
  OWNER: "Owner",
  CLIENT: "Client",
  SYSTEM: "System",
};

export function formatActorLabel(actor: string | null | undefined): string {
  if (!actor) return "—";
  return ACTOR_LABELS[actor] ?? actor;
}

export function buildPayLink(payToken: string, baseUrlOverride?: string): string {
  const rawBase =
    baseUrlOverride ??
    process.env.APP_BASE_URL?.trim() ??
    "http://localhost:3000";
  const base = rawBase.replace(/\/+$/, "");
  return `${base}/pay/${payToken}`;
}
