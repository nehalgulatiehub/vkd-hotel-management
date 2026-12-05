import { paymentBalance } from "@/utils/paymentBalance";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface ServiceInfo {
  type: 'safari' | 'hotel' | 'vehicle' | 'volvo_dm' | 'volvo_md' | 'visa' | 'cruise';
  id: string;
}

const SERVICE_TABLES: Record<string, string> = {
  safari: "safari_bookings",
  hotel: "hotel_bookings",
  vehicle: "vehicle_bookings",
  volvo_dm: "volvo_bookings",
  volvo_md: "volvo_bookings",
  visa: "visa_bookings",
  cruise: "cruise_bookings",
};

const SERVICE_LABELS: Record<string, string> = {
  safari: "Safari",
  hotel: "Hotel",
  vehicle: "Vehicle",
  volvo_dm: "D-M Volvo",
  volvo_md: "M-D Volvo",
  visa: "Visa",
  cruise: "Cruise",
};

export function usePaymentDialog(onPaymentSuccess?: () => void | Promise<void>) {
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [showViewPaymentDialog, setShowViewPaymentDialog] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState<any>(null);
  const [selectedService, setSelectedService] = useState<ServiceInfo | null>(null);
  const [serviceTotals, setServiceTotals] = useState<{ label: string; total: number; paid: number; due: number } | null>(null);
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

  // Loads the respective service module's own amount / received / due
  const fetchServiceTotals = async (serviceInfo?: ServiceInfo) => {
    if (!serviceInfo) { setServiceTotals(null); return; }
    const table = SERVICE_TABLES[serviceInfo.type];
    if (!table) { setServiceTotals(null); return; }
    const { data } = await (supabase as any)
      .from(table)
      .select("total_amount, paid_amount, due_amount")
      .eq("id", serviceInfo.id)
      .maybeSingle();
    if (!data) { setServiceTotals(null); return; }
    setServiceTotals({
      label: SERVICE_LABELS[serviceInfo.type] || "",
      total: Number(data.total_amount) || 0,
      paid: Number(data.paid_amount) || 0,
      due: paymentBalance(data.total_amount, data.paid_amount),
    });
  };

  const handleViewPayment = async (booking: any, serviceInfo?: ServiceInfo) => {
    setSelectedBooking(booking);
    setSelectedService(serviceInfo || null);
    setBookingPayments([]);
    setShowViewPaymentDialog(true);
    await fetchBookingPayments(booking.id);
    fetchServiceTotals(serviceInfo);
  };

  const handleAddPayment = (booking: any, serviceInfo?: ServiceInfo) => {
    setSelectedBooking(booking);
    setSelectedService(serviceInfo || null);
    setServiceTotals(null);
    setPaymentAmount("");
    setPaymentMode("");
    setPaymentReference("");
    setPaymentCityId("");
    setShowPaymentDialog(true);
    fetchServiceTotals(serviceInfo);
  };


  const submitPayment = async (): Promise<string | null> => {
    if (submittingPayment.current) return null;
    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) return "Enter a payment amount greater than zero.";
    if (!paymentMode) return "Select a payment mode.";
    if (!selectedBooking?.id) return "Reopen Add Payment from the booking and try again.";

    submittingPayment.current = true;
    setIsSubmittingPayment(true);

    try {
      // Determine payment_type based on selectedService
      let paymentType = "booking";
      if (selectedService) {
        const typeMap: Record<string, string> = {
          'safari': 'safari',
          'hotel': 'another_hotel',
          'vehicle': 'vehicle',
          'volvo_dm': 'delhi_manali',
          'volvo_md': 'manali_delhi',
          'visa': 'visa',
          'cruise': 'cruise'
        };
        paymentType = typeMap[selectedService.type] || "booking";
      }
      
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
    selectedService,
    serviceTotals,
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
