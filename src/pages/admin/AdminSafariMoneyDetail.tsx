import { formatBookingDate } from "@/utils/dateFormat";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { format } from "date-fns";
import { usePagination } from "@/hooks/usePagination";
import { usePaymentDialog } from "@/hooks/usePaymentDialog";
import { PaymentDialogs } from "@/components/payment/PaymentDialogs";
import { BookingDetailsDialog } from "@/components/booking/BookingDetailsDialog";
import { AdminPageShell, ThemedTable, ThemedTHead, ThemedTH, ThemedTD, ThemedTR, ThemedEmptyRow } from "@/components/admin/AdminPageShell";

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const days = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0"));
const years = ["2024", "2025", "2026", "2027"];

export default function AdminSafariMoneyDetail() {
  const [safariBookings, setSafariBookings] = useState<any[]>([]);
  const [transporters, setTransporters] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const paymentDialog = usePaymentDialog(() => fetchSafariBookings());

  const today = new Date();
  const [fromMonth, setFromMonth] = useState(months[today.getMonth()]);
  const [fromDay, setFromDay] = useState(String(today.getDate()).padStart(2, "0"));
  const [fromYear, setFromYear] = useState(String(today.getFullYear()));
  const [toMonth, setToMonth] = useState(months[today.getMonth()]);
  const [toDay, setToDay] = useState(String(today.getDate()).padStart(2, "0"));
  const [toYear, setToYear] = useState(String(today.getFullYear()));
  const [searchWithDate, setSearchWithDate] = useState(false);
  const [transporterId, setTransporterId] = useState("");
  const [customer, setCustomer] = useState("");
  const [userId, setUserId] = useState("");

  const [showDetailsDialog, setShowDetailsDialog] = useState(false);
  const [selectedServiceData, setSelectedServiceData] = useState<any>(null);
  const [selectedBookingData, setSelectedBookingData] = useState<any>(null);

  useEffect(() => { fetchSafariBookings(); fetchTransporters(); fetchUsers(); }, []);

  const fetchTransporters = async () => { const { data } = await supabase.from("transporters").select("id, name").order("name"); setTransporters(data || []); };
  const fetchUsers = async () => { const { data } = await supabase.from("profiles").select("id, username, first_name, last_name").order("username"); setUsers(data || []); };
  const getUserName = (uid: string | null | undefined) => { if (!uid) return "Unknown User"; const user = users.find(u => u.id === uid); if (!user) return "Unknown User"; return user.username || `${user.first_name || ''} ${user.last_name || ''}`.trim() || "Unknown User"; };

  const fetchSafariBookings = async () => {
    setLoading(true);
    const { data, error } = await supabase.from("safari_bookings").select(`*, bookings(id, booking_number, customer_name, email, status, contact_no, booking_type, created_at, updated_at, notes, agent_id, created_by, total_amount, paid_amount, due_amount, agents(name))`).order("safari_date", { ascending: false });
    if (error) toast.error("Failed to load safari bookings"); else setSafariBookings(data || []);
    setLoading(false);
  };

  const handleViewDetails = (booking: any) => { setSelectedBookingData(booking.bookings); setSelectedServiceData(booking); setShowDetailsDialog(true); };
  const getMonthIndex = (monthName: string) => months.indexOf(monthName) + 1;

  const filteredBookings = safariBookings.filter(booking => {
    if (searchWithDate) {
      const safariDate = new Date(booking.safari_date);
      const fromDate = new Date(`${fromYear}-${String(getMonthIndex(fromMonth)).padStart(2, "0")}-${fromDay}`);
      const toDate = new Date(`${toYear}-${String(getMonthIndex(toMonth)).padStart(2, "0")}-${toDay}`);
      if (safariDate < fromDate || safariDate > toDate) return false;
    }
    if (customer && !booking.bookings?.customer_name?.toLowerCase().includes(customer.toLowerCase())) return false;
    if (userId && booking.bookings?.created_by !== userId) return false;
    return true;
  });

  const { paginatedItems, currentPage, totalPages, goToPage, totalItems, startIndex, endIndex } = usePagination(filteredBookings);

  const ss: React.CSSProperties = { border: "1px solid #999", padding: "2px 4px", fontSize: 11, fontFamily: "Arial, Helvetica, sans-serif" };
  const filterSection = (
    <div style={{ fontSize: 11, fontFamily: "Arial, Helvetica, sans-serif" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16, marginBottom: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span>From :</span>
          <select value={fromMonth} onChange={(e) => setFromMonth(e.target.value)} style={ss}>{months.map(m => <option key={m} value={m}>{m}</option>)}</select>
          <select value={fromDay} onChange={(e) => setFromDay(e.target.value)} style={ss}>{days.map(d => <option key={d} value={d}>{d}</option>)}</select>
          <select value={fromYear} onChange={(e) => setFromYear(e.target.value)} style={ss}>{years.map(y => <option key={y} value={y}>{y}</option>)}</select>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span>To :</span>
          <select value={toMonth} onChange={(e) => setToMonth(e.target.value)} style={ss}>{months.map(m => <option key={m} value={m}>{m}</option>)}</select>
          <select value={toDay} onChange={(e) => setToDay(e.target.value)} style={ss}>{days.map(d => <option key={d} value={d}>{d}</option>)}</select>
          <select value={toYear} onChange={(e) => setToYear(e.target.value)} style={ss}>{years.map(y => <option key={y} value={y}>{y}</option>)}</select>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span>Search with Date :</span>
          <label style={{ display: "flex", alignItems: "center", gap: 2 }}><input type="radio" checked={searchWithDate} onChange={() => setSearchWithDate(true)} /> YES</label>
          <label style={{ display: "flex", alignItems: "center", gap: 2 }}><input type="radio" checked={!searchWithDate} onChange={() => setSearchWithDate(false)} /> NO</label>
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span>Transporter :</span>
          <select value={transporterId} onChange={(e) => setTransporterId(e.target.value)} style={{ ...ss, minWidth: 200 }}>
            <option value="">-- Select Transporter --</option>
            {transporters.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}><span>Customer :</span><input type="text" value={customer} onChange={(e) => setCustomer(e.target.value)} style={ss} /></div>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span>User :</span>
          <select value={userId} onChange={(e) => setUserId(e.target.value)} style={ss}><option value="">--Select--</option>{users.map(u => <option key={u.id} value={u.id}>{u.first_name} {u.last_name}</option>)}</select>
        </div>
        <button style={{ border: "1px solid #888", padding: "2px 12px", fontSize: 11, backgroundColor: "#f5f5f5", cursor: "pointer" }}>Search</button>
      </div>
    </div>
  );

  return (
    <>
      <AdminPageShell title="View Safari Money Detail" actions={[{ label: "View All Records", onClick: () => {} }]} filterSection={filterSection} pagination={{ currentPage, totalPages, onPageChange: goToPage, totalItems, startIndex, endIndex }}>
        {loading ? <div style={{ textAlign: "center", padding: 32, color: "#999", fontSize: 11 }}>Loading...</div> : (
          <ThemedTable>
            <ThemedTHead><ThemedTH>S.no</ThemedTH><ThemedTH>Date</ThemedTH><ThemedTH>Transporter Name</ThemedTH><ThemedTH>Customer Name</ThemedTH><ThemedTH>Safari Volvo Journey Date</ThemedTH><ThemedTH>Booking Price</ThemedTH><ThemedTH>User</ThemedTH><ThemedTH>Action</ThemedTH></ThemedTHead>
            <tbody>
              {paginatedItems.length === 0 ? <ThemedEmptyRow colSpan={8} message="No safari bookings found" /> : paginatedItems.map((booking, idx) => (
                <ThemedTR key={booking.id} index={idx}>
                  <ThemedTD>{startIndex + idx}</ThemedTD>
                  <ThemedTD>{formatBookingDate(booking.bookings)}</ThemedTD>
                  <ThemedTD>{booking.safari_name || "-"}</ThemedTD>
                  <ThemedTD>{booking.bookings?.customer_name || "-"}</ThemedTD>
                  <ThemedTD>{booking.safari_date ? format(new Date(booking.safari_date), "dd/MM/yyyy") : "-"}</ThemedTD>
                  <ThemedTD>Safari Booking Price : Rs {(booking.total_amount || 0).toLocaleString('en-IN')} /-</ThemedTD>
                  <ThemedTD>{getUserName(booking.bookings?.created_by)}</ThemedTD>
                  <ThemedTD>
                    <div className="flex flex-col gap-0.5 text-[#c00] text-[10px]">
                      <button className="hover:underline text-left" onClick={() => handleViewDetails(booking)}>View Booking</button>
                      <button className="hover:underline text-left" onClick={() => booking.bookings && paymentDialog.handleViewPayment(booking.bookings, { type: 'safari', id: booking.id })}>View Payment</button>
                      <button className="hover:underline text-left" onClick={() => booking.bookings && paymentDialog.handleAddPayment(booking.bookings, { type: 'safari', id: booking.id })}>Add Payment</button>
                      <button className="hover:underline text-left">View Refund Payment</button>
                    </div>
                  </ThemedTD>
                </ThemedTR>
              ))}
            </tbody>
          </ThemedTable>
        )}
      </AdminPageShell>

      <BookingDetailsDialog open={showDetailsDialog} onOpenChange={setShowDetailsDialog} booking={selectedBookingData} serviceType="safari" serviceData={selectedServiceData} />
      <PaymentDialogs showViewPaymentDialog={paymentDialog.showViewPaymentDialog} setShowViewPaymentDialog={paymentDialog.setShowViewPaymentDialog} showPaymentDialog={paymentDialog.showPaymentDialog} setShowPaymentDialog={paymentDialog.setShowPaymentDialog} selectedBooking={paymentDialog.selectedBooking} paymentTypeOptions={paymentDialog.paymentTypeOptions} bookingPayments={paymentDialog.bookingPayments} paymentAmount={paymentDialog.paymentAmount} setPaymentAmount={paymentDialog.setPaymentAmount} paymentMode={paymentDialog.paymentMode} setPaymentMode={paymentDialog.setPaymentMode} paymentReference={paymentDialog.paymentReference} setPaymentReference={paymentDialog.setPaymentReference} paymentCityId={paymentDialog.paymentCityId} setPaymentCityId={paymentDialog.setPaymentCityId} cities={paymentDialog.cities} isSubmittingPayment={paymentDialog.isSubmittingPayment} onSubmitPayment={paymentDialog.submitPayment} />
    </>
  );
}
