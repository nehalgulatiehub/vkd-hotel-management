import { paymentBalance } from "@/utils/paymentBalance";
import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { PaymentViewCell } from "@/components/booking/PaymentViewCell";
import { PaymentViewTextSize } from "@/components/booking/PaymentViewTextSize";
import { formatDisplayDate } from "@/utils/dateFormat";
import { paymentModeLabel } from "@/utils/paymentMode";
import { isOwnHotelPayment, SERVICE_PAYMENT_TYPES } from "@/utils/paymentCategories";
import { useAuthContext } from "@/contexts/AuthContext";
import { UserViewPaymentDialog } from "@/components/booking/UserViewPaymentDialog";

interface ServiceSummary {
  type: string;
  customerName: string;
  totalPayment: number;
  totalReceived: number;
  date: string;
  totalDue: number;
}

interface PaymentRecord {
  id: string;
  customer: string;
  payment: number;
  date: string;
  mode: string;
  paymentDetail: string;
  place: string;
  status: string;
}

interface AdminViewPaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bookingId: string | null;
  onPaymentUpdated?: () => void;
}

export function AdminViewPaymentDialog(props: AdminViewPaymentDialogProps) {
  const { user, loading } = useAuthContext();
  if (!loading && user) return <UserViewPaymentDialog {...props} />;
  return <ReadOnlyPaymentDetail {...props} />;
}

function ReadOnlyPaymentDetail({ open, onOpenChange, bookingId }: AdminViewPaymentDialogProps) {
  const [loading, setLoading] = useState(false);
  const [booking, setBooking] = useState<any>(null);
  const [serviceSummaries, setServiceSummaries] = useState<ServiceSummary[]>([]);
  const [paymentsByType, setPaymentsByType] = useState<Record<string, PaymentRecord[]>>({});

  useEffect(() => {
    if (open && bookingId) {
      fetchPaymentData();
    }
  }, [open, bookingId]);

  const fetchPaymentData = async () => {
    if (!bookingId) return;
    setLoading(true);
    
    try {
      // Fetch booking details
      const { data: bookingData } = await supabase
        .from("bookings")
        .select(`
          id, booking_number, customer_name, check_in_date, total_amount, paid_amount, due_amount,
          agents(name)
        `)
        .eq("id", bookingId)
        .single();

      if (!bookingData) return;
      setBooking(bookingData);

      // Fetch all payments for this booking
      const { data: payments } = await supabase
        .from("payments")
        .select("id, amount, payment_mode, payment_date, reference_number, notes, approval_status, payment_type, cities(name)")
        .eq("booking_id", bookingId)
        .order("payment_date", { ascending: false });

      // Fetch service-specific data
      const [safariRes, hotelRes, vehicleRes, volvoDMRes, volvomDRes, visaRes, cruiseRes] = await Promise.all([
        supabase.from("safari_bookings").select("id, booking_id, safari_date, total_amount, paid_amount, due_amount").eq("booking_id", bookingId),
        supabase.from("hotel_bookings").select("id, booking_id, check_in_date, total_amount, paid_amount, due_amount, own_hotel_id, another_hotels(name), own_hotels(name)").eq("booking_id", bookingId),
        supabase.from("vehicle_bookings").select("id, booking_id, pickup_date, total_amount, paid_amount, due_amount, transporters(name)").eq("booking_id", bookingId),
        supabase.from("volvo_bookings").select("id, booking_id, travel_date, total_amount, paid_amount, due_amount, route").eq("booking_id", bookingId).eq("route", "delhi_manali"),
        supabase.from("volvo_bookings").select("id, booking_id, travel_date, total_amount, paid_amount, due_amount, route").eq("booking_id", bookingId).eq("route", "manali_delhi"),
        supabase.from("visa_bookings").select("id, booking_id, visa_date, total_amount").eq("booking_id", bookingId),
        supabase.from("cruise_bookings").select("id, booking_id, cruise_date, total_amount").eq("booking_id", bookingId),
      ]);

      // Group payments by type
      const groupedPayments: Record<string, PaymentRecord[]> = {};
      const summaries: ServiceSummary[] = [];
      const toAmount = (value: unknown) => {
        const amount = Number(value ?? 0);
        return Number.isFinite(amount) ? amount : 0;
      };

      const bookingGrandTotal = toAmount(bookingData.total_amount);

      // Determine hotel context
      const ownHotelData = (hotelRes.data || []).filter((h: any) => h.own_hotel_id || h.own_hotels);
      const hasOwnHotel = ownHotelData.length > 0;
      const anotherHotelData = (hotelRes.data || []).filter((h: any) => h.another_hotels && !h.own_hotel_id && !h.own_hotels);
      const hasAnotherHotel = anotherHotelData.length > 0;
      const hasPaymentType = (payment: any, types: readonly string[]) =>
        types.includes((payment.payment_type || "").toLowerCase());
      const anotherHotelPayments = (payments || []).filter(p => hasPaymentType(p, SERVICE_PAYMENT_TYPES.anotherHotel));
      // When the booking is on an another_hotel (not our own), skip the generic "Booking" row
      // and show only the "Another Hotel" section. Otherwise show the Booking row as usual.
      const showBookingRow = !(hasAnotherHotel && !hasOwnHotel);

      // Payments tagged to a specific service module never belong to the Booking (own hotel) row
      // Module totals (used to derive the own-hotel share of the booking amount)
      const safariTotalAmount = (safariRes.data || []).reduce((s, r: any) => s + toAmount(r.total_amount), 0);
      const dmTotalAmount = (volvoDMRes.data || []).reduce((s, r: any) => s + toAmount(r.total_amount), 0);
      const mdTotalAmount = (volvomDRes.data || []).reduce((s, r: any) => s + toAmount(r.total_amount), 0);
      const vehicleTotalAmount = (vehicleRes.data || []).reduce((s, r: any) => s + toAmount(r.total_amount), 0);
      const anotherHotelTotalAmount = anotherHotelData.reduce((s: number, r: any) => s + toAmount(r.total_amount), 0);
      const visaTotalAmount = (visaRes.data || []).reduce((s, r: any) => s + toAmount(r.total_amount), 0);
      const cruiseTotalAmount = (cruiseRes.data || []).reduce((s, r: any) => s + toAmount(r.total_amount), 0);
      const modulesTotalAmount = safariTotalAmount + dmTotalAmount + mdTotalAmount + vehicleTotalAmount
        + anotherHotelTotalAmount + visaTotalAmount + cruiseTotalAmount;
      const ownHotelTotalAmount = ownHotelData.reduce((s: number, r: any) => s + toAmount(r.total_amount), 0);

      // Helper function to map payments to records
      const mapPaymentsToRecords = (paymentList: any[]) => paymentList.map(p => ({
        id: p.id,
        customer: bookingData.customer_name || "N/A",
        payment: toAmount(p.amount),
        date: p.payment_date || "",
        mode: p.payment_mode || "",
        paymentDetail: p.notes || p.reference_number || "",
        place: p.cities?.name || "",
        status: p.approval_status || "pending"
      }));

      const nonModulePayments = (payments || []).filter(
        p => isOwnHotelPayment(p.payment_type)
      );

      if (showBookingRow) {
        const bookingPayments = nonModulePayments;
        const bookingReceived = bookingPayments.reduce((sum, p) => sum + toAmount(p.amount), 0);
        const bookingTotal = ownHotelTotalAmount > 0
          ? ownHotelTotalAmount
          : Math.max(0, bookingGrandTotal - modulesTotalAmount);
        summaries.push({
          type: "Booking",
          customerName: bookingData.customer_name || "N/A",
          totalPayment: bookingTotal,
          totalReceived: bookingReceived,
          date: bookingData.check_in_date,
          totalDue: paymentBalance(bookingTotal, bookingReceived)
        });
        groupedPayments["Booking"] = mapPaymentsToRecords(bookingPayments);
      }

      // Process Delhi-Manali Volvo payments - show if bookings exist OR payments exist
      const dmPayments = (payments || []).filter(p => hasPaymentType(p, SERVICE_PAYMENT_TYPES.delhiManali));
      const dmBookingTotal = volvoDMRes.data?.reduce((sum, v) => sum + toAmount(v.total_amount), 0) || 0;
      const dmReceived = dmPayments.reduce((sum, p) => sum + toAmount(p.amount), 0);
      if (volvoDMRes.data?.length > 0 || dmPayments.length > 0) {
        summaries.push({
          type: "Delhi - Manali",
          customerName: bookingData.customer_name || "N/A",
          totalPayment: dmBookingTotal,
          totalReceived: dmReceived,
          date: volvoDMRes.data?.[0]?.travel_date || bookingData.check_in_date,
          totalDue: paymentBalance(dmBookingTotal, dmReceived)
        });
        groupedPayments["Delhi - Manali"] = mapPaymentsToRecords(dmPayments);
      }

      // Process Manali-Delhi Volvo payments - show if bookings exist OR payments exist
      const mdPayments = (payments || []).filter(p => hasPaymentType(p, SERVICE_PAYMENT_TYPES.manaliDelhi));
      const mdBookingTotal = volvomDRes.data?.reduce((sum, v) => sum + toAmount(v.total_amount), 0) || 0;
      const mdReceived = mdPayments.reduce((sum, p) => sum + toAmount(p.amount), 0);
      if (volvomDRes.data?.length > 0 || mdPayments.length > 0) {
        summaries.push({
          type: "Manali - Delhi",
          customerName: bookingData.customer_name || "N/A",
          totalPayment: mdBookingTotal,
          totalReceived: mdReceived,
          date: volvomDRes.data?.[0]?.travel_date || bookingData.check_in_date,
          totalDue: paymentBalance(mdBookingTotal, mdReceived)
        });
        groupedPayments["Manali - Delhi"] = mapPaymentsToRecords(mdPayments);
      }

      // Process Safari payments - show if bookings exist OR payments exist
      const safariPayments = (payments || []).filter(p => hasPaymentType(p, SERVICE_PAYMENT_TYPES.safari));
      const safariBookingTotal = safariRes.data?.reduce((sum, s) => sum + toAmount(s.total_amount), 0) || 0;
      const safariReceived = safariPayments.reduce((sum, p) => sum + toAmount(p.amount), 0);
      if (safariRes.data?.length > 0 || safariPayments.length > 0) {
        summaries.push({
          type: "Safari",
          customerName: bookingData.customer_name || "N/A",
          totalPayment: safariBookingTotal,
          totalReceived: safariReceived,
          date: safariRes.data?.[0]?.safari_date || bookingData.check_in_date,
          totalDue: paymentBalance(safariBookingTotal, safariReceived)
        });
        groupedPayments["Safari"] = mapPaymentsToRecords(safariPayments);
      }

      // Another hotel section - if the booking is on another_hotel we show all payments here,
      // otherwise only the payments explicitly tagged as another_hotel.
      const anotherHotelDisplayPayments = (hasAnotherHotel && !hasOwnHotel)
        ? [...nonModulePayments, ...anotherHotelPayments]
        : anotherHotelPayments;
      const anotherHotelTotal = hasAnotherHotel && !hasOwnHotel
        ? (anotherHotelTotalAmount > 0 ? anotherHotelTotalAmount : bookingGrandTotal)
        : anotherHotelTotalAmount;
      const anotherHotelReceived = anotherHotelDisplayPayments.reduce((sum, p) => sum + toAmount(p.amount), 0);
      if (hasAnotherHotel || anotherHotelPayments.length > 0) {
        summaries.push({
          type: "Another Hotel",
          customerName: bookingData.customer_name || "N/A",
          totalPayment: anotherHotelTotal,
          totalReceived: anotherHotelReceived,
          date: anotherHotelData[0]?.check_in_date || bookingData.check_in_date,
          totalDue: paymentBalance(anotherHotelTotal, anotherHotelReceived)
        });
        groupedPayments["Another Hotel"] = mapPaymentsToRecords(anotherHotelDisplayPayments);
      }


      // Process Vehicle payments - show if bookings exist OR payments exist
      const vehiclePayments = (payments || []).filter(p => hasPaymentType(p, SERVICE_PAYMENT_TYPES.vehicle));
      const vehicleBookingTotal = vehicleRes.data?.reduce((sum, v) => sum + toAmount(v.total_amount), 0) || 0;
      const vehicleReceived = vehiclePayments.reduce((sum, p) => sum + toAmount(p.amount), 0);
      if (vehicleRes.data?.length > 0 || vehiclePayments.length > 0) {
        summaries.push({
          type: "Additional Vehicle",
          customerName: bookingData.customer_name || "N/A",
          totalPayment: vehicleBookingTotal,
          totalReceived: vehicleReceived,
          date: vehicleRes.data?.[0]?.pickup_date || bookingData.check_in_date,
          totalDue: paymentBalance(vehicleBookingTotal, vehicleReceived)
        });
        groupedPayments["Additional Vehicle"] = mapPaymentsToRecords(vehiclePayments);
      }

      // Visa
      const visaPayments = (payments || []).filter(p => p.payment_type === "visa");
      const visaReceived = visaPayments.reduce((sum, p) => sum + toAmount(p.amount), 0);
      if ((visaRes.data?.length || 0) > 0 || visaPayments.length > 0) {
        summaries.push({
          type: "Visa",
          customerName: bookingData.customer_name || "N/A",
          totalPayment: visaTotalAmount,
          totalReceived: visaReceived,
          date: (visaRes.data?.[0] as any)?.visa_date || bookingData.check_in_date,
          totalDue: paymentBalance(visaTotalAmount, visaReceived)
        });
        groupedPayments["Visa"] = mapPaymentsToRecords(visaPayments);
      }

      // Cruise
      const cruisePayments = (payments || []).filter(p => p.payment_type === "cruise");
      const cruiseReceived = cruisePayments.reduce((sum, p) => sum + toAmount(p.amount), 0);
      if ((cruiseRes.data?.length || 0) > 0 || cruisePayments.length > 0) {
        summaries.push({
          type: "Cruise",
          customerName: bookingData.customer_name || "N/A",
          totalPayment: cruiseTotalAmount,
          totalReceived: cruiseReceived,
          date: (cruiseRes.data?.[0] as any)?.cruise_date || bookingData.check_in_date,
          totalDue: paymentBalance(cruiseTotalAmount, cruiseReceived)
        });
        groupedPayments["Cruise"] = mapPaymentsToRecords(cruisePayments);
      }

      // Any amount received over the Booking (own hotel) total is adjusted into the
      // other service modules that still have a due amount (safari first, etc.).
      const bookingRow = summaries.find(s => s.type === "Booking");
      if (bookingRow) {
        let extra = bookingRow.totalReceived - bookingRow.totalPayment;
        if (extra > 0) {
          bookingRow.totalReceived = bookingRow.totalPayment;
          bookingRow.totalDue = 0;
          for (const s of summaries) {
            if (s.type === "Booking" || extra <= 0) continue;
            const need = Math.max(0, s.totalPayment - s.totalReceived);
            if (need <= 0) continue;
            const take = Math.min(need, extra);
            s.totalReceived += take;
            s.totalDue = paymentBalance(s.totalPayment, s.totalReceived);
            extra -= take;
          }
          if (extra > 0) {
            bookingRow.totalReceived += extra;
            bookingRow.totalDue = paymentBalance(bookingRow.totalPayment, bookingRow.totalReceived);
          }
        }
      }

      setServiceSummaries(summaries);
      setPaymentsByType(groupedPayments);
    } catch (error) {
      console.error("Error fetching payment data:", error);
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (amount: number) => `Rs. ${amount.toLocaleString("en-IN")}/-`;
  const formatDate = (dateStr: string) => {
    return formatDisplayDate(dateStr, "N/A");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="payment-view-dialog max-w-5xl max-h-[90vh] p-0">
        <DialogHeader className="p-4 border-b" style={{ backgroundColor: "#b44a50" }}>
          <DialogTitle className="text-white flex items-center gap-2">
            📋 View Payment
          </DialogTitle>
        </DialogHeader>
        
        <PaymentViewTextSize className="md:max-h-[calc(90vh-80px)] md:overflow-y-auto">
          <div className="p-4 space-y-6">
            {loading ? (
              <div className="text-center py-8 text-muted-foreground">Loading payment details...</div>
            ) : (
              <>
                {/* Summary Table */}
                <div className="border rounded-md overflow-hidden">
                  <Table role="table" className="payment-view-table mobile-no-zoom">
                    <TableHeader>
                      <TableRow role="row" className="bg-muted/50">
                        <TableHead className="font-semibold border-r"></TableHead>
                        <TableHead className="font-semibold border-r text-center">Customer Name</TableHead>
                        <TableHead className="font-semibold border-r text-center">Total Payment</TableHead>
                        <TableHead className="font-semibold border-r text-center">Total Recieved Payment</TableHead>
                        <TableHead className="font-semibold border-r text-center">Date</TableHead>
                        <TableHead className="font-semibold border-r text-center">Total Due Payment</TableHead>
                        <TableHead className="font-semibold text-center">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody role="rowgroup">
                      {serviceSummaries.length === 0 ? (
                        <TableRow role="row">
                          <PaymentViewCell colSpan={7} className="text-center text-muted-foreground">
                            No payment records found
                          </PaymentViewCell>
                        </TableRow>
                      ) : (
                        serviceSummaries.map((summary, index) => (
                          <TableRow role="row" key={index} className="border-b">
                            <PaymentViewCell className="font-semibold border-r">{summary.type}</PaymentViewCell>
                            <PaymentViewCell label="Customer" className="border-r text-center">{summary.customerName}</PaymentViewCell>
                            <PaymentViewCell label="Total payment" className="border-r text-center">{formatCurrency(summary.totalPayment)}</PaymentViewCell>
                            <PaymentViewCell label="Received" className="border-r text-center">{formatCurrency(summary.totalReceived)}</PaymentViewCell>
                            <PaymentViewCell label="Date" className="border-r text-center">{formatDate(summary.date)}</PaymentViewCell>
                            <PaymentViewCell label="Due" className="border-r text-center">{formatCurrency(summary.totalDue)}</PaymentViewCell>
                            <PaymentViewCell className="text-center">
                              <Button 
                                variant="link" 
                                size="sm" 
                                className="h-auto p-0 text-blue-600 hover:text-blue-800"
                                onClick={() => {
                                  const element = document.getElementById(`section-${summary.type.replace(/\s+/g, '-')}`);
                                  element?.scrollIntoView({ behavior: 'smooth' });
                                }}
                              >
                                View Details
                              </Button>
                            </PaymentViewCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>

                {/* Payment Details Tables - Show ALL sections */}
                {serviceSummaries.map((summary) => {
                  const payments = paymentsByType[summary.type] || [];
                  
                  return (
                    <div key={summary.type} id={`section-${summary.type.replace(/\s+/g, '-')}`} className="border rounded-md overflow-hidden">
                      <div className="px-4 py-2 font-semibold border-b bg-muted/30">
                        {summary.type}
                      </div>
                      {payments.length === 0 ? (
                        <div className="p-4 text-center text-red-500">
                          There is no any recieved payment.
                        </div>
                      ) : (
                        <Table role="table" className="payment-view-table mobile-no-zoom">
                          <TableHeader>
                            <TableRow role="row" className="bg-muted/50">
                              <TableHead className="font-semibold border-r text-center">S.No.</TableHead>
                              <TableHead className="font-semibold border-r text-center">Customer</TableHead>
                              <TableHead className="font-semibold border-r text-center">Payment</TableHead>
                              <TableHead className="font-semibold border-r text-center">Date</TableHead>
                              <TableHead className="font-semibold border-r text-center">Mode</TableHead>
                              <TableHead className="font-semibold border-r text-center">Payment Detail</TableHead>
                              <TableHead className="font-semibold border-r text-center">Place</TableHead>
                              <TableHead className="font-semibold text-center">Status</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody role="rowgroup">
                            {payments.map((payment, idx) => (
                              <TableRow role="row" key={payment.id} className="border-b">
                                <PaymentViewCell label="Payment no." className="border-r text-center">{idx + 1}</PaymentViewCell>
                                <PaymentViewCell label="Customer" className="border-r">{payment.customer}</PaymentViewCell>
                                <PaymentViewCell label="Payment" className="border-r text-center">{formatCurrency(payment.payment)}</PaymentViewCell>
                                <PaymentViewCell label="Date" className="border-r text-center">{formatDate(payment.date)}</PaymentViewCell>
                                <PaymentViewCell label="Mode" className="border-r text-center">{paymentModeLabel(payment.mode)}</PaymentViewCell>
                                <PaymentViewCell label="Payment detail" className="payment-view-note border-r max-w-[200px]" title={payment.paymentDetail}>
                                  {payment.paymentDetail || "-"}
                                </PaymentViewCell>
                                <PaymentViewCell label="Place" className="border-r text-center">{payment.place || "-"}</PaymentViewCell>
                                <PaymentViewCell label="Status" className="text-center">
                                  <span className={payment.status === "approved" ? "text-green-600" : "text-orange-600"}>
                                    {payment.status === "approved" ? "Approved" : "Pending"}
                                  </span>
                                </PaymentViewCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </PaymentViewTextSize>
      </DialogContent>
    </Dialog>
  );
}
