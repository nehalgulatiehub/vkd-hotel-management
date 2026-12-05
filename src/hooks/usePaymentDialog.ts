import { paymentBalance } from "@/utils/paymentBalance";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { isOwnHotelPayment, SERVICE_PAYMENT_TYPES } from "@/utils/paymentCategories";

interface ServiceInfo {
  type: 'safari' | 'hotel' | 'vehicle' | 'volvo_dm' | 'volvo_md' | 'visa' | 'cruise';
  id: string;
}

export const PAYMENT_LABELS = {
  booking: "Booking Advance Payment",
  safari: "Safari Payment",
  delhi_manali: "D-M Volvo Payment",
  manali_delhi: "M-D Volvo Payment",
  another_hotel: "Another Hotel Payment",
  vehicle: "Vehicle Payment",
  visa: "Visa Payment",
  cruise: "Cruise Payment",
  final: "Final Payment",
  other: "Other",
} as const;

type PaymentType = keyof typeof PAYMENT_LABELS;
type PaymentTotals = { total: number; paid: number; due: number };
export type PaymentTypeOption = { value: PaymentType; label: string; totals?: PaymentTotals };

const SERVICE_TYPES: Record<ServiceInfo["type"], PaymentType> = {
  hotel: "another_hotel",
  safari: "safari",
  vehicle: "vehicle",
  volvo_dm: "delhi_manali",
  volvo_md: "manali_delhi",
  visa: "visa",
  cruise: "cruise",
};

const paymentOption = (value: PaymentType, totals?: PaymentTotals): PaymentTypeOption =>
  ({ value, label: PAYMENT_LABELS[value], totals });

export function usePaymentDialog(onPaymentSuccess?: () => void | Promise<void>) {
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [showViewPaymentDialog, setShowViewPaymentDialog] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState<any>(null);
  const [paymentTypeOptions, setPaymentTypeOptions] = useState<PaymentTypeOption[]>([]);
  const paymentOptionsRequest = useRef(0);
  const [bookingPayments, setBookingPayments] = useState<any[]>([]);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMode, setPaymentMode] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentCityId, setPaymentCityId] = useState("");
  const [cities, setCities] = useState<{ id: string; name: string }[]>([]);
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const submittingPayment = useRef(false);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("cities").select("id, name").order("name");
      setCities(data || []);
    })();
  }, []);

  const fetchBookingPayments = async (bookingId: string) => {
    const { data } = await supabase
      .from("payments")
      .select("id, amount, payment_date, payment_mode, reference_number, notes, approval_status, cities(name)")
      .eq("booking_id", bookingId)
      .order("payment_date", { ascending: false });
    setBookingPayments(data || []);
  };

  const fetchPaymentTypeOptions = async (bookingId: string, defaultType: PaymentType) => {
    const request = ++paymentOptionsRequest.current;
    const { data, error } = await supabase
      .from("bookings")
      .select(`
        include_booking, total_amount,
        hotel_bookings(own_hotel_id, hotel_id, total_amount),
        safari_bookings(total_amount), vehicle_bookings(total_amount),
        volvo_bookings(route, total_amount), visa_bookings(total_amount), cruise_bookings(total_amount),
        payments(amount, payment_type)
      `)
      .eq("id", bookingId)
      .maybeSingle();
    if (request !== paymentOptionsRequest.current) return;
    if (error || !data) {
      if (error) console.error("Could not load booking payment types:", error);
      return;
    }

    const ownHotels = data.hotel_bookings.filter(row => row.own_hotel_id);
    const routes = data.volvo_bookings;
    const routeKey = (route: string | null) => (route || "").toLowerCase().replace(/[^a-z]/g, "");
    const services = [
      { type: "safari", rows: data.safari_bookings, aliases: SERVICE_PAYMENT_TYPES.safari },
      { type: "delhi_manali", rows: routes.filter(row => routeKey(row.route) === "delhimanali"), aliases: SERVICE_PAYMENT_TYPES.delhiManali },
      { type: "manali_delhi", rows: routes.filter(row => routeKey(row.route) === "manalidelhi"), aliases: SERVICE_PAYMENT_TYPES.manaliDelhi },
      { type: "another_hotel", rows: data.hotel_bookings.filter(row => row.hotel_id && !row.own_hotel_id), aliases: SERVICE_PAYMENT_TYPES.anotherHotel },
      { type: "vehicle", rows: data.vehicle_bookings, aliases: SERVICE_PAYMENT_TYPES.vehicle },
      { type: "visa", rows: data.visa_bookings, aliases: SERVICE_PAYMENT_TYPES.visa },
      { type: "cruise", rows: data.cruise_bookings, aliases: SERVICE_PAYMENT_TYPES.cruise },
    ] as const;
    const options: PaymentTypeOption[] = [];
    const totalFor = (rows: { total_amount: number | null }[]) =>
      rows.reduce((total, row) => total + Number(row.total_amount || 0), 0);
    const totalsFor = (total: number, matches: (type: string | null) => boolean): PaymentTotals => {
      const paid = data.payments.reduce((sum, row) => matches(row.payment_type) ? sum + Number(row.amount || 0) : sum, 0);
      return { total, paid, due: paymentBalance(total, paid) };
    };
    const bookingTotals = ownHotels.length || data.include_booking || defaultType === "booking"
      ? totalsFor(ownHotels.length ? totalFor(ownHotels) : Number(data.total_amount || 0) - services.reduce((sum, service) => sum + totalFor(service.rows), 0), isOwnHotelPayment)
      : null;
    if (bookingTotals) options.push(paymentOption("booking", bookingTotals));
    for (const service of services) {
      if (!service.rows.length) continue;
      const aliases: readonly string[] = service.aliases;
      options.push(paymentOption(service.type, totalsFor(totalFor(service.rows), type => aliases.includes(type?.toLowerCase() || ""))));
    }
    if (bookingTotals) options.push(paymentOption("final", bookingTotals), paymentOption("other", bookingTotals));

    const defaultOption = options.find(option => option.value === defaultType) ?? paymentOption(defaultType);
    setPaymentTypeOptions([defaultOption, ...options.filter(option => option.value !== defaultType)]);
  };

  const handleViewPayment = async (booking: any, _serviceInfo?: ServiceInfo) => {
    setSelectedBooking(booking);
    setBookingPayments([]);
    setShowViewPaymentDialog(true);
    await fetchBookingPayments(booking.id);
  };

  const handleAddPayment = (booking: any, serviceInfo?: ServiceInfo) => {
    const defaultType = serviceInfo ? SERVICE_TYPES[serviceInfo.type] : "booking";
    setSelectedBooking(booking);
    setPaymentTypeOptions([paymentOption(defaultType)]);
    setPaymentAmount("");
    setPaymentMode("");
    setPaymentReference("");
    setPaymentCityId("");
    setShowPaymentDialog(true);
    void fetchPaymentTypeOptions(booking.id, defaultType);
  };


  const submitPayment = async (paymentType: string, otherNote: string): Promise<string | null> => {
    if (submittingPayment.current) return null;
    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) return "Enter a payment amount greater than zero.";
    if (!paymentMode) return "Select a payment mode.";
    if (!selectedBooking?.id) return "Reopen Add Payment from the booking and try again.";
    if (!paymentTypeOptions.some(option => option.value === paymentType)) return "Select a payment type for this booking.";
    if (paymentType === "other" && !otherNote.trim()) return "Enter the other payment description.";

    submittingPayment.current = true;
    setIsSubmittingPayment(true);

    try {
      const { error: paymentError } = await supabase
        .from("payments")
        .insert({
          booking_id: selectedBooking.id,
          amount: amount,
          payment_mode: paymentMode,
          reference_number: paymentReference.trim() || null,
          city_id: paymentCityId || null,
          payment_date: new Date().toISOString().split('T')[0],
          payment_type: paymentType,
          ...(paymentType === "other" ? { notes: otherNote.trim() } : {}),
          approval_status: "pending"
        });

      if (paymentError) {
        console.error("Payment insert failed:", paymentError);
        if (paymentError.code === "42501") return "Your account does not have permission to add this payment.";
        if (paymentError.code === "23503") return "The booking or payment city is no longer available. Reopen the form and check the details.";
        return "Couldn’t confirm the payment was saved. Check View Payment before trying again.";
      }

      // The insert trigger updates booking and service balances in the same transaction.
      toast.success("Payment added successfully (pending approval)");
      setShowPaymentDialog(false);
      void Promise.resolve().then(onPaymentSuccess).catch(error => {
        console.error("Could not refresh balances after adding payment:", error);
        toast.error("Payment was saved. Refresh the list to see the updated balance.");
      });
      return null;
    } catch (error) {
      console.error("Payment error:", error);
      return "Couldn’t confirm the payment was saved. Check View Payment before trying again.";
    } finally {
      submittingPayment.current = false;
      setIsSubmittingPayment(false);
    }
  };

  return {
    showPaymentDialog,
    setShowPaymentDialog,
    showViewPaymentDialog,
    setShowViewPaymentDialog,
    selectedBooking,
    paymentTypeOptions,
    bookingPayments,
    paymentAmount,
    setPaymentAmount,
    paymentMode,
    setPaymentMode,
    paymentReference,
    setPaymentReference,
    paymentCityId,
    setPaymentCityId,
    cities,
    isSubmittingPayment,
    handleViewPayment,
    handleAddPayment,
    submitPayment,
  };
}
