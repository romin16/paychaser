import assert from "node:assert/strict";
import test from "node:test";
import {
  DECISION_SYSTEM_PROMPT,
  REPLY_SYSTEM_PROMPT,
  checkReplyExpectation,
  renderMessageTemplate,
  validateTemplateSafety,
} from "../src/lib/llm-guardrails.ts";

test("template safety accepts valid template with exact allowed placeholders", () => {
  const result = validateTemplateSafety(
    "REMIND_FIRM",
    "Hi Rohan Tech Labs, aapka {amount} payment {due_date} se pending hai. Please pay here: {pay_link}"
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

test("template safety allows WAIT and internal ESCALATE with empty template", () => {
  assert.deepEqual(validateTemplateSafety("WAIT", ""), { ok: true });
  assert.deepEqual(validateTemplateSafety("ESCALATE", ""), { ok: true });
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
});

test("renderMessageTemplate substitutes placeholders and prepends invoice number once", () => {
  const rendered = renderMessageTemplate(
    "Hello Rohan Tech Labs, {amount} overdue since {due_date}: {pay_link}",
    {
      amount: "₹84,000",
      dueDate: "14 Dec 2026",
      payLink: "https://paychaser.example/pay/tok123",
      invoiceNumber: "INV-2026-104",
    }
  );
  assert.equal(
    rendered,
    "Invoice INV-2026-104: Hello Rohan Tech Labs, ₹84,000 overdue since 14 Dec 2026: https://paychaser.example/pay/tok123"
  );

  // Does not duplicate if already present
  const noDup = renderMessageTemplate(
    "Invoice INV-2026-104: {amount} overdue since {due_date}: {pay_link}",
    {
      amount: "₹84,000",
      dueDate: "14 Dec 2026",
      payLink: "https://paychaser.example/pay/tok123",
      invoiceNumber: "INV-2026-104",
    }
  );
  assert.equal((noDup.match(/INV-2026-104/g) || []).length, 1);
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

test("decision system prompt includes exact JSON example, forbids {first_name}, pay-by due date, and threats", () => {
  assert.match(DECISION_SYSTEM_PROMPT, /Format example/i);
  assert.match(DECISION_SYSTEM_PROMPT, /"action"/);
  assert.match(DECISION_SYSTEM_PROMPT, /"reason"/);
  assert.match(DECISION_SYSTEM_PROMPT, /"message_template"/);
  assert.match(DECISION_SYSTEM_PROMPT, /already passed/i);
  assert.match(DECISION_SYSTEM_PROMPT, /never ask/i);
  assert.match(DECISION_SYSTEM_PROMPT, /never include threats/i);
  assert.match(DECISION_SYSTEM_PROMPT, /\{first_name\}/);
  assert.match(DECISION_SYSTEM_PROMPT, /STRICTLY FORBIDDEN/i);
});
