import assert from "node:assert/strict";
import test from "node:test";
import { resolveTransition, transitionInvoiceStatus } from "../src/lib/state-machine.ts";

test("resolveTransition covers all valid spec transitions", () => {
  assert.deepEqual(resolveTransition("NEW", "FIRST_MESSAGE_APPROVED"), {
    ok: true,
    to: "CONTACTED",
  });
  assert.deepEqual(resolveTransition("CONTACTED", "CLIENT_PROMISED"), {
    ok: true,
    to: "PROMISED",
  });
  assert.deepEqual(resolveTransition("BROKEN_PROMISE", "CLIENT_PROMISED"), {
    ok: true,
    to: "PROMISED",
  });
  assert.deepEqual(resolveTransition("PROMISED", "CLIENT_PROMISED"), {
    ok: true,
    to: "PROMISED",
  });
  assert.deepEqual(resolveTransition("PROMISED", "PROMISE_BROKEN"), {
    ok: true,
    to: "BROKEN_PROMISE",
  });
  assert.deepEqual(resolveTransition("CONTACTED", "CLIENT_DISPUTED"), {
    ok: true,
    to: "DISPUTED",
  });
  assert.deepEqual(resolveTransition("DISPUTED", "ESCALATION_APPROVED"), {
    ok: true,
    to: "ESCALATED",
  });
  assert.deepEqual(
    resolveTransition("DISPUTED", "FULL_PAYMENT_RECEIVED", "PAYMENT_HANDLER"),
    { ok: true, to: "PAID" }
  );
});

test("ONLY payment handler can transition an invoice to PAID", () => {
  assert.equal(resolveTransition("CONTACTED", "FULL_PAYMENT_RECEIVED").ok, false);
  assert.equal(resolveTransition("CONTACTED", "FULL_PAYMENT_RECEIVED", "CLIENT").ok, false);
  assert.equal(resolveTransition("CONTACTED", "FULL_PAYMENT_RECEIVED", "AGENT").ok, false);
  assert.equal(resolveTransition("CONTACTED", "FULL_PAYMENT_RECEIVED", "OWNER").ok, false);
});

test("invalid transitions are rejected", () => {
  assert.equal(resolveTransition("PAID", "CLIENT_DISPUTED").ok, false);
  assert.equal(resolveTransition("PAID", "ESCALATION_APPROVED").ok, false);
  assert.equal(resolveTransition("CONTACTED", "FIRST_MESSAGE_APPROVED").ok, false);
  assert.equal(resolveTransition("NEW", "PROMISE_BROKEN").ok, false);
  assert.equal(resolveTransition("ESCALATED", "CLIENT_PROMISED").ok, false);
});

test("transitionInvoiceStatus updates status and inserts event inside one transaction", async () => {
  const queries = [];
  const fakeClient = {
    async query(sql, values = []) {
      queries.push({ sql: sql.trim().replace(/\s+/g, " "), values });
      if (sql.includes("FOR UPDATE")) {
        return { rows: [{ id: "inv-1", status: "NEW" }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
  };

  const result = await transitionInvoiceStatus(fakeClient, {
    invoiceId: "inv-1",
    event: "FIRST_MESSAGE_APPROVED",
    actor: "OWNER",
    at: "2026-12-26T10:30:00+05:30",
    detail: { action: "REMIND_GENTLE" },
  });

  assert.deepEqual(result, {
    ok: true,
    from: "NEW",
    to: "CONTACTED",
    eventType: "FIRST_MESSAGE_APPROVED",
  });
  assert.equal(queries[0].sql, "BEGIN");
  assert.match(queries[1].sql, /FOR UPDATE/);
  assert.match(queries[2].sql, /UPDATE invoices SET status = \$1/);
  assert.match(queries[3].sql, /INSERT INTO events/);
  assert.equal(queries[4].sql, "COMMIT");
});

test("transitionInvoiceStatus rolls back on invalid transition", async () => {
  const queries = [];
  const fakeClient = {
    async query(sql) {
      queries.push(sql.trim());
      if (sql.includes("FOR UPDATE")) {
        return { rows: [{ id: "inv-paid", status: "PAID" }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
  };

  await assert.rejects(
    () =>
      transitionInvoiceStatus(fakeClient, {
        invoiceId: "inv-paid",
        event: "CLIENT_DISPUTED",
        actor: "CLIENT",
        at: "2026-12-26T10:30:00+05:30",
      }),
    /already PAID/
  );
  assert.equal(queries[0], "BEGIN");
  assert.equal(queries[queries.length - 1], "ROLLBACK");
});
