import assert from "node:assert/strict";
import test from "node:test";
import {
  computeAllowedActions,
  computeDaysOverdue,
  computePriority,
  computeRiskBreakdown,
  countUnansweredReminders,
  getIstDateString,
  isWithinSendWindow,
  sortByPriorityDesc,
} from "../src/lib/rules.ts";

const SIM_NOW = "2026-12-26T10:30:00+05:30";

test("IST date helper uses Asia/Kolkata regardless of UTC date boundary", () => {
  // 2026-12-25T20:00:00Z is 2026-12-26T01:30:00+05:30 IST
  assert.equal(getIstDateString("2026-12-25T20:00:00Z"), "2026-12-26");
  assert.equal(computeDaysOverdue("2026-12-25", "2026-12-25T20:00:00Z"), 1);
});

test("risk formula clamps negative overdue days and uses 0 history when past_invoices = 0", () => {
  const future = computeRiskBreakdown(
    { dueDate: "2026-12-29", brokenPromises: 0, pastInvoices: 0, pastLate: 0 },
    SIM_NOW
  );
  assert.equal(future.daysOverdue, -3);
  assert.equal(future.overduePoints, 0);
  assert.equal(future.brokenPromisePoints, 0);
  assert.equal(future.historyPoints, 0);
  assert.equal(future.risk, 0);
});

test("risk formula caps overdue at 40 and broken promises at 30", () => {
  const res = computeRiskBreakdown(
    { dueDate: "2026-10-01", brokenPromises: 3, pastInvoices: 10, pastLate: 5 },
    SIM_NOW
  );
  assert.equal(res.overduePoints, 40);
  assert.equal(res.brokenPromisePoints, 30);
  assert.equal(res.historyPoints, 15);
  assert.equal(res.risk, 85);
});

test("priority formula weights outstanding amount by risk and sorts descending", () => {
  assert.equal(computePriority(100000, 0, 50), 150000);
  assert.equal(computePriority(100000, 40000, 50), 90000);
  assert.equal(computePriority(100000, 100000, 90), 0);

  const sorted = sortByPriorityDesc([
    { id: "a", priority: 100, risk: 10, due_date: "2026-12-20" },
    { id: "b", priority: 300, risk: 50, due_date: "2026-12-10" },
    { id: "c", priority: 300, risk: 80, due_date: "2026-12-15" },
  ]);
  assert.deepEqual(
    sorted.map((x) => x.id),
    ["c", "b", "a"]
  );
});

test("send window respects 09:00-19:00 IST half-open interval", () => {
  assert.equal(isWithinSendWindow("2026-12-26T08:59:00+05:30"), false);
  assert.equal(isWithinSendWindow("2026-12-26T09:00:00+05:30"), true);
  assert.equal(isWithinSendWindow("2026-12-26T18:59:00+05:30"), true);
  assert.equal(isWithinSendWindow("2026-12-26T19:00:00+05:30"), false);
});

test("unanswered reminder count resets after an inbound client reply", () => {
  const messages = [
    { direction: "OUTBOUND", status: "SENT", created_at: "2026-12-10T10:00:00+05:30" },
    { direction: "OUTBOUND", status: "SENT", created_at: "2026-12-13T10:00:00+05:30" },
    { direction: "INBOUND", status: "RECEIVED", created_at: "2026-12-14T10:00:00+05:30" },
    { direction: "OUTBOUND", status: "SENT", created_at: "2026-12-18T10:00:00+05:30" },
    { direction: "OUTBOUND", status: "DRAFT", created_at: "2026-12-20T10:00:00+05:30" },
  ];
  assert.equal(countUnansweredReminders(messages), 1);
});

test("DISPUTED blocks all reminders but allows WAIT and ESCALATE", () => {
  const res = computeAllowedActions(
    {
      status: "DISPUTED",
      dueDate: "2026-12-01",
      brokenPromises: 0,
      hasOpenPromise: false,
      hasHardship: true,
      messages: [],
      sendFrom: "09:00:00",
      sendTo: "19:00:00",
    },
    SIM_NOW
  );
  assert.deepEqual(res.actions, ["WAIT", "ESCALATE"]);
});

test("PAID, ESCALATED, not-yet-overdue, open promise, <48h, and outside send window return WAIT only", () => {
  const base = {
    status: "CONTACTED",
    dueDate: "2026-12-10",
    brokenPromises: 0,
    hasOpenPromise: false,
    hasHardship: false,
    messages: [],
    sendFrom: "09:00:00",
    sendTo: "19:00:00",
  };

  assert.deepEqual(computeAllowedActions({ ...base, status: "PAID" }, SIM_NOW).actions, ["WAIT"]);
  assert.deepEqual(
    computeAllowedActions({ ...base, status: "ESCALATED" }, SIM_NOW).actions,
    ["WAIT"]
  );
  assert.deepEqual(
    computeAllowedActions({ ...base, dueDate: "2026-12-26" }, SIM_NOW).actions,
    ["WAIT"]
  );
  assert.deepEqual(
    computeAllowedActions({ ...base, hasOpenPromise: true }, SIM_NOW).actions,
    ["WAIT"]
  );
  assert.deepEqual(
    computeAllowedActions(
      {
        ...base,
        messages: [
          { direction: "OUTBOUND", status: "SENT", created_at: "2026-12-24T12:00:00+05:30" },
        ],
      },
      SIM_NOW
    ).actions,
    ["WAIT"]
  );
  assert.deepEqual(
    computeAllowedActions(base, "2026-12-26T20:00:00+05:30").actions,
    ["WAIT"]
  );
});

test("4 unanswered reminders blocks reminders and unlocks ESCALATE", () => {
  const messages = [
    { direction: "OUTBOUND", status: "SENT", created_at: "2026-12-01T10:00:00+05:30" },
    { direction: "OUTBOUND", status: "SENT", created_at: "2026-12-05T10:00:00+05:30" },
    { direction: "OUTBOUND", status: "SENT", created_at: "2026-12-09T10:00:00+05:30" },
    { direction: "OUTBOUND", status: "SENT", created_at: "2026-12-13T10:00:00+05:30" },
  ];
  const res = computeAllowedActions(
    {
      status: "CONTACTED",
      dueDate: "2026-11-20",
      brokenPromises: 0,
      hasOpenPromise: false,
      hasHardship: false,
      messages,
      sendFrom: "09:00:00",
      sendTo: "19:00:00",
    },
    SIM_NOW
  );
  assert.deepEqual(res.actions, ["WAIT", "ESCALATE"]);
});

test("overdue > 7 days with 2 broken promises allows firm, instalment, and escalate", () => {
  const res = computeAllowedActions(
    {
      status: "BROKEN_PROMISE",
      dueDate: "2026-12-01",
      brokenPromises: 2,
      hasOpenPromise: false,
      hasHardship: false,
      messages: [],
      sendFrom: "09:00:00",
      sendTo: "19:00:00",
    },
    SIM_NOW
  );
  assert.deepEqual(res.actions, ["WAIT", "REMIND_FIRM", "OFFER_INSTALMENT", "ESCALATE"]);
});

test("overdue 1-7 days with no broken promise allows WAIT and REMIND_GENTLE only", () => {
  const res = computeAllowedActions(
    {
      status: "NEW",
      dueDate: "2026-12-22",
      brokenPromises: 0,
      hasOpenPromise: false,
      hasHardship: false,
      messages: [],
      sendFrom: "09:00:00",
      sendTo: "19:00:00",
    },
    SIM_NOW
  );
  assert.deepEqual(res.actions, ["WAIT", "REMIND_GENTLE"]);
});
