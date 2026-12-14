import { formatBookingDate } from "@/utils/dateFormat";
import { CASH_IN_BANK_MODE } from "@/utils/paymentMode";
import { CancelBookingButton } from "@/components/booking/CancelBookingButton";
import { Header } from "@/components/layout/Header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { BookingDetailsDialog } from "@/components/booking/BookingDetailsDialog";
import { useRoomNames } from "@/hooks/useRoomNames";
import { SERVICE_PAYMENT_TYPES } from "@/utils/paymentCategories";
import { PartsDatePicker } from "@/components/ui/PartsDatePicker";
import { LegacyPanelHeader } from "@/components/legacy/LegacyPanelHeader";
import {
  legacyFilterContainerStyle,
  legacyFilterLabelClass,
  legacyFilterInputClass,
  legacySearchButtonStyle,
} from "@/components/legacy/legacyFilterStyles";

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

export default function HotelDue() {
  const navigate = useNavigate();
  const [hotelBookings, setHotelBookings] = useState<any[]>([]);
  const { roomName } = useRoomNames();
  const [agents, setAgents] = useState<any[]>([]);
  const [hotels, setHotels] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  
  // Dialog states
  const [showViewDetailDialog, setShowViewDetailDialog] = useState(false);
  const [showViewPaymentDialog, setShowViewPaymentDialog] = useState(false);
  const [showAddPaymentDialog, setShowAddPaymentDialog] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState<any>(null);
  const [bookingPayments, setBookingPayments] = useState<any[]>([]);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMode, setPaymentMode] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);

  // Filter states
  const now = new Date();
  const defY = String(now.getFullYear());
  const defM = String(now.getMonth() + 1);
  const defD = String(now.getDate());

  const [filters, setFilters] = useState({
    fromMonth: defM,
    fromDay: defD,
    fromYear: defY,
    toMonth: defM,
    toDay: defD,
    toYear: defY,
    type: "",
    agentName: "",
    user: "",
    hotel: "",
    customer: "",
    contactNo: "",
    email: "",
    reference: "",
    searchWithDate: false
  });

  const months = Array.from({ length: 12 }, (_, i) => String(i + 1));
  const days = Array.from({ length: 31 }, (_, i) => String(i + 1));

  useEffect(() => {
    fetchHotelBookings();
    fetchAgents();
    fetchHotels();
    fetchUsers();
  }, []);

  const fetchAgents = async () => {
    const { data } = await supabase.from("agents").select("*").order("name");
    setAgents(data || []);
  };

const fetchHotels = async () => {
    const { data } = await supabase.from("another_hotels").select("*").order("name");
    setHotels(data || []);
  };

  const fetchUsers = async () => {
    const { data } = await supabase.from("profiles").select("id, username, first_name, last_name").order("username");
    setUsers(data || []);
  };

  const fetchHotelBookings = async () => {
    const { data, error } = await supabase
      .from("hotel_bookings")
      .select(`
        *,
        bookings(id, booking_number, customer_name, email, status, contact_no, address, booking_type, adults, children, check_in_date, check_out_date, notes, reference, total_amount, paid_amount, due_amount, created_at, updated_at, created_by, agents(name)),
        another_hotels:hotel_id(name),
        own_hotels(name)
      `)
      .not("hotel_id", "is", null)
      .gt("due_amount", 0)
      .order("check_in_date", { ascending: true });
    
    if (error) {
      toast.error("Failed to load hotel due amounts");
    } else {
      setHotelBookings(data || []);
    }
  };

  // Helper to get username from users array
  const getUserName = (userId: string | null | undefined) => {
    if (!userId) return "Unknown User";
    const user = users.find(u => u.id === userId);
    if (!user) return "Unknown User";
    return user.username || `${user.first_name || ''} ${user.last_name || ''}`.trim() || "Unknown User";
  };

  const filteredBookings = hotelBookings.filter(booking => {
    if (!booking.bookings || booking.bookings.status === "cancelled") return false;
    const matchesType = !filters.type || booking.bookings?.booking_type === filters.type;
    const matchesAgent = !filters.agentName || booking.bookings?.agent_id === filters.agentName;
    const matchesCustomer = !filters.customer || 
      booking.bookings?.customer_name?.toLowerCase().includes(filters.customer.toLowerCase());
    const matchesContact = !filters.contactNo ||
      booking.bookings?.contact_no?.toLowerCase().includes(filters.contactNo.toLowerCase());
    const matchesEmail = !filters.email ||
      booking.bookings?.email?.toLowerCase().includes(filters.email.toLowerCase());
    const matchesHotel = !filters.hotel || booking.hotel_id === filters.hotel;
    const matchesUser = !filters.user || booking.bookings?.created_by === filters.user;
    
    let matchesDate = true;
    if (filters.searchWithDate) {
      const fromStr = `${filters.fromYear || defY}-${String(filters.fromMonth || defM).padStart(2, '0')}-${String(filters.fromDay || defD).padStart(2, '0')}`;
      const toStr = `${filters.toYear || defY}-${String(filters.toMonth || defM).padStart(2, '0')}-${String(filters.toDay || defD).padStart(2, '0')}`;
      const bookingDate = toYMD(booking.check_in_date) || toYMD(booking.bookings?.created_at);
      if (!bookingDate || bookingDate < fromStr || bookingDate > toStr) {
        matchesDate = false;
      }
    }
    
    return matchesType && matchesAgent && matchesCustomer && matchesContact && matchesEmail && matchesHotel && matchesUser && matchesDate;
  });

  const totalDue = filteredBookings.reduce((sum, booking) => sum + (booking.due_amount || 0), 0);
  const totalAmount = filteredBookings.reduce((sum, booking) => sum + (booking.total_amount || 0), 0);
  const totalPaid = filteredBookings.reduce((sum, booking) => sum + (booking.paid_amount || 0), 0);

  const handleViewDetails = (booking: any) => {
    setSelectedBooking(booking);
    setShowViewDetailDialog(true);
  };

  const fetchBookingPayments = async (bookingId: string) => {
    const { data } = await supabase
      .from("payments")
      .select("id, amount, payment_date, payment_mode, reference_number, notes, approval_status, cities(name)")
      .eq("booking_id", bookingId)
      .in("payment_type", [...SERVICE_PAYMENT_TYPES.anotherHotel])
      .order("payment_date", { ascending: false });
    setBookingPayments(data || []);
  };

  const handleViewPayment = async (booking: any) => {
    setSelectedBooking(booking);
    setBookingPayments([]);
    setShowViewPaymentDialog(true);
    const bookingId = booking.bookings?.id || booking.booking_id;
    if (bookingId) {
      await fetchBookingPayments(bookingId);
    }
  };

  const handleAddPayment = (booking: any) => {
    setSelectedBooking(booking);
    setPaymentAmount("");
    setPaymentMode("");
    setPaymentReference("");
    setShowAddPaymentDialog(true);
  };

  const submitPayment = async () => {
    if (!paymentAmount || !paymentMode) {
      toast.error("Please fill in required fields");
      return;
    }
    if (isSubmittingPayment) return;
    setIsSubmittingPayment(true);
    try {
      const bookingId = getBookingId(selectedBooking);
      const amount = parseFloat(paymentAmount);
      const { error } = await supabase.from("payments").insert({
        booking_id: bookingId,
        amount,
        payment_type: "another_hotel",
        payment_mode: paymentMode,
        reference_number: paymentReference,
        payment_date: new Date().toISOString().split('T')[0]
      });
      if (error) throw error;
      
      // Update hotel_bookings paid_amount and due_amount
      const newPaidAmount = (selectedBooking.paid_amount || 0) + amount;
      const newDueAmount = (selectedBooking.total_amount || 0) - newPaidAmount;
      
      await supabase
        .from("hotel_bookings")
        .update({ paid_amount: newPaidAmount, due_amount: newDueAmount })
        .eq("id", selectedBooking.id);
      
      toast.success("Payment added successfully");
      setShowAddPaymentDialog(false);
      fetchHotelBookings();
    } catch (error) {
      console.error("Payment error:", error);
      toast.error("Failed to add payment");
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const getBookingId = (booking: any) => booking.bookings?.id || booking.booking_id;

  return (
    <div className="min-h-screen bg-background">
      <Header title="Due Amount Another Hotel Detail" />
      <main className="p-4">
        <LegacyPanelHeader
          title="Due Amount Another Hotel Detail"
          className="mb-3"
          right={
            <Button
              variant="link"
              className="text-white p-0 h-auto text-sm hover:text-white/80"
              onClick={() => navigate("/bookings")}
            >
              View All Records
            </Button>
          }
        />

        {/* Compact Filter Section */}
        <div className="mb-3" style={legacyFilterContainerStyle}>
          {/* Row 1: Dates and Search with Date */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 px-2 py-1.5 border-b border-black/20">
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>From :</span>
              <PartsDatePicker month={filters.fromMonth} day={filters.fromDay} year={filters.fromYear} onChange={(p) => setFilters({...filters, fromMonth: p.month, fromDay: p.day, fromYear: p.year})} />
            </div>
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>To :</span>
              <PartsDatePicker month={filters.toMonth} day={filters.toDay} year={filters.toYear} onChange={(p) => setFilters({...filters, toMonth: p.month, toDay: p.day, toYear: p.year})} />
            </div>
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>Search with Date :</span>
              <label className="flex items-center gap-0.5 text-[13px] font-bold text-black">
                <input type="radio" name="searchWithDate" checked={filters.searchWithDate} onChange={() => setFilters({...filters, searchWithDate: true})} className="w-3 h-3" />
                YES
              </label>
              <label className="flex items-center gap-0.5 text-[13px] font-bold text-black">
                <input type="radio" name="searchWithDate" checked={!filters.searchWithDate} onChange={() => setFilters({...filters, searchWithDate: false})} className="w-3 h-3" />
                NO
              </label>
            </div>
          </div>

          {/* Row 2: Type, Agent, Reference */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 px-2 py-1.5 border-b border-black/20">
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>Type :</span>
              <select value={filters.type} onChange={(e) => setFilters({...filters, type: e.target.value})} className={legacyFilterInputClass}>
                <option value="">--Select--</option>
                <option value="agent">Agent</option>
                <option value="direct">Direct</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>Agent Name :</span>
              <select value={filters.agentName} onChange={(e) => setFilters({...filters, agentName: e.target.value})} className={`${legacyFilterInputClass} min-w-[120px]`}>
                <option value="">--Select--</option>
                {agents.map(agent => (<option key={agent.id} value={agent.id}>{agent.name}</option>))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>Reference :</span>
              <input value={filters.reference} onChange={(e) => setFilters({...filters, reference: e.target.value})} className={`${legacyFilterInputClass} w-28`} />
            </div>
          </div>

          {/* Row 3: User, Customer, Hotel Name, Search button */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2 py-1.5">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
              <div className="flex items-center gap-1.5">
                <span className={legacyFilterLabelClass}>User :</span>
                <select value={filters.user} onChange={(e) => setFilters({...filters, user: e.target.value})} className={`${legacyFilterInputClass} min-w-[100px]`}>
                  <option value="">--Select--</option>
                  {users.map(user => (<option key={user.id} value={user.id}>{user.username || `${user.first_name || ''} ${user.last_name || ''}`.trim() || 'Unknown'}</option>))}
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <span className={legacyFilterLabelClass}>Customer :</span>
                <input value={filters.customer} onChange={(e) => setFilters({...filters, customer: e.target.value})} className={`${legacyFilterInputClass} w-28`} />
              </div>
              <div className="flex items-center gap-1.5">
                <span className={legacyFilterLabelClass}>Contact No :</span>
                <input value={filters.contactNo} onChange={(e) => setFilters({...filters, contactNo: e.target.value})} className={`${legacyFilterInputClass} w-28`} />
              </div>
              <div className="flex items-center gap-1.5">
                <span className={legacyFilterLabelClass}>Email :</span>
                <input value={filters.email} onChange={(e) => setFilters({...filters, email: e.target.value})} className={`${legacyFilterInputClass} w-32`} />
              </div>
              <div className="flex items-center gap-1.5">
                <span className={legacyFilterLabelClass}>Hotel Name :</span>
                <select value={filters.hotel} onChange={(e) => setFilters({...filters, hotel: e.target.value})} className={`${legacyFilterInputClass} min-w-[140px]`}>
                  <option value="">-------Select-------</option>
                  {hotels.map(hotel => (<option key={hotel.id} value={hotel.id}>{hotel.name}</option>))}
                </select>
              </div>
            </div>
            <button style={legacySearchButtonStyle}>Search</button>
          </div>
        </div>

        {/* Main Table */}
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr style={{ backgroundColor: "#D4A59A" }}>
                    <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">S.No.</th>
                    <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">Type</th>
                    <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">User</th>
                    <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">Customer Details</th>
                    <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">Hotel Detail</th>
                    <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">Date</th>
                    <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBookings.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="border border-[#c99] px-4 py-8 text-center text-muted-foreground">
                        No hotel due amounts found
                      </td>
                    </tr>
                  ) : (
                    filteredBookings.map((booking, index) => (
                      <tr key={booking.id} style={{ backgroundColor: "#F5E6E0" }}>
                        <td className="border border-[#c99] px-3 py-2 text-xs align-top">{index + 1}</td>
                        <td className="border border-[#c99] px-3 py-2 text-xs align-top">
                          <div className="capitalize">{booking.bookings?.booking_type || "Direct"}</div>
                          <div className="text-muted-foreground">{booking.bookings?.agents?.name || ""}</div>
                        </td>
                        <td className="border border-[#c99] px-3 py-2 text-xs align-top">
                          {getUserName(booking.bookings?.created_by)}
                        </td>
                        <td className="border border-[#c99] px-3 py-2 text-xs align-top">
                          <div className="font-medium">{booking.bookings?.customer_name || "-"}</div>
                          {booking.bookings?.address && <div className="text-muted-foreground">{booking.bookings?.address}</div>}
                          <div className="text-muted-foreground">Contact No.: {booking.bookings?.contact_no || ""}</div>
                        </td>
                        <td className="border border-[#c99] px-3 py-2 text-xs align-top">
                          <div><strong>Hotel Name :</strong> {booking.another_hotels?.name || "-"}</div>
                          <div><strong>No of Rooms :</strong> {booking.number_of_rooms || 1}</div>
                          <div><strong>Room Type :</strong> {roomName(booking.room_type)}</div>
                          <div><strong>Booking Price :</strong> Rs. {booking.total_amount?.toLocaleString("en-IN") || 0}/-</div>
                          <div><strong>Selling Price :</strong> Rs. {booking.total_amount?.toLocaleString("en-IN") || 0}/-</div>
                          <div><strong>Total Received Payment :</strong> Rs. {booking.paid_amount?.toLocaleString("en-IN") || 0}/-</div>
                          <div className="text-destructive"><strong>Due Payment :</strong> Rs. {booking.due_amount?.toLocaleString("en-IN") || 0}/-</div>
                        </td>
                        <td className="border border-[#c99] px-3 py-2 text-xs align-top">
                          <div><strong>Date :</strong>{formatBookingDate(booking.bookings)}</div>
                          <div className="text-right"><strong>Booking From</strong></div>
                          <div className="text-right">:{booking.check_in_date ? new Date(booking.check_in_date).toLocaleDateString("en-GB") : "-"}</div>
                          <div className="text-right"><strong>Booking To</strong></div>
                          <div className="text-right">:{booking.check_out_date ? new Date(booking.check_out_date).toLocaleDateString("en-GB") : "-"}</div>
                        </td>
                        <td className="border border-[#c99] px-3 py-2 align-top">
                          <div className="flex flex-col gap-0.5">
                            <Button size="sm" variant="link" className="h-auto p-0 text-[11px] text-primary justify-start" onClick={() => handleViewDetails(booking)}>View Details</Button>
                            <Button size="sm" variant="link" className="h-auto p-0 text-[11px] text-primary justify-start" onClick={() => getBookingId(booking) && navigate(`/bookings/${getBookingId(booking)}`)}>Print Booking</Button>
                            <Button size="sm" variant="link" className="h-auto p-0 text-[11px] text-primary justify-start" onClick={() => getBookingId(booking) && navigate(`/bookings?edit=${getBookingId(booking)}`)}>Edit Booking</Button>
                            <Button size="sm" variant="link" className="h-auto p-0 text-[11px] text-primary justify-start" onClick={() => handleAddPayment(booking)}>Add Payment</Button>
                            <Button size="sm" variant="link" className="h-auto p-0 text-[11px] text-primary justify-start" onClick={() => handleViewPayment(booking)}>View Payment</Button>
                            <Button size="sm" variant="link" className="h-auto p-0 text-[11px] text-primary justify-start" onClick={() => getBookingId(booking) && navigate(`/refunds?booking_id=${getBookingId(booking)}`)}>Refund Payment</Button>
                            <Button size="sm" variant="link" className="h-auto p-0 text-[11px] text-primary justify-start" onClick={() => getBookingId(booking) && navigate(`/refunds?booking_id=${getBookingId(booking)}&view=true`)}>View Refund Payment</Button>
                            <CancelBookingButton booking={booking.bookings} onCancelled={fetchHotelBookings} style={{ textAlign: "left", fontSize: 11 }} />
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Summary Footer */}
            <div className="flex justify-end gap-6 p-4 border-t" style={{ backgroundColor: "#FDE1E1", borderColor: "#FFC1C1" }}>
              <div className="text-xs"><span className="font-semibold">Total Amount:</span> ₹{totalAmount.toLocaleString("en-IN")}</div>
              <div className="text-xs"><span className="font-semibold">Total Paid:</span> ₹{totalPaid.toLocaleString("en-IN")}</div>
              <div className="text-xs text-destructive"><span className="font-semibold">Total Due:</span> ₹{totalDue.toLocaleString("en-IN")}</div>
            </div>
          </CardContent>
        </Card>

        {/* View Details Dialog - Using shared component */}
        <BookingDetailsDialog
          open={showViewDetailDialog}
          onOpenChange={setShowViewDetailDialog}
          booking={selectedBooking?.bookings}
          serviceType="hotel"
          serviceData={selectedBooking}
        />

        {/* View Payment Dialog */}
        <Dialog open={showViewPaymentDialog} onOpenChange={setShowViewPaymentDialog}>
          <DialogContent className="max-w-2xl p-0 overflow-hidden">
            <div className="px-4 py-2" style={{ backgroundColor: "#1e6e99" }}>
              <DialogTitle className="text-white text-sm font-semibold">View Payment</DialogTitle>
            </div>
            {selectedBooking && (
              <div className="p-4">
                {/* Summary */}
                <table className="w-full text-xs border-collapse mb-4" style={{ backgroundColor: "#FDE1E1" }}>
                  <tbody>
                    <tr className="border-b border-[#FFC1C1]">
                      <td className="py-1.5 px-2 font-semibold">Total Payment</td>
                      <td className="py-1.5 px-2">₹{selectedBooking.total_amount?.toLocaleString("en-IN") || 0}</td>
                      <td className="py-1.5 px-2">
                        <Button 
                          variant="link" 
                          size="sm" 
                          className="h-auto p-0 text-[11px] text-primary"
                          onClick={() => { setShowViewPaymentDialog(false); handleViewDetails(selectedBooking); }}
                        >
                          View Details
                        </Button>
                      </td>
                    </tr>
                    <tr className="border-b border-[#FFC1C1]">
                      <td className="py-1.5 px-2 font-semibold">Total Received Payment</td>
                      <td className="py-1.5 px-2">₹{selectedBooking.paid_amount?.toLocaleString("en-IN") || 0}</td>
                      <td></td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-2 font-semibold">Total Due Payment</td>
                      <td className="py-1.5 px-2 text-destructive">₹{selectedBooking.due_amount?.toLocaleString("en-IN") || 0}</td>
                      <td></td>
                    </tr>
                  </tbody>
                </table>

                {/* Payment History */}
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr style={{ backgroundColor: "#D4A59A" }}>
                      <th className="border border-[#c99] px-2 py-1.5 text-left">S.No.</th>
                      <th className="border border-[#c99] px-2 py-1.5 text-left">Amount</th>
                      <th className="border border-[#c99] px-2 py-1.5 text-left">Date</th>
                      <th className="border border-[#c99] px-2 py-1.5 text-left">Mode</th>
                      <th className="border border-[#c99] px-2 py-1.5 text-left">Notes</th>
                      <th className="border border-[#c99] px-2 py-1.5 text-left">City/Place</th>
                      <th className="border border-[#c99] px-2 py-1.5 text-left">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bookingPayments.length === 0 ? (
                      <tr><td colSpan={7} className="border border-[#c99] px-2 py-4 text-center text-muted-foreground">No payments recorded</td></tr>
                    ) : (
                      bookingPayments.map((payment, idx) => (
                        <tr key={payment.id} style={{ backgroundColor: "#F5E6E0" }}>
                          <td className="border border-[#c99] px-2 py-1.5">{idx + 1}</td>
                          <td className="border border-[#c99] px-2 py-1.5">₹{payment.amount?.toLocaleString("en-IN")}</td>
                          <td className="border border-[#c99] px-2 py-1.5">{payment.payment_date ? new Date(payment.payment_date).toLocaleDateString("en-GB") : "-"}</td>
                          <td className="border border-[#c99] px-2 py-1.5">{payment.payment_mode || "-"}{payment.reference_number ? ` (${payment.reference_number})` : ""}</td>
                          <td className="border border-[#c99] px-2 py-1.5">{payment.notes || "-"}</td>
                          <td className="border border-[#c99] px-2 py-1.5">{payment.cities?.name || "-"}</td>
                          <td className="border border-[#c99] px-2 py-1.5 capitalize">{payment.approval_status || "pending"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
            <div className="px-4 py-2" style={{ backgroundColor: "#1e6e99" }}></div>
          </DialogContent>
        </Dialog>

        {/* Add Payment Dialog */}
        <Dialog open={showAddPaymentDialog} onOpenChange={setShowAddPaymentDialog}>
          <DialogContent className="max-w-md p-0 overflow-hidden">
            <div className="px-4 py-2" style={{ backgroundColor: "#1e6e99" }}>
              <DialogTitle className="text-white text-sm font-semibold">Add Payment - {selectedBooking?.bookings?.booking_number}</DialogTitle>
            </div>
            <div className="p-4 space-y-3" style={{ backgroundColor: "#F5E6E0" }}>
              <div className="flex items-center gap-3">
                <label className="w-32 shrink-0 text-right text-xs font-medium">Amount *</label>
                <input type="number" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} placeholder="Enter amount" className="flex-1 h-8 text-xs border border-input bg-white px-2 rounded-sm" />
              </div>
              <div className="flex items-center gap-3">
                <label className="w-32 shrink-0 text-right text-xs font-medium">Payment Mode *</label>
                <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)} className="flex-1 h-8 text-xs border border-input bg-white px-2 rounded-sm">
                  <option value="">Select mode</option>
                  <option value="cash">Cash</option>
                  <option value={CASH_IN_BANK_MODE}>Cash in Bank</option>
                  <option value="card">Card</option>
                  <option value="upi">UPI</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="cheque">Cheque</option>
                </select>
              </div>
              <div className="flex items-center gap-3">
                <label className="w-32 shrink-0 text-right text-xs font-medium">Reference Number</label>
                <input value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} placeholder="Transaction/Cheque number" className="flex-1 h-8 text-xs border border-input bg-white px-2 rounded-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" size="sm" onClick={() => setShowAddPaymentDialog(false)}>Cancel</Button>
                <Button size="sm" onClick={submitPayment} disabled={isSubmittingPayment}>{isSubmittingPayment ? "Adding..." : "Add Payment"}</Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}
