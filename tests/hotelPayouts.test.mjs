import test from "node:test";
import assert from "node:assert/strict";
import { isAnotherHotelPayout, SERVICE_PAYMENT_TYPES } from "../src/utils/paymentCategories.ts";

test("Dreamz guest receipt is excluded from hotel payouts while the receipt stays in its service", () => {
  const receipt = { amount: 15225, booking_id: "guest-booking", hotel_id: null, payment_type: "another_hotel", notes: null };
  const payout = { amount: 11500, booking_id: null, hotel_id: "dreamz", payment_type: "hotel_direct", notes: "rs 11500 recd in icici spring" };
  const ledger = [receipt, payout];
  assert.deepEqual(ledger.filter(isAnotherHotelPayout), [payout]);
  assert.equal(ledger.filter(isAnotherHotelPayout).reduce((sum, p) => sum + p.amount, 0), 11500);
  assert.ok(SERVICE_PAYMENT_TYPES.anotherHotel.includes(receipt.payment_type));
  assert.equal(receipt.amount, 15225);
});

test("linked receipts never become payouts even when hotel_id is also populated", () => {
  for (const payment_type of SERVICE_PAYMENT_TYPES.anotherHotel) {
    assert.equal(isAnotherHotelPayout({ payment_type, booking_id: "booking", hotel_id: "hotel" }), false);
    assert.equal(isAnotherHotelPayout({ payment_type, booking_id: null, hotel_id: "hotel" }), true);
  }
});

test("unattributed and unrelated payments do not enter the hotel payout total", () => {
  assert.equal(isAnotherHotelPayout({ payment_type: "hotel_direct", booking_id: null, hotel_id: null }), false);
  assert.equal(isAnotherHotelPayout({ payment_type: "vehicle_direct", booking_id: null, hotel_id: "hotel" }), false);
  assert.equal(isAnotherHotelPayout({}), false);
});
