export const SERVICE_PAYMENT_TYPES = {
  anotherHotel: ["another_hotel", "hotel", "hotel_direct"],
  safari: ["safari", "safari_direct"],
  vehicle: ["vehicle", "another_vehicle", "vehicle_direct"],
  delhiManali: ["delhi_manali", "volvo_dm"],
  manaliDelhi: ["manali_delhi", "volvo_md"],
  visa: ["visa"],
  cruise: ["cruise"],
} as const;

const SERVICE_PAYMENT_TYPE_SET = new Set<string>(
  Object.values(SERVICE_PAYMENT_TYPES).flat(),
);

/** Payments without a service category belong to the own-hotel booking. */
export const isOwnHotelPayment = (paymentType: string | null | undefined) =>
  !SERVICE_PAYMENT_TYPE_SET.has((paymentType || "").toLowerCase());

/** Guest receipts are linked to bookings. The hotel's payout form creates
 * standalone payments against hotel_id. Never infer money direction from the
 * amount or free-text notes (legacy payout notes may even say "received"). */
export function isAnotherHotelPayout(payment: {
  payment_type?: string | null;
  booking_id?: string | null;
  hotel_id?: string | null;
}) {
  return !payment.booking_id && !!payment.hotel_id &&
    (SERVICE_PAYMENT_TYPES.anotherHotel as readonly string[]).includes((payment.payment_type || "").toLowerCase());
}
