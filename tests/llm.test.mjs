import assert from "node:assert/strict";
import test from "node:test";
import {
  buildFallbackReplyParse,
  buildSanitizedDecisionContext,
  generateAgentDecision,
  parseClientReply,
  runWithConcurrency,
} from "../src/lib/llm.ts";
import { validateTemplateSafety } from "../src/lib/llm-guardrails.ts";

const baseContext = buildSanitizedDecisionContext({
  clientName: "Rohan Tech Labs",
  language: "hinglish",
  status: "CONTACTED",
  amountPaise: 8400000,
  paidPaise: 0,
  dueDate: "2026-12-14",
  daysOverdue: 12,
  brokenPromises: 0,
  pastInvoices: 10,
  pastLate: 4,
  allowedActions: ["WAIT", "REMIND_GENTLE", "REMIND_FIRM"],
  messages: Array.from({ length: 8 }, (_, idx) => ({
    direction: idx % 2 === 0 ? "OUTBOUND" : "INBOUND",
    status: idx % 2 === 0 ? "SENT" : "RECEIVED",
    body: `Message ${idx + 1}`,
    created_at: `2026-12-${String(10 + idx).padStart(2, "0")}T10:00:00+05:30`,
  })),
});

test("buildSanitizedDecisionContext excludes phone/pay_token and caps messages at last 6", () => {
  assert.equal(baseContext.first_name, "Rohan");
  assert.equal("phone" in baseContext, false);
  assert.equal("pay_token" in baseContext, false);
  assert.equal(baseContext.recent_messages.length, 6);
  assert.equal(baseContext.recent_messages[0].body, "Message 3");
});

test("with no LLM keys set, decision falls back to safe deterministic templates in all 4 languages", async () => {
  for (const language of ["en", "hi", "mr", "hinglish"]) {
    const ctx = { ...baseContext, language };
    const res = await generateAgentDecision(ctx, {
      env: { LLM_PROVIDER: "sarvam" },
      cache: new Map(),
      fetchImpl: async () => {
        throw new Error("fetch must not be called when keys are missing");
      },
    });
    assert.equal(res.provider, "template");
    assert.equal(res.output.action, "REMIND_FIRM");
    assert.deepEqual(
      validateTemplateSafety(res.output.action, res.output.message_template),
      { ok: true }
    );
  }
});

test("with no LLM keys set, reply parser handles Hinglish promise and core intents", async () => {
  const promise = await parseClientReply("Kal pakka bhej dunga", "2026-12-26", {
    env: {},
    cache: new Map(),
  });
  assert.equal(promise.provider, "template");
  assert.equal(promise.output.intent, "PROMISE");
  assert.equal(promise.output.promised_date, "2026-12-27");
  assert.equal(promise.output.promised_amount, null);

  assert.equal(buildFallbackReplyParse("I already paid", "2026-12-26").intent, "CLAIMS_PAID");
  assert.equal(buildFallbackReplyParse("Bill galat hai", "2026-12-26").intent, "DISPUTE");
  assert.equal(
    buildFallbackReplyParse("Cash flow is tight this month", "2026-12-26").intent,
    "HARDSHIP"
  );
  const unclear = buildFallbackReplyParse("Thanks noted", "2026-12-26");
  assert.equal(unclear.intent, "OTHER");
  assert.equal(unclear.confidence < 0.6, true);
});

test("Sarvam uses json_object, retries once on invalid placeholder, then succeeds", async () => {
  let calls = 0;
  const recorded = [];
  const res = await generateAgentDecision(baseContext, {
    env: { LLM_PROVIDER: "sarvam", SARVAM_API_KEY: "test-sarvam-key" },
    cache: new Map(),
    recordCall: async (entry) => recorded.push(entry),
    fetchImpl: async (url, init) => {
      calls += 1;
      const body = JSON.parse(String(init?.body ?? "{}"));
      assert.equal(String(url), "https://api.sarvam.ai/v2/chat/completions");
      assert.deepEqual(body.response_format, { type: "json_object" });

      const content =
        calls === 1
          ? JSON.stringify({
              action: "REMIND_FIRM",
              reason: "Overdue 12 days.",
              message_template: "Hi {first_name}, pay {amount} overdue since {due_date}: {pay_link}",
            })
          : JSON.stringify({
              action: "REMIND_FIRM",
              reason: "Overdue 12 days.",
              message_template: "Hi Rohan, pay {amount} overdue since {due_date}: {pay_link}",
            });

      return new Response(
        JSON.stringify({
          choices: [{ message: { content } }],
          usage: { prompt_tokens: 100, completion_tokens: 40 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    },
  });

  assert.equal(calls, 2);
  assert.equal(res.provider, "sarvam");
  assert.equal(recorded.length, 2);
  assert.equal(recorded[0].ok, false);
  assert.equal(recorded[1].ok, true);
});

test("falls back to OpenAI when Sarvam picks disallowed action twice", async () => {
  const providersHit = [];
  const res = await generateAgentDecision(baseContext, {
    env: {
      LLM_PROVIDER: "sarvam",
      SARVAM_API_KEY: "test-sarvam",
      OPENAI_API_KEY: "test-openai",
    },
    cache: new Map(),
    fetchImpl: async (url, init) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (String(url).includes("sarvam.ai")) {
        providersHit.push("sarvam");
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    action: "ESCALATE", // NOT in allowed_actions!
                    reason: "Disallowed action",
                    message_template: "Hi {amount} {due_date} {pay_link}",
                  }),
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      providersHit.push("openai");
      assert.equal(body.model, "gpt-4o-mini");
      assert.deepEqual(body.response_format, { type: "json_object" });
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  action: "REMIND_GENTLE",
                  reason: "Polite reminder via OpenAI fallback.",
                  message_template: "Hi Rohan, {amount} overdue since {due_date}: {pay_link}",
                }),
              },
            },
          ],
        }),
        { status: 200 }
      );
    },
  });

  assert.deepEqual(providersHit, ["sarvam", "sarvam", "openai"]);
  assert.equal(res.provider, "openai");
  assert.equal(res.output.action, "REMIND_GENTLE");
});

test("daily call limit stops outbound LLM calls and falls back to template", async () => {
  let calledFetch = false;
  const res = await generateAgentDecision(baseContext, {
    env: {
      LLM_PROVIDER: "sarvam",
      SARVAM_API_KEY: "test-sarvam",
      LLM_DAILY_CALL_LIMIT: "10",
    },
    cache: new Map(),
    countCallsToday: async () => 10,
    fetchImpl: async () => {
      calledFetch = true;
      throw new Error("Should not call fetch once daily limit is hit");
    },
  });
  assert.equal(calledFetch, false);
  assert.equal(res.provider, "template");
  assert.match(res.fallbackReason ?? "", /limit/i);
});

test("in-memory cache avoids duplicate LLM calls for identical inputs", async () => {
  const sharedCache = new Map();
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                intent: "PROMISE",
                promised_date: "2026-12-27",
                promised_amount: null,
                confidence: 0.92,
                summary: "Will pay tomorrow.",
              }),
            },
          },
        ],
      }),
      { status: 200 }
    );
  };
  const opts = {
    env: { LLM_PROVIDER: "sarvam", SARVAM_API_KEY: "k" },
    cache: sharedCache,
    fetchImpl,
  };

  const first = await parseClientReply("Kal pakka bhej dunga", "2026-12-26", opts);
  const second = await parseClientReply("Kal pakka bhej dunga", "2026-12-26", opts);
  assert.equal(calls, 1);
  assert.equal(first.provider, "sarvam");
  assert.equal(second.provider, "cache");
});

test("runWithConcurrency caps parallel execution strictly at 3", async () => {
  let active = 0;
  let maxActive = 0;
  const items = Array.from({ length: 10 }, (_, i) => i + 1);
  const results = await runWithConcurrency(items, 3, async (item) => {
    active += 1;
    if (active > maxActive) maxActive = active;
    await new Promise((r) => setTimeout(r, 15));
    active -= 1;
    return item * 2;
  });

  assert.equal(maxActive, 3);
  assert.deepEqual(results, items.map((x) => x * 2));
});
