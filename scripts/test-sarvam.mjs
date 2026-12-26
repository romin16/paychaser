/**
 * Phase 1/2 probe: verifies Sarvam AI (sarvam-105b) JSON output against the
 * shared Zod schemas, prompts, and guardrails in src/lib/llm-guardrails.ts.
 *
 * Usage:
 *   node scripts/test-sarvam.mjs --dry-run
 *   node --env-file-if-exists=.env.local scripts/test-sarvam.mjs
 */
import {
  DECISION_SYSTEM_PROMPT,
  REPLY_SYSTEM_PROMPT,
  agentDecisionOutputSchema,
  checkReplyExpectation,
  replyParseOutputSchema,
  validateTemplateSafety,
} from "../src/lib/llm-guardrails.ts";

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v2/chat/completions";
const SARVAM_MODEL = process.env.SARVAM_MODEL || "sarvam-105b";

async function callSarvamJson(apiKey, messages) {
  const startedAt = Date.now();
  const res = await fetch(SARVAM_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify({
      model: SARVAM_MODEL,
      messages,
      temperature: 0.1,
      max_tokens: 512,
      // Use json_object + Zod validation because strict json_schema hangs >45s on sarvam-105b.
      response_format: {
        type: "json_object",
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    throw new Error(`Sarvam HTTP ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string") {
    throw new Error(
      `Sarvam response missing choices[0].message.content (finish_reason=${data?.choices?.[0]?.finish_reason})`
    );
  }
  return {
    parsed: JSON.parse(content),
    usage: data?.usage ?? null,
    elapsed_ms: Date.now() - startedAt,
  };
}

const isDryRun = process.argv.includes("--dry-run");

if (isDryRun) {
  const sampleDecision = agentDecisionOutputSchema.parse({
    action: "REMIND_FIRM",
    reason: "Invoice is overdue and client has not replied.",
    message_template:
      "Hi Rohan, aapka {amount} payment {due_date} se pending hai. Please pay here: {pay_link}",
  });
  const check = validateTemplateSafety(sampleDecision.action, sampleDecision.message_template);
  if (!check.ok) throw new Error(`Dry-run template check failed: ${check.error}`);

  const sampleReply = replyParseOutputSchema.parse({
    intent: "PROMISE",
    promised_date: "2026-12-27",
    promised_amount: null,
    confidence: 0.94,
    summary: "Client promised full payment tomorrow.",
  });
  const replyCheck = checkReplyExpectation(sampleReply, {
    intent: "PROMISE",
    promised_date: "2026-12-27",
  });
  if (!replyCheck.ok) throw new Error(`Dry-run reply check failed: ${replyCheck.error}`);

  console.log("Dry-run OK (shared src/lib/llm-guardrails.ts verified locally):");
  console.log({ sampleDecision, sampleReply });
  process.exit(0);
}

const apiKey = process.env.SARVAM_API_KEY;
if (!apiKey) {
  console.error("SARVAM_API_KEY is not set. Run with --dry-run or supply SARVAM_API_KEY.");
  process.exit(1);
}

const decisionResult = await callSarvamJson(apiKey, [
  { role: "system", content: DECISION_SYSTEM_PROMPT },
  {
    role: "user",
    content: JSON.stringify({
      first_name: "Rohan",
      language: "hinglish",
      days_overdue: 12,
      broken_promises: 0,
      allowed_actions: ["WAIT", "REMIND_GENTLE", "REMIND_FIRM"],
    }),
  },
]);

const decision = agentDecisionOutputSchema.parse(decisionResult.parsed);
const templateSafety = validateTemplateSafety(decision.action, decision.message_template);
console.log("Decision test:", {
  decision,
  templateSafety,
  usage: decisionResult.usage,
  elapsed_ms: decisionResult.elapsed_ms,
});
if (!templateSafety.ok) {
  process.exitCode = 1;
}

const replyResult = await callSarvamJson(apiKey, [
  { role: "system", content: REPLY_SYSTEM_PROMPT },
  { role: "user", content: 'Client reply: "Kal pakka bhej dunga"' },
]);

const reply = replyParseOutputSchema.parse(replyResult.parsed);
const replyCheck = checkReplyExpectation(reply, {
  intent: "PROMISE",
  promised_date: "2026-12-27",
});
console.log("Reply parse test:", {
  reply,
  replyCheck,
  usage: replyResult.usage,
  elapsed_ms: replyResult.elapsed_ms,
});
if (!replyCheck.ok) {
  process.exitCode = 1;
}
