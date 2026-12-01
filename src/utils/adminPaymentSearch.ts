import { format, isValid } from "date-fns";
import { parseDisplayDate } from "./dateFormat.ts";

type DateRange = { from: string; to: string };

export function paymentSearchDate(year: string, month: string, day: string) {
  const date = `${year.trim()}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && parseDisplayDate(date) ? date : null;
}

export function matchesPaymentDate(
  payment: { payment_date: string | null; approved_at: string | null },
  status: "pending" | "approved",
  range: DateRange | null,
) {
  if (!range) return true;
  let date = payment.payment_date;
  if (status === "approved") {
    const approvedAt = new Date(payment.approved_at ?? NaN);
    date = isValid(approvedAt) ? format(approvedAt, "yyyy-MM-dd") : null;
  }
  return date !== null && date >= range.from && date <= range.to;
}

export function matchesPaymentReference(
  payment: { reference_number: string | null; booking: { reference?: string | null } | null },
  reference: string,
  transactionCode: string,
) {
  const searchReference = reference.trim().toLowerCase();
  const searchCode = transactionCode.trim().toLowerCase();
  const paymentReference = (payment.reference_number || "").toLowerCase();
  const bookingReference = (payment.booking?.reference || "").toLowerCase();
  return (bookingReference.includes(searchReference) || paymentReference.includes(searchReference)) &&
    paymentReference.includes(searchCode);
}
