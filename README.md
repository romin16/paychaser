# PayChaser

PayChaser is a human-approved overdue invoice collection agent for Indian freelancers and small businesses. It prioritizes overdue invoices, drafts multilingual follow-ups in English, Hindi, Marathi, or Hinglish, reads client replies, tracks payment promises, and changes strategy when a promise breaks — while keeping the business owner in control of every message.

> **Demo notice:** All seed data is fictional. Messages, inbox replies, and payments are simulated — no real SMS, WhatsApp, email, or money movement occurs.

## Problem

Freelancers and small businesses lose cash flow and hours chasing overdue invoices manually across English and regional languages. Sending the wrong tone, forgetting past promises, harassing a client who raised a billing dispute, or risking an LLM hallucinating an amount or payment link damages client relationships.

PayChaser splits responsibility cleanly: **code owns money, dates, risk, state transitions, and safety gates**, while the **LLM only picks from allowed actions, drafts message wording with placeholders, and parses replies**.

## Live Demo

- **Live URL:** https://paychaser-caiq732xd-romin3.vercel.app

## Screenshots

<!-- Add final screenshots from your deployed URL before submitting -->

| Screen | Preview |
| --- | --- |
| Dashboard (`/`) | `docs/screenshots/dashboard.png` *(to be added)* |
| Approvals (`/approvals`) | `docs/screenshots/approvals.png` *(to be added)* |
| Case inbox & timeline (`/cases/[id]`) | `docs/screenshots/case.png` *(to be added)* |
| Simulated payment page (`/pay/[token]`) | `docs/screenshots/pay.png` *(to be added)* |

## Features

- **Priority queue (`/`)**: Displays Outstanding, Overdue, Recovered, and Promised totals, a concise "How it works" summary, simulated IST clock, status badges pairing color with text labels, `Needs review` flags, and invoices sorted by weighted priority. Works on desktop (table) and phone (stacked cards).
- **CSV upload (`/upload`)**: Parses RFC-4180 CSV files (`client_name`, `phone`, `language`, `invoice_number`, `amount_rupees`, `due_date`, `past_invoices`, `past_late`), converts rupees to integer paise without floating-point drift, validates every row with Zod, rejects invalid or duplicate rows with exact reasons, and includes a downloadable sample file (`/sample-invoices.csv`).
- **Agent loop (`Run agent`)**: Recomputes risk and priority from the simulated clock, skips paid invoices / existing drafts / `WAIT`-only cases, runs at most 3 LLM calls in parallel, renders `{amount}`, `{due_date}`, and full `{pay_link}` URLs, prepends the invoice number, and saves one pending draft per invoice.
- **Human approvals (`/approvals`)**: Shows each draft's plain-language action label and "Why" reason, editable message body, Approve / Reject / Approve all, and a collapsed **Technical details** section containing provider source, fallback errors (if any), allowed actions, and the exact sanitized context sent to the agent (phone number excluded). Handles `Escalate to owner` as an **internal owner task** with no client message.
- **Simulated inbox & reply reading (`/cases/[id]`)**: Displays conversation history, live risk breakdown, decision trail, promises and payments, event timeline, a prominent copyable **Simulated payment link** card, a **Clear review flag** action, and a simulated client reply box supporting English, Hindi, Marathi, and Hinglish.
- **Simulated payment page (`/pay/[token]`)**: Clearly labelled demo payment page using random URL-safe tokens with partial or full payments, overpayment protection, automatic promise fulfillment, and idempotent replay (`Replay same submit` button).
- **Simulated clock (`Skip 3 days`) & Demo reset (`Reset demo`)**: Advances `sim_now` by 72 hours, breaks overdue unfulfilled promises, transitions `PROMISED → BROKEN_PROMISE`, re-runs the agent loop, and summarizes broken promises, priority shifts, and new drafts. `Reset demo` restores the exact 12 seed invoices and starting date while preserving `llm_calls`.

## Architecture

```mermaid
flowchart LR
  UI["Next.js App Router Screens (/, /approvals, /cases/[id], /upload, /pay/[token])"]
  API["Route Handlers (/api/agent/run, /api/approvals/*, /api/cases/*, /api/clock/skip, /api/demo/reset, /api/pay/[token], /api/upload)"]
  RULES["Deterministic Rules & State Machine (rules.ts, state-machine.ts, payments.ts, csv.ts)"]
  LLM["Single LLM Adapter (Cache -> Daily Cap -> Sarvam -> OpenAI -> Templates)"]
  DB[("Supabase Postgres (8 tables, server-only pg Pool)")]

  UI --> API
  API --> RULES
  API --> LLM
  RULES --> DB
  LLM --> DB
```

**Stack:** Next.js 15 (App Router, TypeScript), Tailwind CSS v4, minimal shadcn/ui-style components, Zod, Supabase Postgres (server-only `pg` Pool), Sarvam (`sarvam-105b`), OpenAI fallback (`gpt-4o-mini`), deployed on Vercel.

**Database tables (`sql/001_schema.sql`):** `clients`, `invoices`, `messages`, `promises`, `payments`, `events`, `settings`, `llm_calls`.

## How the Agent Decides (Code vs LLM)

| Concern | Owned by Code | Owned by LLM |
| --- | --- | --- |
| Current time & business dates | `settings.sim_now` in `Asia/Kolkata` (real clock only for daily LLM cap) | Never reads system clock |
| Money math & links | Integer paise, INR formatting, `APP_BASE_URL/pay/[token]`, invoice number prefix | Never writes digits, rupee figures, or URLs; uses `{amount}`, `{due_date}`, `{pay_link}` only |
| Risk & priority | `min(40, days_overdue) + min(30, 15 * broken_promises) + 30 * (past_late / past_invoices)` and `outstanding_paise * (1 + risk / 100)` | Never computes scores |
| Allowed actions | Computes allowed list enforcing send window (`09:00–19:00 IST`), `48h` cooldown, `4` unanswered cap, open promise, and `PAID`/`DISPUTED`/`ESCALATED` blocks | Picks one action from `allowed_actions` only |
| Message & explanation | Validates JSON via Zod, checks placeholder allowlist, retries once with error feedback, falls back to OpenAI or multilingual templates | Drafts message wording in client language and plain-language owner reason |
| Reply interpretation | Wraps reply as untrusted data, rejects confidence `< 0.6` or missing/past promise dates, blocks `PAID` transitions | Classifies `{ intent, promised_date, promised_amount, confidence, summary }` |
| State transitions & payments | Single transactional state machine (`FOR UPDATE`, writes `events` in same tx); only payment handler sets `PAID`; unique `idempotency_key` | Never mutates database state directly |

## Safety Rules

- **No secrets or PII in LLM prompts**: `phone` and `pay_token` are stripped before calling any LLM; only full `client_name`, language, amounts, dates, history counts, and the last 6 messages are sent.
- **Placeholder allowlist & no hallucinated figures**: Templates may contain only `{amount}`, `{due_date}`, and `{pay_link}` — `{first_name}`, `{name}`, unknown placeholders, stray braces, literal digits, and literal URLs are rejected.
- **Prompt-injection boundary**: Client replies are delimited as untrusted data (`<client_reply>`). A reply claiming "I already paid" only sets `Needs review` for manual owner verification; only the payment handler can mark an invoice `PAID`.
- **No reminders on blocked cases**: `PAID`, `DISPUTED`, `ESCALATED`, not-yet-overdue invoices, and invoices with an open promise receive no reminders. `DISPUTED` allows only `Wait` or internal `Escalate to owner`.
- **Human-in-the-loop approvals**: Every client message and escalation task requires explicit owner approval. `Escalate to owner` is an internal task and sends no message to the client.
- **Database invariants**: Partial unique indexes enforce at most one pending `DRAFT` per invoice and at most one `OPEN` promise per invoice; unique constraints enforce `invoices.number`, `invoices.pay_token`, and `payments.idempotency_key`.
- **Cost & key-free resilience**: Identical requests hit a bounded in-memory cache (`200` entries); durable daily limits are enforced against `llm_calls` (real clock, `Asia/Kolkata`); `Reset demo` preserves `llm_calls`. With LLM keys removed or the limit hit, the entire app continues working via deterministic templates (`en`, `hi`, `mr`, `hinglish`).
- **Strict TLS**: Non-localhost Postgres connections use `rejectUnauthorized: true` (with optional `DATABASE_CA_CERT`). Never sets `rejectUnauthorized: false`.

## Local Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.env.local` from `.env.example` and configure these environment variable names (never commit `.env.local`):

   - `DATABASE_URL` *(required)* — server-only Supabase Postgres connection string
   - `DATABASE_CA_CERT` *(optional)* — PEM CA certificate text for Supabase SSL verification (not used for `localhost`)
   - `LLM_PROVIDER` *(optional)* — `sarvam`, `openai`, or `none`
   - `SARVAM_API_KEY` *(optional)* — primary Sarvam API key
   - `OPENAI_API_KEY` *(optional)* — fallback OpenAI API key
   - `LLM_DAILY_CALL_LIMIT` *(optional)* — daily call cap tracked in `llm_calls` (real clock, `Asia/Kolkata`)
   - `APP_BASE_URL` *(optional)* — public base URL used to construct full `{pay_link}` URLs (defaults to `http://localhost:3000`)
   - `SARVAM_MODEL` *(optional)* — overrides default `sarvam-105b`
   - `OPENAI_MODEL` *(optional)* — overrides default `gpt-4o-mini`

3. Apply schema and seed the 12 fictional invoices (covering all 7 states and 4 languages):

   ```bash
   node --env-file=.env.local scripts/seed.mjs
   ```

4. Run checks and start the app:

   ```bash
   npm test          # 45 unit tests (rules, state machine, CSV, guardrails, LLM fallback, payments)
   npm run typecheck # tsc --noEmit
   npm run lint      # next lint
   npm run build     # production Next.js build
   npm run dev       # local dev server
   ```

   Optional standalone Sarvam JSON probe:

   ```bash
   npm run test:sarvam -- --dry-run
   node --env-file=.env.local scripts/test-sarvam.mjs
   ```

## Demo Steps

1. **Dashboard (`/`)**: Open the priority queue showing the 12 fictional invoices sorted by risk-weighted priority, the simulated IST clock (`26 Dec 2026, 10:30 am IST`), and the plain-language action labels.
2. **Run agent**: Press **Run agent** on `/`, then open **`/approvals`**. Inspect each draft's plain-language **Why**, edit a message if desired, expand **Technical details** to show that phone numbers are excluded and code computed the allowed actions, then approve drafts (and note `Escalate to owner` is an internal task with no client message).
3. **Reply in Hinglish (`/cases/[id]`)**: Open Rohan Tech Labs (`INV-2026-104`), send `"Kal pakka bhej dunga"` in the simulated client reply box, and confirm it parses as a **Payment promise** dated the next simulated day (`2026-12-27`).
4. **Skip 3 days**: Return to `/` and press **Skip 3 days**. Review the change summary showing broken promises, moved priorities, and new follow-up drafts/tasks generated for the updated state.
5. **Simulate payment (`/pay/[token]`)**: Open a case's **Open pay page** link (or copy the full URL), click **Simulate payment** to settle the invoice to **Paid**, and click **Replay same submit (test idempotency)** to verify duplicate requests are ignored and counted once.
6. **Reset demo**: Return to `/` and click **Reset demo** (confirm inline) to restore the 12 seed invoices and starting clock while keeping daily `llm_calls` history intact.

## Limitations

- **Simulated messaging and payments**: Outbound reminders, client replies, and payment settlements are simulated inside Postgres. No SMS, WhatsApp, email, or real payment gateway is connected.
- **No login / single shared workspace**: There is no authentication or multi-tenancy. Everyone viewing the public demo URL shares the same dataset, so avoid uploading real customer data.
- **Serverless cache scope**: The in-memory LLM response cache is per warm server instance; durable cost protection relies on the `llm_calls` table in Postgres.
- **Fixed sending window UI**: The `09:00–19:00 IST` window is stored in `settings`, with no settings screen to edit it in the UI.
- **Public repo safety**: All seed data is fictional, and secrets must be supplied solely through environment variables.
