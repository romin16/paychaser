import assert from "node:assert/strict";
import test from "node:test";
import {
  isValidCalendarDate,
  parseAndValidateInvoicesCsv,
  parseRupeesToPaise,
} from "../src/lib/csv.ts";

test("parseRupeesToPaise avoids floating-point drift", () => {
  assert.equal(parseRupeesToPaise("19.99"), 1999);
  assert.equal(parseRupeesToPaise("45000"), 4500000);
  assert.equal(parseRupeesToPaise("45,000.5"), 4500050);
  assert.equal(parseRupeesToPaise("0"), null);
  assert.equal(parseRupeesToPaise("-10"), null);
  assert.equal(parseRupeesToPaise("10.123"), null);
});

test("isValidCalendarDate rejects impossible calendar dates", () => {
  assert.equal(isValidCalendarDate("2026-12-26"), true);
  assert.equal(isValidCalendarDate("2026-02-28"), true);
  assert.equal(isValidCalendarDate("2026-02-30"), false);
  assert.equal(isValidCalendarDate("2026-13-01"), false);
  assert.equal(isValidCalendarDate("26-12-2026"), false);
});

test("parseAndValidateInvoicesCsv parses valid rows including quoted commas and mixed-case language", () => {
  const csv = [
    "client_name,phone,language,invoice_number,amount_rupees,due_date,past_invoices,past_late",
    '"Rao, Mehta & Co",+91 90000 00101,Hinglish,INV-301,19.99,2026-12-16,4,1',
    "Aarav Studio,+91 90000 00102,EN,INV-302,12500.50,2026-12-29,0,0",
  ].join("\n");

  const result = parseAndValidateInvoicesCsv(csv);
  assert.equal(result.headerError, null);
  assert.equal(result.totalRows, 2);
  assert.equal(result.rejectedRows.length, 0);
  assert.equal(result.validRows[0].clientName, "Rao, Mehta & Co");
  assert.equal(result.validRows[0].language, "hinglish");
  assert.equal(result.validRows[0].amountPaise, 1999);
  assert.equal(result.validRows[1].amountPaise, 1250050);
});

test("parseAndValidateInvoicesCsv rejects invalid rows and duplicate invoice numbers with reasons", () => {
  const csv = [
    "client_name,phone,language,invoice_number,amount_rupees,due_date,past_invoices,past_late",
    "Good Co,+91 90000 00001,en,INV-401,5000,2026-12-10,2,1",
    "Dup Co,+91 90000 00002,hi,INV-401,5000,2026-12-10,2,1",
    "Bad Lang,+91 90000 00003,french,INV-402,5000,2026-12-10,2,1",
    "Bad Math,+91 90000 00004,mr,INV-403,-50,2026-02-30,2,5",
  ].join("\n");

  const result = parseAndValidateInvoicesCsv(csv);
  assert.equal(result.validRows.length, 1);
  assert.equal(result.rejectedRows.length, 3);
  assert.match(result.rejectedRows[0].reasons[0], /Duplicate/i);
  assert.match(result.rejectedRows[1].reasons[0], /language/i);
  assert.equal(result.rejectedRows[2].reasons.length, 3);
});

test("parseAndValidateInvoicesCsv reports missing required headers", () => {
  const result = parseAndValidateInvoicesCsv("client_name,phone\nA,+919000000001");
  assert.match(result.headerError ?? "", /Missing required CSV column/);
});
