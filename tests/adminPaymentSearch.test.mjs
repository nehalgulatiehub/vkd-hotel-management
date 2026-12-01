import test from "node:test";
import assert from "node:assert/strict";
import { matchesPaymentDate, matchesPaymentReference, paymentSearchDate } from "../src/utils/adminPaymentSearch.ts";

test("pending same-day search matches the recorded payment date in any timezone", () => {
  const date = paymentSearchDate("2026", "11", "30");
  const range = { from: date, to: date };
  assert.equal(matchesPaymentDate({ payment_date: "2026-11-30", approved_at: null }, "pending", range), true);
  assert.equal(matchesPaymentDate({ payment_date: "2026-11-29", approved_at: null }, "pending", range), false);
  assert.equal(matchesPaymentDate({ payment_date: null, approved_at: null }, "pending", range), false);
  assert.equal(paymentSearchDate("2026", "2", "30"), null);
  assert.equal(paymentSearchDate("20x6", "11", "30"), null);
});

test("approved search uses the displayed approval day including the end of the day", () => {
  const approval = new Date(2026, 11, 1, 23, 59, 59, 999).toISOString();
  const range = { from: "2026-09-01", to: "2026-12-01" };
  assert.equal(matchesPaymentDate({ payment_date: "2026-08-31", approved_at: approval }, "approved", range), true);
  assert.equal(matchesPaymentDate({ payment_date: "2026-08-31", approved_at: approval }, "pending", range), false);
});

test("Reference matches booking and payment references while NFT Code matches the payment code", () => {
  const payment = { booking: { reference: "VKD-Partner" }, reference_number: "TXN-0087" };
  assert.equal(matchesPaymentReference(payment, " vkd ", ""), true);
  assert.equal(matchesPaymentReference(payment, " TXN ", "0087"), true);
  assert.equal(matchesPaymentReference(payment, "vkd", "partner"), false);
  assert.equal(matchesPaymentReference({ booking: null, reference_number: null }, " ", ""), true);
});
