# PayChaser (Phase 1)

PayChaser is a human-approved overdue invoice collection agent for Indian freelancers and small businesses. It prioritizes overdue invoices, drafts messages in English, Hindi, Marathi, or Hinglish, parses replies, tracks payment promises, and simulates payments using a controlled clock (`Asia/Kolkata`).

> **Demo notice:** All seed data is fictional. Messages, inbox replies, and payments are simulated — no real SMS, WhatsApp, email, or money movement occurs.

## Current status: Phase 1 only

- [x] Engineering plan review (`plan-eng-review`)
- [x] Postgres schema for all 8 tables (`sql/001_schema.sql`)
- [x] Fictional seed dataset: 12 invoices across all 7 states and all 4 languages (`sql/002_seed.sql`, `src/lib/seed-data.ts`)
- [x] Sarvam `sarvam-105b` JSON output probe (`scripts/test-sarvam.mjs`) — dry-run verified locally; live call requires `SARVAM_API_KEY`
- [x] All 5 empty App Router screens (`/`, `/approvals`, `/cases/[id]`, `/upload`, `/pay/[token]`) with responsive layout, status color + text labels, loading (`loading.tsx`), and error (`error.tsx`) states
- [ ] Live Sarvam call, Supabase migration/seed, and Vercel deploy (require user credentials)
- [ ] Phase 2–4 logic (CSV import, rules engine, state machine, LLM adapter, approvals, reply reading, payments, clock, reset)

## Environment variables

Copy `.env.example` to `.env.local` (never commit `.env.local`):

- `DATABASE_URL` — Supabase Postgres connection string (server-only)
- `LLM_PROVIDER` — `sarvam` | `openai` | `none`
- `SARVAM_API_KEY` — Sarvam AI API key
- `OPENAI_API_KEY` — OpenAI fallback API key
- `LLM_DAILY_CALL_LIMIT` — daily LLM cap enforced against `llm_calls` (real clock, `Asia/Kolkata`)

## Commands

```bash
npm install
npm run test:sarvam -- --dry-run   # validate schemas + template guard without key
npm run test:sarvam                # live Sarvam sarvam-105b JSON test (needs SARVAM_API_KEY)
npm run db:seed                    # apply sql/001_schema.sql and sql/002_seed.sql (needs DATABASE_URL)
npm run typecheck
npm run lint
npm run build
npm run dev
```

## Build note

This project is intended to be opened as your active workspace at:
`C:\Users\abc\.gemini\antigravity\scratch\paychaser`
