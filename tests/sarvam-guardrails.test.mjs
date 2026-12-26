import assert from "node:assert/strict";
import test from "node:test";
import {
  DECISION_SYSTEM_PROMPT,
  REPLY_SYSTEM_PROMPT,
  checkReplyExpectation,
  validateTemplateSafety,
} from "../src/lib/llm-guardrails.ts";

test("template safety accepts valid template with exact allowed placeholders", () => {
  const result = validateTemplateSafety(
    "REMIND_FIRM",
    "Hi Rohan, aapka {amount} payment {due_date} se pending hai. Please pay here: {pay_link}"
  );
  assert.deepEqual(result, { ok: true });
});

test("template safety rejects disallowed {first_name} placeholder", () => {
  const result = validateTemplateSafety(
    "REMIND_FIRM",
    "Hi {first_name}, aapka {amount} payment {due_date} se pending hai. Please pay: {pay_link}"
  );
  assert.equal(result.ok, false);
  assert.match(result.error, /\{first_name\}/);
});

test("template safety rejects other unknown placeholders and stray braces", () => {
  const unknown = validateTemplateSafety(
    "REMIND_GENTLE",
    "Hello {company}, {amount} overdue since {due_date}. Pay: {pay_link}"
  );
  assert.equal(unknown.ok, false);
  assert.match(unknown.error, /\{company\}/);

  const stray = validateTemplateSafety(
    "REMIND_GENTLE",
    "Hello {unclosed, {amount} overdue since {due_date}. Pay: {pay_link}"
  );
  assert.equal(stray.ok, false);
});

test("template safety still rejects missing placeholders, literal digits, and URLs", () => {
  assert.equal(
    validateTemplateSafety("REMIND_GENTLE", "Hi, {amount} pending since {due_date}.").ok,
    false
  );
  assert.equal(
    validateTemplateSafety(
      "REMIND_GENTLE",
      "Hi, {amount} pending since {due_date}, please pay in 2 days: {pay_link}"
    ).ok,
    false
  );
  assert.equal(
    validateTemplateSafety(
      "REMIND_GENTLE",
      "Hi, {amount} pending since {due_date}: https://evil.test {pay_link}"
    ).ok,
    false
  );
  assert.deepEqual(validateTemplateSafety("WAIT", ""), { ok: true });
});

test("reply system prompt defines all 5 intents with 'Kal pakka bhej dunga' = PROMISE", () => {
  for (const intent of ["PROMISE", "CLAIMS_PAID", "DISPUTE", "HARDSHIP", "OTHER"]) {
    assert.match(REPLY_SYSTEM_PROMPT, new RegExp(intent));
  }
  assert.match(REPLY_SYSTEM_PROMPT, /Kal pakka bhej dunga/);
  assert.match(REPLY_SYSTEM_PROMPT, /PROMISE, NOT HARDSHIP/i);
});

test("reply expectation accepts PROMISE on 2026-12-27 and rejects HARDSHIP mismatch", () => {
  const ok = checkReplyExpectation(
    {
      intent: "PROMISE",
      promised_date: "2026-12-27",
      promised_amount: null,
      confidence: 0.95,
      summary: "Client promised to pay tomorrow.",
    },
    { intent: "PROMISE", promised_date: "2026-12-27" }
  );
  assert.deepEqual(ok, { ok: true });

  const mismatch = checkReplyExpectation(
    {
      intent: "HARDSHIP",
      promised_date: "2026-12-27",
      promised_amount: null,
      confidence: 0.85,
      summary: "Client promises to pay tomorrow.",
    },
    { intent: "PROMISE", promised_date: "2026-12-27" }
  );
  assert.equal(mismatch.ok, false);
  assert.match(mismatch.error, /Expected intent PROMISE, got HARDSHIP/);
});

test("decision system prompt forbids pay-by due date, threats, and extra placeholders", () => {
  assert.match(DECISION_SYSTEM_PROMPT, /already passed/i);
  assert.match(DECISION_SYSTEM_PROMPT, /never ask/i);
  assert.match(DECISION_SYSTEM_PROMPT, /no.*threat|never include threats/i);
  assert.match(DECISION_SYSTEM_PROMPT, /\{first_name\}/);
});
