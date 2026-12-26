import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { PaymentError, processPaymentWithClient } from "../src/lib/payments.ts";

function createMockPaymentClient(initial) {
  const state = {
    simNow: "2026-12-26T10:30:00+05:30",
    invoice: { ...initial.invoice },
    payments: [...(initial.payments ?? [])],
    promises: [...(initial.promises ?? [])],
    events: [],
    draftsRejected: 0,
    txLog: [],
  };

  const client = {
    async query(sql, values = []) {
      const normalized = sql.trim().replace(/\s+/g, " ");
      if (normalized === "BEGIN" || normalized === "COMMIT" || normalized === "ROLLBACK") {
        state.txLog.push(normalized);
        return { rows: [], rowCount: 0 };
      }
      if (normalized.includes("FROM settings")) {
        return { rows: [{ sim_now: state.simNow }], rowCount: 1 };
      }
      if (normalized.includes("FROM invoices WHERE pay_token")) {
        if (values[0] !== state.invoice.pay_token) return { rows: [], rowCount: 0 };
        return { rows: [{ ...state.invoice }], rowCount: 1 };
      }
      if (normalized.includes("FROM invoices WHERE id = $1 FOR UPDATE")) {
        return { rows: [{ id: state.invoice.id, status: state.invoice.status }], rowCount: 1 };
      }
      if (normalized.includes("SELECT id FROM payments WHERE idempotency_key")) {
        const hit = state.payments.find((p) => p.idempotency_key === values[0]);
        return { rows: hit ? [{ id: hit.id }] : [], rowCount: hit ? 1 : 0 };
      }
      if (normalized.includes("INSERT INTO payments")) {
        const key = values[2];
        if (state.payments.some((p) => p.idempotency_key === key)) {
          return { rows: [], rowCount: 0 };
        }
        const id = `pay-${state.payments.length + 1}`;
        state.payments.push({ id, invoice_id: values[0], amount_paise: values[1], idempotency_key: key });
        return { rows: [{ id }], rowCount: 1 };
      }
      if (normalized.includes("UPDATE invoices SET paid_paise")) {
        state.invoice.paid_paise = values[0];
        return { rows: [], rowCount: 1 };
      }
      if (normalized.includes("UPDATE invoices SET status = $1")) {
        state.invoice.status = values[0];
        return { rows: [], rowCount: 1 };
      }
      if (normalized.includes("UPDATE invoices SET risk = 0")) {
        state.invoice.risk = 0;
        state.invoice.priority = 0;
        return { rows: [], rowCount: 1 };
      }
      if (normalized.includes("UPDATE messages SET status = 'REJECTED'")) {
        state.draftsRejected += 1;
        return { rows: [], rowCount: 1 };
      }
      if (normalized.includes("FROM promises WHERE invoice_id = $1 AND state = 'OPEN'")) {
        const open = state.promises.find((p) => p.state === "OPEN");
        return { rows: open ? [{ ...open }] : [], rowCount: open ? 1 : 0 };
      }
      if (normalized.includes("UPDATE promises SET state = 'KEPT'")) {
        const open = state.promises.find((p) => p.id === values[0]);
        if (open) open.state = "KEPT";
        return { rows: [], rowCount: 1 };
      }
      if (normalized.includes("INSERT INTO events")) {
        state.events.push({ type: normalized, values });
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
  };

  return { client, state };
}

test("full payment marks invoice PAID, clears drafts, and counts repeated idempotency key once", async () => {
  const { client, state } = createMockPaymentClient({
    invoice: {
      id: "inv-1",
      number: "INV-2026-104",
      pay_token: "tok_104",
      amount_paise: 8400000,
      paid_paise: 0,
      status: "CONTACTED",
      risk: 24,
      priority: 10416000,
    },
  });

  const first = await processPaymentWithClient(client, {
    payToken: "tok_104",
    amountPaise: 8400000,
    idempotencyKey: "idem-key-12345",
  });
  assert.equal(first.duplicate, false);
  assert.equal(first.status, "PAID");
  assert.equal(first.paidPaise, 8400000);
  assert.equal(first.outstandingPaise, 0);
  assert.equal(state.payments.length, 1);
  assert.equal(state.invoice.risk, 0);
  assert.equal(state.invoice.priority, 0);
  assert.equal(state.draftsRejected, 1);

  // Repeat exact same payment submit -> must return duplicate: true and NOT double count!
  const replay = await processPaymentWithClient(client, {
    payToken: "tok_104",
    amountPaise: 8400000,
    idempotencyKey: "idem-key-12345",
  });
  assert.equal(replay.duplicate, true);
  assert.equal(replay.paidPaise, 8400000);
  assert.equal(state.payments.length, 1);
});

test("partial payment keeps status and marks OPEN promise KEPT once promised amount is covered", async () => {
  const { client, state } = createMockPaymentClient({
    invoice: {
      id: "inv-2",
      number: "INV-2026-106",
      pay_token: "tok_106",
      amount_paise: 5200000,
      paid_paise: 1200000,
      status: "PROMISED",
      risk: 8,
      priority: 4320000,
    },
    promises: [
      { id: "prom-1", amount_paise: 2000000, paid_before_paise: 1200000, state: "OPEN" },
    ],
  });

  const res = await processPaymentWithClient(client, {
    payToken: "tok_106",
    amountPaise: 2000000,
    idempotencyKey: "idem-part-2",
  });
  assert.equal(res.duplicate, false);
  assert.equal(res.status, "PROMISED");
  assert.equal(res.paidPaise, 3200000);
  assert.equal(res.outstandingPaise, 2000000);
  assert.equal(res.promiseKept, true);
  assert.equal(state.promises[0].state, "KEPT");
});

test("overpayment and unknown payment token are rejected and rolled back", async () => {
  const { client, state } = createMockPaymentClient({
    invoice: {
      id: "inv-3",
      number: "INV-2026-102",
      pay_token: "tok_102",
      amount_paise: 10000,
      paid_paise: 5000,
      status: "NEW",
    },
  });

  await assert.rejects(
    () =>
      processPaymentWithClient(client, {
        payToken: "tok_102",
        amountPaise: 6000,
        idempotencyKey: "idem-over",
      }),
    (err) => err instanceof PaymentError && err.status === 400
  );
  assert.equal(state.txLog[state.txLog.length - 1], "ROLLBACK");

  await assert.rejects(
    () =>
      processPaymentWithClient(client, {
        payToken: "does_not_exist",
        amountPaise: 1000,
        idempotencyKey: "idem-missing",
      }),
    (err) => err instanceof PaymentError && err.status === 404
  );
});

test("Reset demo TRUNCATE preserves llm_calls table", () => {
  const src = fs.readFileSync(
    new URL("../src/lib/demo-ops.ts", import.meta.url),
    "utf8"
  );
  const truncateLines = src.match(/TRUNCATE\s+TABLE[^;`]+/gi) ?? [];
  assert.equal(truncateLines.length > 0, true);
  for (const line of truncateLines) {
    assert.doesNotMatch(line, /llm_calls/i);
  }
});
