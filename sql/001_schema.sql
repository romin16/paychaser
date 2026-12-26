-- PayChaser schema (Phase 1)
-- Money is stored strictly as integer paise (1 INR = 100 paise).
-- All timestamps use TIMESTAMPTZ; business dates are interpreted in Asia/Kolkata via settings.sim_now.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. clients
CREATE TABLE IF NOT EXISTS clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  phone TEXT NOT NULL CHECK (char_length(trim(phone)) > 0),
  language TEXT NOT NULL CHECK (language IN ('en', 'hi', 'mr', 'hinglish')),
  past_invoices INTEGER NOT NULL DEFAULT 0 CHECK (past_invoices >= 0),
  past_late INTEGER NOT NULL DEFAULT 0 CHECK (past_late >= 0 AND past_late <= past_invoices),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. invoices
CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  number TEXT NOT NULL UNIQUE CHECK (char_length(trim(number)) > 0),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  paid_paise BIGINT NOT NULL DEFAULT 0 CHECK (paid_paise >= 0 AND paid_paise <= amount_paise),
  due_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN (
      'NEW',
      'CONTACTED',
      'PROMISED',
      'BROKEN_PROMISE',
      'DISPUTED',
      'ESCALATED',
      'PAID'
    )
  ),
  risk NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (risk >= 0 AND risk <= 100),
  priority BIGINT NOT NULL DEFAULT 0 CHECK (priority >= 0),
  pay_token TEXT NOT NULL UNIQUE CHECK (char_length(pay_token) >= 16),
  -- Minimal review flag so CLAIMS_PAID / low-confidence replies surface directly in the queue.
  needs_review BOOLEAN NOT NULL DEFAULT FALSE,
  needs_review_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoices_priority_desc ON invoices (priority DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices (status);
CREATE INDEX IF NOT EXISTS idx_invoices_client_id ON invoices (client_id);

-- 3. messages
CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  direction TEXT NOT NULL CHECK (direction IN ('OUTBOUND', 'INBOUND')),
  body TEXT NOT NULL CHECK (char_length(trim(body)) > 0),
  status TEXT NOT NULL CHECK (status IN ('DRAFT', 'SENT', 'REJECTED', 'RECEIVED')),
  -- Optional agent/reply metadata for approvals and case review UI.
  action TEXT CHECK (
    action IS NULL OR action IN ('WAIT', 'REMIND_GENTLE', 'REMIND_FIRM', 'OFFER_INSTALMENT', 'ESCALATE')
  ),
  reason TEXT,
  needs_review BOOLEAN NOT NULL DEFAULT FALSE,
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL
);

-- Spec invariant: only one pending draft per invoice.
CREATE UNIQUE INDEX IF NOT EXISTS uq_messages_one_draft_per_invoice
  ON messages (invoice_id)
  WHERE status = 'DRAFT';

CREATE INDEX IF NOT EXISTS idx_messages_invoice_created
  ON messages (invoice_id, created_at DESC);

-- 4. promises
CREATE TABLE IF NOT EXISTS promises (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  promised_date DATE NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  paid_before_paise BIGINT NOT NULL DEFAULT 0 CHECK (paid_before_paise >= 0),
  state TEXT NOT NULL CHECK (state IN ('OPEN', 'KEPT', 'BROKEN', 'SUPERSEDED')),
  created_at TIMESTAMPTZ NOT NULL
);

-- At most one open promise per invoice.
CREATE UNIQUE INDEX IF NOT EXISTS uq_promises_one_open_per_invoice
  ON promises (invoice_id)
  WHERE state = 'OPEN';

CREATE INDEX IF NOT EXISTS idx_promises_state_due
  ON promises (state, promised_date);

-- 5. payments
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(trim(idempotency_key)) > 0),
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payments_invoice_id ON payments (invoice_id);

-- 6. events (invoice_id nullable for system-wide events such as CLOCK_ADVANCED / RESET_DEMO)
CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID REFERENCES invoices(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (char_length(trim(type)) > 0),
  actor TEXT NOT NULL CHECK (actor IN ('AGENT', 'OWNER', 'CLIENT', 'SYSTEM')),
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_invoice_created
  ON events (invoice_id, created_at DESC);

-- 7. settings (singleton row id = 1)
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  sim_now TIMESTAMPTZ NOT NULL,
  send_from TIME NOT NULL DEFAULT '09:00:00',
  send_to TIME NOT NULL DEFAULT '19:00:00',
  CHECK (send_from < send_to)
);

-- 8. llm_calls (uses real system clock for durable daily call cap in Asia/Kolkata)
CREATE TABLE IF NOT EXISTS llm_calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purpose TEXT NOT NULL CHECK (char_length(trim(purpose)) > 0),
  provider TEXT NOT NULL CHECK (char_length(trim(provider)) > 0),
  input_tokens INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  ok BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_llm_calls_created_at ON llm_calls (created_at DESC);
