import { paymentBalance } from "@/utils/paymentBalance";
import { CancelBookingButton } from "@/components/booking/CancelBookingButton";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { format } from "date-fns";
import { DetailPageFilters, getDefaultFilters, FilterValues } from "@/components/ui/DetailPageFilters";
import { usePagination } from "@/hooks/usePagination";
import { TablePagination } from "@/components/ui/TablePagination";
import { usePaymentDialog } from "@/hooks/usePaymentDialog";
import { PaymentDialogs } from "@/components/payment/PaymentDialogs";
import { BookingDetailsDialog } from "@/components/booking/BookingDetailsDialog";
import { BookingReceipt } from "@/components/booking/BookingReceipt";
import { useAuth } from "@/hooks/useAuth";
import { useProfilesMap } from "@/hooks/useProfilesMap";
import { useRoomNames } from "@/hooks/useRoomNames";
import { ZoomableTable } from "@/components/ui/ZoomableTable";
import { LegacyPanelHeader } from "@/components/legacy/LegacyPanelHeader";
import { Button } from "@/components/ui/button";
import { SERVICE_PAYMENT_TYPES } from "@/utils/paymentCategories";
import { formatDisplayDate } from "@/utils/dateFormat";
import { retryRead } from "@/integrations/supabase/retryRead";

const MAROON_LIGHT = "#D6A7A1";
const thStyle: React.CSSProperties = { padding: "2px 6px", textAlign: "left", fontWeight: "normal", fontSize: 13, color: "#000", backgroundColor: MAROON_LIGHT };
const tdStyle: React.CSSProperties = { padding: "2px 6px", fontSize: 13, color: "#7D7D7E", verticalAlign: "top" };
const actionStyle: React.CSSProperties = { color: "#996666", cursor: "pointer", fontSize: 12, fontWeight: "bold", display: "block", background: "none", border: "none", padding: 0, paddingLeft: 4, textAlign: "left", fontFamily: "Arial, Helvetica, sans-serif" };

const toYMD = (val: any): string => {
  if (!val) return "";
  if (typeof val === "string") {
    const match = val.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (match) return `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
  }
  const d = new Date(val);
  if (isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default function HotelDetails() {
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const { profilesMap } = useProfilesMap();
  const [hotelBookings, setHotelBookings] = useState<any[]>([]);
  const { roomName } = useRoomNames();
  const [filters, setFilters] = useState<FilterValues>(getDefaultFilters());
  const [loading, setLoading] = useState(true);
  const paymentDialog = usePaymentDialog(() => fetchHotelBookings());
  const [showDetailsDialog, setShowDetailsDialog] = useState(false);
  const [selectedServiceData, setSelectedServiceData] = useState<any>(null);
  const [selectedBookingData, setSelectedBookingData] = useState<any>(null);
  const [printBookingId, setPrintBookingId] = useState<string | null>(null);

  useEffect(() => { fetchHotelBookings(); }, []);

  const handlePrintBooking = (bookingId: string) => {
    setPrintBookingId(bookingId);
    setTimeout(() => window.print(), 800);
  };


  const fetchHotelBookings = async () => {
    setLoading(true);
    const { data, error } = await retryRead(() => supabase.from("hotel_bookings")
      .select(`*, bookings(id, booking_number, reference, customer_name, email, status, contact_no, booking_type, created_at, notes, agent_id, created_by, total_amount, paid_amount, due_amount, agents(name)), another_hotels:hotel_id(id, name, city_id, cities(name))`)
      .is("own_hotel_id", null)
      .order("check_in_date", { ascending: false, nullsFirst: false }));
    if (error) { toast.error("Failed to load hotel bookings"); setLoading(false); return; }
    const bookingTime = (row: NonNullable<typeof data>[number]) => Date.parse(row.bookings?.created_at || "") || 0;
    const rows = (data || []).sort((a, b) => bookingTime(b) - bookingTime(a));
    const bookingIds = [...new Set(rows.map((r: any) => r.booking_id).filter(Boolean))];
    let paidMap: Record<string, number> = {};
    if (bookingIds.length > 0) {
      const { data: pays } = await supabase
        .from("payments")
        .select("booking_id, amount, payment_type")
        .in("booking_id", bookingIds as string[])
        .in("payment_type", [...SERVICE_PAYMENT_TYPES.anotherHotel]);
      paidMap = (pays || []).reduce((acc: Record<string, number>, p: any) => {
        acc[p.booking_id] = (acc[p.booking_id] || 0) + (Number(p.amount) || 0);
        return acc;
      }, {});
    }
    setHotelBookings(rows.map((r: any) => {
      const paid = paidMap[r.booking_id] ?? (Number(r.paid_amount) || 0);
      return { ...r, paid_amount: paid };
    }));
    setLoading(false);
  };


  const handleViewDetails = (booking: any) => { setSelectedBookingData(booking.bookings); setSelectedServiceData(booking); setShowDetailsDialog(true); };

  const filteredBookings = hotelBookings.filter(booking => {
    if (!booking.bookings || booking.bookings.status === "cancelled") return false;
    if (filters.searchWithDate) {
      const now = new Date();
      const defY = String(now.getFullYear());
      const defM = String(now.getMonth() + 1).padStart(2, "0");
      const defD = String(now.getDate()).padStart(2, "0");
      const fromStr = `${filters.fromYear || defY}-${String(filters.fromMonth || defM).padStart(2, "0")}-${String(filters.fromDay || defD).padStart(2, "0")}`;
      const toStr = `${filters.toYear || defY}-${String(filters.toMonth || defM).padStart(2, "0")}-${String(filters.toDay || defD).padStart(2, "0")}`;
      const bDate = toYMD(booking.check_in_date) || toYMD(booking.bookings?.created_at);
      if (!bDate || bDate < fromStr || bDate > toStr) return false;
    }
    if (filters.type && (booking.bookings?.booking_type || "direct") !== filters.type) return false;
    if (filters.customer && !booking.bookings?.customer_name?.toLowerCase().includes(filters.customer.toLowerCase())) return false;
    if (filters.hotelId && booking.hotel_id !== filters.hotelId) return false;
    if (filters.cityId && booking.another_hotels?.city_id !== filters.cityId) return false;
    const reference = filters.reference?.trim().toLowerCase();
    if (reference && ![booking.bookings.booking_number, booking.bookings.reference, booking.bookings.notes]
      .some(value => value?.toLowerCase().includes(reference))) return false;
    if (filters.contact && !booking.bookings?.contact_no?.toLowerCase().includes(filters.contact.toLowerCase())) return false;
    if (filters.email && !booking.bookings?.email?.toLowerCase().includes(filters.email.toLowerCase())) return false;
    if (filters.user && booking.bookings?.created_by !== filters.user) return false;
    return true;
  });

  const { paginatedItems, currentPage, totalPages, goToPage, resetPage, totalItems, startIndex, endIndex } = usePagination(filteredBookings);

  useEffect(() => {
    resetPage();
  }, [filters]);
  const totalBookingPrice = filteredBookings.reduce((s, b) => s + (b.room_rate || 0), 0);
  const totalSellingPrice = filteredBookings.reduce((s, b) => s + (b.total_amount || 0), 0);
  const netProfit = totalSellingPrice - totalBookingPrice;
  const totalReceivedPayment = filteredBookings.reduce((s, b) => s + (b.paid_amount || 0), 0);
  const totalDuePayment = filteredBookings.reduce((s, b) => s + paymentBalance(b.total_amount, b.paid_amount), 0);

  return (
    <div style={{ padding: 12, fontFamily: "Arial, Helvetica, sans-serif", fontSize: 11 }}>
      <LegacyPanelHeader
        title="View Another Hotel Detail"
        className="mb-2"
        right={
          <Button
            variant="link"
            className="text-white p-0 h-auto text-sm hover:text-white/80"
            onClick={() => { setFilters(getDefaultFilters()); fetchHotelBookings(); }}
          >
            View All Records
          </Button>
        }
      />

      <DetailPageFilters options={{ showType: true, showAgent: true, showUser: true, showCustomer: true, showReference: true, showHotel: true, showCity: true }} filters={filters} onFilterChange={setFilters} onSearch={() => { resetPage(); void fetchHotelBookings(); }} />

      <ZoomableTable style={{ border: "1px solid #ccc", borderTop: "none" }}>
        {loading ? <div style={{ textAlign: "center", padding: 32, color: "#999" }}>Loading...</div> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, fontFamily: "Arial, Helvetica, sans-serif" }}>
            <thead><tr style={{ backgroundColor: MAROON_LIGHT, color: "#000", fontWeight: "normal" }}>
              <th style={thStyle}>S.No.</th><th style={thStyle}>Type</th><th style={thStyle}>User</th><th style={thStyle}>Customer Details</th><th style={thStyle}>Hotel Detail</th><th style={thStyle}>Date</th><th style={thStyle}>Actions</th>
            </tr></thead>
            <tbody>
              {paginatedItems.length === 0 ? (
                <tr><td colSpan={7} style={{ ...tdStyle, textAlign: "center", padding: 20, color: "#999" }}>No hotel bookings found</td></tr>
              ) : paginatedItems.map((booking, idx) => (
                <tr key={booking.id}>
                  <td style={tdStyle}>{startIndex + idx}</td>
                  <td style={tdStyle}>{booking.bookings?.booking_type === "agent" ? <><div>Agent</div><div style={{ fontSize: 10 }}>{booking.bookings?.agents?.name || ""}</div></> : "Direct"}</td>
                  <td style={tdStyle}>{booking.bookings?.created_by ? (profilesMap[booking.bookings.created_by] || "User") : "-"}</td>
                  <td style={tdStyle}><div style={{ fontWeight: "bold" }}>{booking.bookings?.customer_name || "-"}</div><div style={{ fontSize: 10 }}>{booking.bookings?.booking_number}</div><div style={{ fontSize: 10 }}>Contact No.: {booking.bookings?.contact_no || ""}</div></td>
                  <td style={tdStyle}>
                    <div><strong>Hotel Name :</strong> {booking.another_hotels?.name || (booking.hotel_id ? "-" : "Hotel not selected")}</div>
                    <div><strong>City :</strong> <span style={{ color: "#c00", fontWeight: "bold" }}>{booking.another_hotels?.cities?.name?.toUpperCase() || "-"}</span></div>
                    <div><strong>No of Rooms :</strong> {booking.number_of_rooms || 0}</div>
                    <div><strong>Room Type :</strong> {roomName(booking.room_type)}</div>
                    <div><strong>Booking Price :</strong> Rs. {(booking.room_rate || 0).toLocaleString('en-IN')} /-</div>
                    <div><strong>Selling Price :</strong> Rs. {(booking.total_amount || 0).toLocaleString('en-IN')} /-</div>
                    <div><strong>Total Received Payment :</strong> Rs. {(booking.paid_amount || 0).toLocaleString('en-IN')} /-</div>
                    <div><strong>Due Payment :</strong> Rs. {paymentBalance(booking.total_amount, booking.paid_amount).toLocaleString('en-IN')} /-</div>
                  </td>
                  <td style={tdStyle}>
                    <div><strong>Booking Date :</strong> {booking.bookings?.created_at ? format(new Date(booking.bookings.created_at), "dd/MM/yyyy") : "-"}</div>
                    <div><strong>Booking From</strong></div><div>:{formatDisplayDate(booking.check_in_date)}</div>
                    <div><strong>Booking To</strong></div><div>:{formatDisplayDate(booking.check_out_date)}</div>
                    <div><strong>Note :</strong> {booking.bookings?.notes || ""}</div>
                  </td>
                  <td style={tdStyle}>
                    {(() => {
                      const b = booking.bookings;
                      const isOwner = !!b && (b.created_by === user?.id || isAdmin());
                      const actions: { label: string; fn: () => void }[] = [
                        { label: "View Details", fn: () => handleViewDetails(booking) },
                      ];
                      if (isOwner) {
                        actions.push(
                          { label: "Print Booking", fn: () => handlePrintBooking(b.id) },
                          { label: "Edit Booking", fn: () => navigate(`/bookings?edit=${b.id}`) },
                          { label: "Add Payment", fn: () => paymentDialog.handleAddPayment(b, { type: "hotel", id: booking.id }) },
                        );
                      }
                      if (b?.id) actions.push({ label: "View Payment", fn: () => paymentDialog.handleViewPayment(b, { type: "hotel", id: booking.id }) });
                      actions.push(
                        { label: "Refund Payment", fn: () => b && navigate(`/refunds?id=${b.id}`) },
                        { label: "View Refund Payment", fn: () => b && paymentDialog.handleViewPayment(b) },
                      );
                      return actions.map((a, i) => (
                        <button key={i} style={actionStyle} onMouseEnter={e => e.currentTarget.style.textDecoration = "underline"} onMouseLeave={e => e.currentTarget.style.textDecoration = "none"} onClick={a.fn}>{a.label}</button>
                      ));
                    })()}
                    <CancelBookingButton booking={booking.bookings} onCancelled={fetchHotelBookings} style={actionStyle} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </ZoomableTable>

      {/* Summary Footer */}
      <div style={{ padding: "8px 10px", border: "1px solid #ccc", borderTop: "none", backgroundColor: "#fff", fontSize: 11 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 32px" }}>
          <span><strong>Total Booking Price :</strong> Rs. {totalBookingPrice.toLocaleString("en-IN")} /-</span>
          <span><strong>Total Selling Price :</strong> Rs. {totalSellingPrice.toLocaleString("en-IN")} /-</span>
          <span><strong>Net Profit :</strong> Rs. {netProfit.toLocaleString("en-IN")} /-</span>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 32px", marginTop: 2 }}>
          <span><strong>Total Received Payment :</strong> Rs. {totalReceivedPayment.toLocaleString("en-IN")} /-</span>
          <span><strong>Net Balance :</strong> Rs. {totalDuePayment.toLocaleString("en-IN")} /-</span>
        </div>
      </div>



      <TablePagination currentPage={currentPage} totalPages={totalPages} onPageChange={goToPage} totalItems={totalItems} startIndex={startIndex} endIndex={endIndex} />

      <BookingDetailsDialog open={showDetailsDialog} onOpenChange={setShowDetailsDialog} booking={selectedBookingData} serviceType="hotel" serviceData={selectedServiceData} />
      <PaymentDialogs showViewPaymentDialog={paymentDialog.showViewPaymentDialog} setShowViewPaymentDialog={paymentDialog.setShowViewPaymentDialog} showPaymentDialog={paymentDialog.showPaymentDialog} setShowPaymentDialog={paymentDialog.setShowPaymentDialog} selectedBooking={paymentDialog.selectedBooking} paymentTypeOptions={paymentDialog.paymentTypeOptions} bookingPayments={paymentDialog.bookingPayments} paymentAmount={paymentDialog.paymentAmount} setPaymentAmount={paymentDialog.setPaymentAmount} paymentMode={paymentDialog.paymentMode} setPaymentMode={paymentDialog.setPaymentMode} paymentReference={paymentDialog.paymentReference} setPaymentReference={paymentDialog.setPaymentReference} paymentCityId={paymentDialog.paymentCityId} setPaymentCityId={paymentDialog.setPaymentCityId} cities={paymentDialog.cities} isSubmittingPayment={paymentDialog.isSubmittingPayment} onSubmitPayment={paymentDialog.submitPayment} />
      {printBookingId && <BookingReceipt bookingId={printBookingId} />}
    </div>
  );
}
