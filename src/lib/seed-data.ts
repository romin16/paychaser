import type {
  ClientRecord,
  EventRecord,
  InvoiceRecord,
  MessageRecord,
  PaymentRecord,
  PromiseRecord,
  SettingsRecord,
} from "./types";

/**
 * Fictional demo dataset (clearly labelled as fictional in the app UI).
 * Covers all 7 case states and all 4 languages (en, hi, mr, hinglish).
 * Money is integer paise; simulated clock is 2026-12-26 10:30 IST.
 */
export const SEED_SETTINGS: SettingsRecord = {
  sim_now: "2026-12-26T10:30:00+05:30",
  send_from: "09:00:00",
  send_to: "19:00:00",
};

export const SEED_CLIENTS: ClientRecord[] = [
  { id: "10000000-0000-4000-8000-000000000001", name: "Aarav Design Studio", phone: "+91 90000 00001", language: "en", past_invoices: 6, past_late: 1 },
  { id: "10000000-0000-4000-8000-000000000002", name: "Meera Digital Media", phone: "+91 90000 00002", language: "hinglish", past_invoices: 8, past_late: 3 },
  { id: "10000000-0000-4000-8000-000000000003", name: "Kulkarni Agro Supplies", phone: "+91 90000 00003", language: "mr", past_invoices: 5, past_late: 1 },
  { id: "10000000-0000-4000-8000-000000000004", name: "Rohan Tech Labs", phone: "+91 90000 00004", language: "hinglish", past_invoices: 10, past_late: 4 },
  { id: "10000000-0000-4000-8000-000000000005", name: "Sharma Print Works", phone: "+91 90000 00005", language: "hi", past_invoices: 4, past_late: 2 },
  { id: "10000000-0000-4000-8000-000000000006", name: "Deccan Craft Exports", phone: "+91 90000 00006", language: "en", past_invoices: 0, past_late: 0 },
  { id: "10000000-0000-4000-8000-000000000007", name: "Patil Logistics Co", phone: "+91 90000 00007", language: "mr", past_invoices: 6, past_late: 4 },
  { id: "10000000-0000-4000-8000-000000000008", name: "Verma Hardware Mart", phone: "+91 90000 00008", language: "hi", past_invoices: 10, past_late: 7 },
  { id: "10000000-0000-4000-8000-000000000009", name: "Nair Interiors", phone: "+91 90000 00009", language: "en", past_invoices: 5, past_late: 2 },
  { id: "10000000-0000-4000-8000-000000000010", name: "Joshi Trading House", phone: "+91 90000 00010", language: "hi", past_invoices: 8, past_late: 6 },
  { id: "10000000-0000-4000-8000-000000000011", name: "Sawant Creative Studio", phone: "+91 90000 00011", language: "mr", past_invoices: 7, past_late: 0 },
  { id: "10000000-0000-4000-8000-000000000012", name: "Kapoor Event Planners", phone: "+91 90000 00012", language: "hinglish", past_invoices: 9, past_late: 2 },
];

export const SEED_INVOICES: InvoiceRecord[] = [
  { id: "20000000-0000-4000-8000-000000000101", client_id: "10000000-0000-4000-8000-000000000001", number: "INV-2026-101", amount_paise: 4500000, paid_paise: 0, due_date: "2026-12-29", status: "NEW", risk: 5, priority: 4725000, pay_token: "pc_demo_tok_a1b2c3d4e5f6g7h8", needs_review: false, needs_review_reason: null },
  { id: "20000000-0000-4000-8000-000000000102", client_id: "10000000-0000-4000-8000-000000000002", number: "INV-2026-102", amount_paise: 6200000, paid_paise: 0, due_date: "2026-12-16", status: "NEW", risk: 21.25, priority: 7517500, pay_token: "pc_demo_tok_b2c3d4e5f6g7h8i9", needs_review: false, needs_review_reason: null },
  { id: "20000000-0000-4000-8000-000000000103", client_id: "10000000-0000-4000-8000-000000000003", number: "INV-2026-103", amount_paise: 2850000, paid_paise: 0, due_date: "2026-12-20", status: "CONTACTED", risk: 12, priority: 3192000, pay_token: "pc_demo_tok_c3d4e5f6g7h8i9j0", needs_review: false, needs_review_reason: null },
  { id: "20000000-0000-4000-8000-000000000104", client_id: "10000000-0000-4000-8000-000000000004", number: "INV-2026-104", amount_paise: 8400000, paid_paise: 0, due_date: "2026-12-14", status: "CONTACTED", risk: 24, priority: 10416000, pay_token: "pc_demo_tok_d4e5f6g7h8i9j0k1", needs_review: false, needs_review_reason: null },
  { id: "20000000-0000-4000-8000-000000000105", client_id: "10000000-0000-4000-8000-000000000005", number: "INV-2026-105", amount_paise: 3600000, paid_paise: 0, due_date: "2026-12-12", status: "PROMISED", risk: 29, priority: 4644000, pay_token: "pc_demo_tok_e5f6g7h8i9j0k1l2", needs_review: false, needs_review_reason: null },
  { id: "20000000-0000-4000-8000-000000000106", client_id: "10000000-0000-4000-8000-000000000006", number: "INV-2026-106", amount_paise: 5200000, paid_paise: 1200000, due_date: "2026-12-18", status: "PROMISED", risk: 8, priority: 4320000, pay_token: "pc_demo_tok_f6g7h8i9j0k1l2m3", needs_review: false, needs_review_reason: null },
  { id: "20000000-0000-4000-8000-000000000107", client_id: "10000000-0000-4000-8000-000000000007", number: "INV-2026-107", amount_paise: 7500000, paid_paise: 0, due_date: "2026-12-06", status: "BROKEN_PROMISE", risk: 55, priority: 11625000, pay_token: "pc_demo_tok_g7h8i9j0k1l2m3n4", needs_review: false, needs_review_reason: null },
  { id: "20000000-0000-4000-8000-000000000108", client_id: "10000000-0000-4000-8000-000000000008", number: "INV-2026-108", amount_paise: 9500000, paid_paise: 0, due_date: "2026-11-16", status: "BROKEN_PROMISE", risk: 91, priority: 18145000, pay_token: "pc_demo_tok_h8i9j0k1l2m3n4o5", needs_review: false, needs_review_reason: null },
  { id: "20000000-0000-4000-8000-000000000109", client_id: "10000000-0000-4000-8000-000000000009", number: "INV-2026-109", amount_paise: 6800000, paid_paise: 0, due_date: "2026-12-08", status: "DISPUTED", risk: 30, priority: 8840000, pay_token: "pc_demo_tok_i9j0k1l2m3n4o5p6", needs_review: true, needs_review_reason: "Client disputed billed scope." },
  { id: "20000000-0000-4000-8000-000000000110", client_id: "10000000-0000-4000-8000-000000000010", number: "INV-2026-110", amount_paise: 11000000, paid_paise: 0, due_date: "2026-11-01", status: "ESCALATED", risk: 92.5, priority: 21175000, pay_token: "pc_demo_tok_j0k1l2m3n4o5p6q7", needs_review: false, needs_review_reason: null },
  { id: "20000000-0000-4000-8000-000000000111", client_id: "10000000-0000-4000-8000-000000000011", number: "INV-2026-111", amount_paise: 3200000, paid_paise: 3200000, due_date: "2026-12-10", status: "PAID", risk: 0, priority: 0, pay_token: "pc_demo_tok_k1l2m3n4o5p6q7r8", needs_review: false, needs_review_reason: null },
  { id: "20000000-0000-4000-8000-000000000112", client_id: "10000000-0000-4000-8000-000000000012", number: "INV-2026-112", amount_paise: 5400000, paid_paise: 5400000, due_date: "2026-12-05", status: "PAID", risk: 0, priority: 0, pay_token: "pc_demo_tok_l2m3n4o5p6q7r8s9", needs_review: false, needs_review_reason: null },
];

export const SEED_MESSAGES: MessageRecord[] = [
  { id: "30000000-0000-4000-8000-000000000001", invoice_id: "20000000-0000-4000-8000-000000000103", direction: "OUTBOUND", body: "नमस्कार Kulkarni, ₹28,500 चे बिल 20 Dec 2026 पासून थकीत आहे. कृपया येथे भरा: /pay/pc_demo_tok_c3d4e5f6g7h8i9j0", status: "SENT", action: "REMIND_GENTLE", reason: "Overdue 5 days with no broken promises.", needs_review: false, review_note: null, created_at: "2026-12-25T10:30:00+05:30" },
  { id: "30000000-0000-4000-8000-000000000002", invoice_id: "20000000-0000-4000-8000-000000000104", direction: "OUTBOUND", body: "Hi Rohan, aapka ₹84,000 ka payment 14 Dec 2026 se pending hai. Please pay here: /pay/pc_demo_tok_d4e5f6g7h8i9j0k1", status: "SENT", action: "REMIND_FIRM", reason: "Overdue more than 7 days.", needs_review: false, review_note: null, created_at: "2026-12-23T10:15:00+05:30" },
  { id: "30000000-0000-4000-8000-000000000003", invoice_id: "20000000-0000-4000-8000-000000000105", direction: "INBOUND", body: "हम कल शाम तक पूरा ₹36,000 भेज देंगे।", status: "RECEIVED", action: null, reason: null, needs_review: false, review_note: null, created_at: "2026-12-25T15:00:00+05:30" },
  { id: "30000000-0000-4000-8000-000000000004", invoice_id: "20000000-0000-4000-8000-000000000106", direction: "INBOUND", body: "Paid ₹12,000 today. Will clear remaining ₹40,000 by 28 Dec.", status: "RECEIVED", action: null, reason: null, needs_review: false, review_note: null, created_at: "2026-12-24T16:20:00+05:30" },
  { id: "30000000-0000-4000-8000-000000000005", invoice_id: "20000000-0000-4000-8000-000000000109", direction: "INBOUND", body: "There is a billing discrepancy on item #3 — please hold reminders until we review the final quote.", status: "RECEIVED", action: null, reason: null, needs_review: true, review_note: "Client raised a dispute.", created_at: "2026-12-22T12:10:00+05:30" },
  { id: "30000000-0000-4000-8000-000000000006", invoice_id: "20000000-0000-4000-8000-000000000110", direction: "OUTBOUND", body: "Final reminder for ₹1,10,000 overdue since 01 Nov 2026. This case has been escalated for owner review.", status: "SENT", action: "ESCALATE", reason: "Two broken promises recorded.", needs_review: false, review_note: null, created_at: "2026-12-20T11:00:00+05:30" },
];

export const SEED_PROMISES: PromiseRecord[] = [
  { id: "40000000-0000-4000-8000-000000000001", invoice_id: "20000000-0000-4000-8000-000000000105", promised_date: "2026-12-27", amount_paise: 3600000, paid_before_paise: 0, state: "OPEN", created_at: "2026-12-25T15:00:00+05:30" },
  { id: "40000000-0000-4000-8000-000000000002", invoice_id: "20000000-0000-4000-8000-000000000106", promised_date: "2026-12-28", amount_paise: 4000000, paid_before_paise: 1200000, state: "OPEN", created_at: "2026-12-24T16:20:00+05:30" },
  { id: "40000000-0000-4000-8000-000000000003", invoice_id: "20000000-0000-4000-8000-000000000107", promised_date: "2026-12-19", amount_paise: 7500000, paid_before_paise: 0, state: "BROKEN", created_at: "2026-12-14T11:00:00+05:30" },
  { id: "40000000-0000-4000-8000-000000000004", invoice_id: "20000000-0000-4000-8000-000000000108", promised_date: "2026-12-05", amount_paise: 9500000, paid_before_paise: 0, state: "BROKEN", created_at: "2026-11-28T11:00:00+05:30" },
  { id: "40000000-0000-4000-8000-000000000005", invoice_id: "20000000-0000-4000-8000-000000000108", promised_date: "2026-12-18", amount_paise: 9500000, paid_before_paise: 0, state: "BROKEN", created_at: "2026-12-11T10:30:00+05:30" },
  { id: "40000000-0000-4000-8000-000000000006", invoice_id: "20000000-0000-4000-8000-000000000110", promised_date: "2026-11-22", amount_paise: 11000000, paid_before_paise: 0, state: "BROKEN", created_at: "2026-11-15T10:00:00+05:30" },
  { id: "40000000-0000-4000-8000-000000000007", invoice_id: "20000000-0000-4000-8000-000000000110", promised_date: "2026-12-12", amount_paise: 11000000, paid_before_paise: 0, state: "BROKEN", created_at: "2026-12-03T10:00:00+05:30" },
];

export const SEED_PAYMENTS: PaymentRecord[] = [
  { id: "50000000-0000-4000-8000-000000000001", invoice_id: "20000000-0000-4000-8000-000000000106", amount_paise: 1200000, idempotency_key: "seed_pay_inv106_part1", created_at: "2026-12-24T15:50:00+05:30" },
  { id: "50000000-0000-4000-8000-000000000002", invoice_id: "20000000-0000-4000-8000-000000000111", amount_paise: 3200000, idempotency_key: "seed_pay_inv111_full", created_at: "2026-12-11T14:20:00+05:30" },
  { id: "50000000-0000-4000-8000-000000000003", invoice_id: "20000000-0000-4000-8000-000000000112", amount_paise: 2400000, idempotency_key: "seed_pay_inv112_part1", created_at: "2026-12-06T12:00:00+05:30" },
  { id: "50000000-0000-4000-8000-000000000004", invoice_id: "20000000-0000-4000-8000-000000000112", amount_paise: 3000000, idempotency_key: "seed_pay_inv112_part2", created_at: "2026-12-12T17:15:00+05:30" },
];

export const SEED_EVENTS: EventRecord[] = [
  { id: "60000000-0000-4000-8000-000000000001", invoice_id: null, type: "DEMO_SEEDED", actor: "SYSTEM", detail: { invoices: 12, fictional: true }, created_at: "2026-12-26T10:30:00+05:30" },
  { id: "60000000-0000-4000-8000-000000000002", invoice_id: "20000000-0000-4000-8000-000000000103", type: "STATUS_CHANGED", actor: "OWNER", detail: { from: "NEW", to: "CONTACTED", action: "REMIND_GENTLE" }, created_at: "2026-12-25T10:30:00+05:30" },
  { id: "60000000-0000-4000-8000-000000000003", invoice_id: "20000000-0000-4000-8000-000000000104", type: "STATUS_CHANGED", actor: "OWNER", detail: { from: "NEW", to: "CONTACTED", action: "REMIND_FIRM" }, created_at: "2026-12-23T10:15:00+05:30" },
  { id: "60000000-0000-4000-8000-000000000004", invoice_id: "20000000-0000-4000-8000-000000000105", type: "STATUS_CHANGED", actor: "CLIENT", detail: { from: "CONTACTED", to: "PROMISED", promised_date: "2026-12-27" }, created_at: "2026-12-25T15:00:00+05:30" },
  { id: "60000000-0000-4000-8000-000000000005", invoice_id: "20000000-0000-4000-8000-000000000106", type: "PAYMENT_RECORDED", actor: "SYSTEM", detail: { amount_paise: 1200000 }, created_at: "2026-12-24T15:50:00+05:30" },
  { id: "60000000-0000-4000-8000-000000000006", invoice_id: "20000000-0000-4000-8000-000000000106", type: "STATUS_CHANGED", actor: "CLIENT", detail: { from: "CONTACTED", to: "PROMISED", promised_date: "2026-12-28" }, created_at: "2026-12-24T16:20:00+05:30" },
  { id: "60000000-0000-4000-8000-000000000007", invoice_id: "20000000-0000-4000-8000-000000000107", type: "STATUS_CHANGED", actor: "SYSTEM", detail: { from: "PROMISED", to: "BROKEN_PROMISE", promised_date: "2026-12-19" }, created_at: "2026-12-20T00:00:00+05:30" },
  { id: "60000000-0000-4000-8000-000000000008", invoice_id: "20000000-0000-4000-8000-000000000108", type: "STATUS_CHANGED", actor: "SYSTEM", detail: { from: "PROMISED", to: "BROKEN_PROMISE", promised_date: "2026-12-18", broken_count: 2 }, created_at: "2026-12-19T00:00:00+05:30" },
  { id: "60000000-0000-4000-8000-000000000009", invoice_id: "20000000-0000-4000-8000-000000000109", type: "STATUS_CHANGED", actor: "CLIENT", detail: { from: "CONTACTED", to: "DISPUTED", summary: "Client disputed billed scope." }, created_at: "2026-12-22T12:10:00+05:30" },
  { id: "60000000-0000-4000-8000-000000000010", invoice_id: "20000000-0000-4000-8000-000000000110", type: "STATUS_CHANGED", actor: "OWNER", detail: { from: "BROKEN_PROMISE", to: "ESCALATED" }, created_at: "2026-12-20T11:00:00+05:30" },
  { id: "60000000-0000-4000-8000-000000000011", invoice_id: "20000000-0000-4000-8000-000000000111", type: "STATUS_CHANGED", actor: "SYSTEM", detail: { from: "CONTACTED", to: "PAID", amount_paise: 3200000 }, created_at: "2026-12-11T14:20:00+05:30" },
  { id: "60000000-0000-4000-8000-000000000012", invoice_id: "20000000-0000-4000-8000-000000000112", type: "STATUS_CHANGED", actor: "SYSTEM", detail: { from: "PROMISED", to: "PAID", amount_paise: 5400000 }, created_at: "2026-12-12T17:15:00+05:30" },
];
