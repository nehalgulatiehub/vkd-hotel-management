import { formatBookingDate } from "@/utils/dateFormat";
import { BookingConfirmationVoucher } from "@/components/booking/BookingConfirmationVoucher";
import { paymentBalance } from "@/utils/paymentBalance";
import { CancelBookingButton } from "@/components/booking/CancelBookingButton";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useProfilesMap } from "@/hooks/useProfilesMap";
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
import { ZoomableTable } from "@/components/ui/ZoomableTable";
import { LegacyPanelHeader } from "@/components/legacy/LegacyPanelHeader";
import { Button } from "@/components/ui/button";

const MAROON = "#b44a50";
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

export default function SafariDetails() {
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const [safariBookings, setSafariBookings] = useState<any[]>([]);
  const [transporters, setTransporters] = useState<any[]>([]);
  const [filters, setFilters] = useState<FilterValues>(getDefaultFilters());
  const [loading, setLoading] = useState(true);
  const { getUserName } = useProfilesMap();
  const paymentDialog = usePaymentDialog(() => fetchSafariBookings());
  const [showDetailsDialog, setShowDetailsDialog] = useState(false);
  const [selectedServiceData, setSelectedServiceData] = useState<any>(null);
  const [selectedBookingData, setSelectedBookingData] = useState<any>(null);
  const [voucherBookingId, setVoucherBookingId] = useState<string | null>(null);
  const [printBookingId, setPrintBookingId] = useState<string | null>(null);

  const handlePrintBooking = (bookingId: string) => { setPrintBookingId(bookingId); setTimeout(() => window.print(), 800); };

  useEffect(() => {
    fetchSafariBookings();
    fetchTransporters();
  }, []);

  const fetchTransporters = async () => {
    const { data } = await supabase.from("transporters").select("id, name").order("name");
    setTransporters(data || []);
  };

  const fetchSafariBookings = async () => {
    setLoading(true);
    const { data, error } = await supabase.from("safari_bookings").select(`*, bookings(id, booking_number, customer_name, email, status, contact_no, booking_type, created_at, updated_at, notes, agent_id, created_by, total_amount, paid_amount, due_amount, agents(name))`).order("safari_date", { ascending: false });
    if (error) { toast.error("Failed to load safari bookings"); } else { setSafariBookings(data || []); }
    setLoading(false);
  };

  const handleViewDetails = (booking: any) => { setSelectedBookingData(booking.bookings); setSelectedServiceData(booking); setShowDetailsDialog(true); };

  const getTransporterName = (booking: any) => {
    // 1. If notes contains [Transporter ID: ...], lookup in transporters
    const noteTransporterId = booking.notes?.match(/\[Transporter ID:\s*([^\]]+)\]/)?.[1];
    if (noteTransporterId) {
      const t = transporters.find(tr => tr.id === noteTransporterId);
      if (t) return t.name;
    }
    // 2. If transporter_id field exists
    if (booking.transporter_id) {
      const t = transporters.find(tr => tr.id === booking.transporter_id);
      if (t) return t.name;
    }
    // 3. If safari_name is non-empty and not generic default "Safari"
    if (booking.safari_name && booking.safari_name.trim().toLowerCase() !== "safari") {
      return booking.safari_name;
    }
    // 4. If safari_name matches a transporter name even if named "Safari"
    if (booking.safari_name) {
      const t = transporters.find(tr => tr.name?.trim().toLowerCase() === booking.safari_name?.trim().toLowerCase());
      if (t) return t.name;
    }
    return "-";
  };

  const filteredBookings = safariBookings.filter(booking => {
    if (!booking.bookings || booking.bookings.status === "cancelled") return false;
    if (filters.searchWithDate) {
      const now = new Date();
      const defY = String(now.getFullYear());
      const defM = String(now.getMonth() + 1).padStart(2, "0");
      const defD = String(now.getDate()).padStart(2, "0");
      const fromStr = `${filters.fromYear || defY}-${String(filters.fromMonth || defM).padStart(2, "0")}-${String(filters.fromDay || defD).padStart(2, "0")}`;
      const toStr = `${filters.toYear || defY}-${String(filters.toMonth || defM).padStart(2, "0")}-${String(filters.toDay || defD).padStart(2, "0")}`;
      const bDate = toYMD(booking.safari_date) || toYMD(booking.bookings?.created_at);
      if (!bDate || bDate < fromStr || bDate > toStr) return false;
    }
    if (filters.type && (booking.bookings?.booking_type || "direct") !== filters.type) return false;
    if (filters.agentId && booking.bookings?.agent_id !== filters.agentId) return false;
    if (filters.customer && !booking.bookings?.customer_name?.toLowerCase().includes(filters.customer.toLowerCase())) return false;
    if (filters.transporterId) {
      const selectedTransporter = transporters.find(t => t.id === filters.transporterId);
      const targetName = selectedTransporter?.name?.toLowerCase()?.trim();
      const currentTransporter = getTransporterName(booking)?.toLowerCase()?.trim();
      const hasIdInNotes = booking.notes?.includes(filters.transporterId);
      const matchesName = targetName && currentTransporter && (currentTransporter === targetName || currentTransporter.includes(targetName));
      if (!hasIdInNotes && !matchesName && booking.transporter_id !== filters.transporterId) {
        return false;
      }
    }
    if (filters.noOfSafari && String(booking.number_of_persons ?? 0) !== filters.noOfSafari.trim()) return false;
    if (filters.reference && !booking.bookings?.notes?.toLowerCase().includes(filters.reference.toLowerCase())) return false;
    if (filters.contact && !booking.bookings?.contact_no?.toLowerCase().includes(filters.contact.toLowerCase())) return false;
    if (filters.email && !booking.bookings?.email?.toLowerCase().includes(filters.email.toLowerCase())) return false;
    if (filters.user && booking.bookings?.created_by !== filters.user) return false;
    return true;
  });

  const { paginatedItems, currentPage, totalPages, goToPage, totalItems, startIndex, endIndex } = usePagination(filteredBookings);
  const totalBookingPrice = filteredBookings.reduce((s, b) => s + (b.rate_per_person || 0), 0);
  const totalSellingPrice = filteredBookings.reduce((s, b) => s + (b.total_amount || 0), 0);
  const netProfit = totalSellingPrice - totalBookingPrice;
  const totalReceivedPayment = filteredBookings.reduce((s, b) => s + (b.paid_amount || 0), 0);
  const totalDuePayment = filteredBookings.reduce((s, b) => s + paymentBalance(b.total_amount, b.paid_amount), 0);

  return (
    <div style={{ padding: 12, fontFamily: "Arial, Helvetica, sans-serif", fontSize: 11 }}>
      <LegacyPanelHeader
        title="View Safari Detail"
        className="mb-2"
        right={
          <Button
            variant="link"
            className="text-white p-0 h-auto text-sm hover:text-white/80"
            onClick={() => { setFilters(getDefaultFilters()); fetchSafariBookings(); }}
          >
            View All Records
          </Button>
        }
      />

      <DetailPageFilters options={{ showType: true, showAgent: true, showUser: true, showCustomer: true, showReference: true, showTransporter: true, showNoOfSafari: true }} filters={filters} onFilterChange={setFilters} onSearch={fetchSafariBookings} />

      <ZoomableTable style={{ border: "1px solid #ccc", borderTop: "none" }}>
        {loading ? <div style={{ textAlign: "center", padding: 32, color: "#999" }}>Loading...</div> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, fontFamily: "Arial, Helvetica, sans-serif" }}>
            <thead><tr style={{ backgroundColor: MAROON_LIGHT, color: "#000", fontWeight: "normal" }}>
              <th style={thStyle}>S.No.</th><th style={thStyle}>Type</th><th style={thStyle}>User</th><th style={thStyle}>Customer Details</th><th style={thStyle}>Safari Detail</th><th style={thStyle}>Date</th><th style={thStyle}>Actions</th>
            </tr></thead>
            <tbody>
              {paginatedItems.length === 0 ? (
                <tr><td colSpan={7} style={{ ...tdStyle, textAlign: "center", padding: 20, color: "#999" }}>No safari bookings found</td></tr>
              ) : paginatedItems.map((booking, idx) => (
                <tr key={booking.id}>
                  <td style={tdStyle}>{startIndex + idx}</td>
                  <td style={tdStyle}>{booking.bookings?.booking_type === "agent" ? <><div>Agent</div><div style={{ fontSize: 10 }}>{booking.bookings?.agents?.name || ""}</div></> : "Direct"}</td>
                  <td style={tdStyle}>{getUserName(booking.bookings?.created_by)}</td>
                  <td style={tdStyle}><div style={{ fontWeight: "bold" }}>{booking.bookings?.customer_name || "-"}</div><div style={{ fontSize: 10 }}>Contact No.: {booking.bookings?.contact_no || ""}</div></td>
                  <td style={tdStyle}>
                    <div><strong>No of Safari :</strong> {booking.number_of_persons ?? 0}</div>
                    <div><strong>Transporter :</strong> {getTransporterName(booking)}</div>
                    <div><strong>Booking Price :</strong> Rs. {(booking.rate_per_person || 0).toLocaleString('en-IN')} /-</div>
                    <div><strong>Selling Price :</strong> Rs. {(booking.total_amount || 0).toLocaleString('en-IN')} /-</div>
                    <div><strong>Total Received Payment :</strong> Rs. {(booking.paid_amount || 0).toLocaleString('en-IN')} /-</div>
                    <div><strong>Due Payment :</strong> Rs. {paymentBalance(booking.total_amount, booking.paid_amount).toLocaleString('en-IN')} /-</div>
                  </td>
                  <td style={tdStyle}>
                    <div><strong>Journey Date</strong></div><div>:{booking.safari_date ? format(new Date(booking.safari_date), "dd/MM/yyyy") : "-"}</div>
                    <div><strong>Booking Date</strong></div><div>:{formatBookingDate(booking.bookings)}</div>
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
                          { label: "Booking Voucher", fn: () => setVoucherBookingId(b.id) },
                          { label: "Edit Booking", fn: () => navigate(`/bookings?edit=${b.id}`) },
                          { label: "Add Payment", fn: () => paymentDialog.handleAddPayment(b, { type: "safari", id: booking.id }) },
                        );
                      }
                      if (b?.id) actions.push({ label: "View Payment", fn: () => paymentDialog.handleViewPayment(b, { type: "safari", id: booking.id }) });
                      actions.push(
                        { label: "Refund Payment", fn: () => b && navigate(`/refunds?id=${b.id}`) },
                        { label: "View Refund Payment", fn: () => b && paymentDialog.handleViewPayment(b) },
                      );
                      return actions.map((a, i) => (
                        <button key={i} style={actionStyle} onMouseEnter={e => e.currentTarget.style.textDecoration = "underline"} onMouseLeave={e => e.currentTarget.style.textDecoration = "none"} onClick={a.fn}>{a.label}</button>
                      ));
                    })()}
                    <CancelBookingButton booking={booking.bookings} onCancelled={fetchSafariBookings} style={actionStyle} />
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

      <BookingDetailsDialog open={showDetailsDialog} onOpenChange={setShowDetailsDialog} booking={selectedBookingData} serviceType="safari" serviceData={selectedServiceData} />
      <PaymentDialogs showViewPaymentDialog={paymentDialog.showViewPaymentDialog} setShowViewPaymentDialog={paymentDialog.setShowViewPaymentDialog} showPaymentDialog={paymentDialog.showPaymentDialog} setShowPaymentDialog={paymentDialog.setShowPaymentDialog} selectedBooking={paymentDialog.selectedBooking} paymentTypeOptions={paymentDialog.paymentTypeOptions} bookingPayments={paymentDialog.bookingPayments} paymentAmount={paymentDialog.paymentAmount} setPaymentAmount={paymentDialog.setPaymentAmount} paymentMode={paymentDialog.paymentMode} setPaymentMode={paymentDialog.setPaymentMode} paymentReference={paymentDialog.paymentReference} setPaymentReference={paymentDialog.setPaymentReference} paymentCityId={paymentDialog.paymentCityId} setPaymentCityId={paymentDialog.setPaymentCityId} cities={paymentDialog.cities} isSubmittingPayment={paymentDialog.isSubmittingPayment} onSubmitPayment={paymentDialog.submitPayment} />
      {printBookingId && <BookingReceipt bookingId={printBookingId} />}
      {voucherBookingId && <BookingConfirmationVoucher bookingId={voucherBookingId} onClose={() => setVoucherBookingId(null)} />}
    </div>
  );
}
