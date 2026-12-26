import type { EventActor, InvoiceStatus } from "./types.ts";

export type CaseTransitionEvent =
  | "FIRST_MESSAGE_APPROVED"
  | "CLIENT_PROMISED"
  | "PROMISE_BROKEN"
  | "CLIENT_DISPUTED"
  | "ESCALATION_APPROVED"
  | "FULL_PAYMENT_RECEIVED";

export type TransitionSource = EventActor | "PAYMENT_HANDLER";

export interface QueryableClient {
  query: (
    text: string,
    values?: unknown[]
  ) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
}

export interface TransitionParams {
  invoiceId: string;
  event: CaseTransitionEvent;
  actor: EventActor;
  /** Must be "PAYMENT_HANDLER" when event === "FULL_PAYMENT_RECEIVED". */
  source?: TransitionSource;
  /** Explicit timestamp from settings.sim_now (never system clock). */
  at: string;
  detail?: Record<string, unknown>;
}

export interface TransitionResult {
  ok: true;
  from: InvoiceStatus;
  to: InvoiceStatus;
  eventType: CaseTransitionEvent;
}

/**
 * Pure state-transition resolver matching SPEC.md + approved plan-eng-review decisions:
 * - NEW -> CONTACTED on FIRST_MESSAGE_APPROVED
 * - NEW | CONTACTED | BROKEN_PROMISE | PROMISED -> PROMISED on CLIENT_PROMISED
 * - PROMISED -> BROKEN_PROMISE on PROMISE_BROKEN
 * - Any except PAID -> DISPUTED on CLIENT_DISPUTED
 * - Any except PAID -> ESCALATED on ESCALATION_APPROVED
 * - Any -> PAID on FULL_PAYMENT_RECEIVED (ONLY when source === "PAYMENT_HANDLER")
 */
export function resolveTransition(
  from: InvoiceStatus,
  event: CaseTransitionEvent,
  source?: TransitionSource
): { ok: true; to: InvoiceStatus } | { ok: false; error: string } {
  switch (event) {
    case "FIRST_MESSAGE_APPROVED":
      if (from === "NEW") return { ok: true, to: "CONTACTED" };
      return { ok: false, error: `Cannot apply ${event} from state ${from}.` };

    case "CLIENT_PROMISED":
      if (
        from === "NEW" ||
        from === "CONTACTED" ||
        from === "BROKEN_PROMISE" ||
        from === "PROMISED"
      ) {
        return { ok: true, to: "PROMISED" };
      }
      return { ok: false, error: `Cannot apply ${event} from state ${from}.` };

    case "PROMISE_BROKEN":
      if (from === "PROMISED") return { ok: true, to: "BROKEN_PROMISE" };
      return { ok: false, error: `Cannot apply ${event} from state ${from}.` };

    case "CLIENT_DISPUTED":
      if (from !== "PAID") return { ok: true, to: "DISPUTED" };
      return { ok: false, error: "Cannot dispute an invoice that is already PAID." };

    case "ESCALATION_APPROVED":
      if (from !== "PAID") return { ok: true, to: "ESCALATED" };
      return { ok: false, error: "Cannot escalate an invoice that is already PAID." };

    case "FULL_PAYMENT_RECEIVED":
      if (source !== "PAYMENT_HANDLER") {
        return {
          ok: false,
          error: "Only the payment handler may transition an invoice to PAID.",
        };
      }
      return { ok: true, to: "PAID" };
  }
}

/**
 * Single transactional function that performs every invoice status change and
 * inserts the matching events row in the same database transaction.
 *
 * Pass `manageTransaction: false` when calling inside an already-open BEGIN...COMMIT block.
 */
export async function transitionInvoiceStatus(
  client: QueryableClient,
  params: TransitionParams,
  options: { manageTransaction?: boolean } = {}
): Promise<TransitionResult> {
  const manageTx = options.manageTransaction ?? true;

  if (manageTx) {
    await client.query("BEGIN");
  }

  try {
    const res = await client.query(
      "SELECT id, status FROM invoices WHERE id = $1 FOR UPDATE",
      [params.invoiceId]
    );
    if (res.rows.length === 0) {
      throw new Error(`Invoice not found: ${params.invoiceId}`);
    }

    const from = res.rows[0].status as InvoiceStatus;
    const resolved = resolveTransition(from, params.event, params.source);
    if (!resolved.ok) {
      throw new Error(resolved.error);
    }

    await client.query(
      "UPDATE invoices SET status = $1, updated_at = $2 WHERE id = $3",
      [resolved.to, params.at, params.invoiceId]
    );

    await client.query(
      `INSERT INTO events (invoice_id, type, actor, detail, created_at)
       VALUES ($1, $2, $3, $4::jsonb, $5)`,
      [
        params.invoiceId,
        "STATUS_CHANGED",
        params.actor,
        JSON.stringify({
          event: params.event,
          from,
          to: resolved.to,
          ...(params.detail ?? {}),
        }),
        params.at,
      ]
    );

    if (manageTx) {
      await client.query("COMMIT");
    }

    return {
      ok: true,
      from,
      to: resolved.to,
      eventType: params.event,
    };
  } catch (err) {
    if (manageTx) {
      await client.query("ROLLBACK");
    }
    throw err;
  }
}
