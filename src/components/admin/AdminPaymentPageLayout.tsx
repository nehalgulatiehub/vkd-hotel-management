import { useState, useEffect, useRef, ReactNode } from "react";
import { AdminHeader } from "@/components/layout/AdminHeader";
import { Checkbox } from "@/components/ui/checkbox";
import { supabase } from "@/integrations/supabase/client";
import { format } from "date-fns";
import { useNavigate } from "react-router-dom";
import { useAuthContext } from "@/contexts/AuthContext";
import { TablePagination } from "@/components/ui/TablePagination";
import { usePagination } from "@/hooks/usePagination";
import { toast } from "sonner";
import { AdminViewPaymentDialog } from "@/components/admin/AdminViewPaymentDialog";
import { BookingDetailsDialog } from "@/components/booking/BookingDetailsDialog";
import { syncServiceTableOnApproval } from "@/utils/paymentSync";
import { reversePaymentOnRejection } from "@/utils/paymentSync";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ZoomableTable } from "@/components/ui/ZoomableTable";
import { formatDisplayDate } from "@/utils/dateFormat";
import { matchesPaymentDate, matchesPaymentReference, paymentSearchDate } from "@/utils/adminPaymentSearch";
import { isCashPaymentMode, matchesPaymentMode, paymentModeLabel } from "@/utils/paymentMode";
import { retryRead } from "@/integrations/supabase/retryRead";

type PaymentSearch = { range: { from: string; to: string } | null; creator: string };
const allPayments: PaymentSearch = { range: null, creator: "all" };

export interface PaymentWithDetails {
  id: string;
  amount: number;
  payment_mode: string | null;
  payment_date: string | null;
  reference_number: string | null;
  notes?: string | null;
  transporter?: { name: string } | null;
  approval_status: string | null;
  approved_at: string | null;
  created_at: string | null;
  booking: {
    id: string;
    booking_number: string;
    reference: string | null;
    created_at?: string | null;
    check_in_date: string;
    check_out_date: string;
    customer_name: string | null;
    contact_no: string | null;
    total_amount: number | null;
    adults: number | null;
    children: number | null;
    address: string | null;
    agent?: { name: string; company_name: string | null } | null;
  } | null;
  hotel_info?: { hotel_name: string | null; room_type: string | null; number_of_rooms?: number | null };
  created_by_profile?: { username: string | null; first_name: string | null; last_name: string | null } | null;
  city_info?: { name: string } | null;
}

interface AdminPaymentPageLayoutProps {
  title: string;
  paymentType?: string | string[];
  /** Payment types to exclude (e.g. service payments on the generic Booking pages) */
  excludePaymentTypes?: string[];
  approvalStatus: "pending" | "approved";
  serviceLabel?: string; // e.g. "Hotel" for the Hotel filter label, "Another Hotel" etc.
}

export default function AdminPaymentPageLayout({ title, paymentType, excludePaymentTypes, approvalStatus, serviceLabel }: AdminPaymentPageLayoutProps) {
  const { isAdmin, isAccount, user, loading: authLoading } = useAuthContext();
  const navigate = useNavigate();
  const [payments, setPayments] = useState<PaymentWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const paymentRequest = useRef(0);

  // Filter states
  const [searchWithDate, setSearchWithDate] = useState<"yes" | "no">("no");
  const [fromMonth, setFromMonth] = useState(String(new Date().getMonth() + 1));
  const [fromDay, setFromDay] = useState(String(new Date().getDate()));
  const [fromYear, setFromYear] = useState(String(new Date().getFullYear()));
  const [toMonth, setToMonth] = useState(String(new Date().getMonth() + 1));
  const [toDay, setToDay] = useState(String(new Date().getDate()));
  const [toYear, setToYear] = useState(String(new Date().getFullYear()));
  const [filterType, setFilterType] = useState("all");
  const [filterAgent, setFilterAgent] = useState("all");
  const [filterReference, setFilterReference] = useState("");
  const [filterHotel, setFilterHotel] = useState("all");
  const [filterRoom, setFilterRoom] = useState("all");
  const [filterUser, setFilterUser] = useState("all");
  const [filterPackage, setFilterPackage] = useState("all");
  const [searchCustomer, setSearchCustomer] = useState("");
  const [filterPaymentPlace, setFilterPaymentPlace] = useState("all");
  const [filterPaymentMode, setFilterPaymentMode] = useState("all");
  const [filterNFTCode, setFilterNFTCode] = useState("");

  const [selectedPayments, setSelectedPayments] = useState<Set<string>>(new Set());
  const [agents, setAgents] = useState<{ id: string; name: string }[]>([]);
  const [hotels, setHotels] = useState<{ id: string; name: string }[]>([]);
  const [rooms, setRooms] = useState<{ id: string; name: string }[]>([]);
  const [users, setUsers] = useState<{ id: string; name: string }[]>([]);
  const [cities, setCities] = useState<{ id: string; name: string }[]>([]);
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [rejectingPaymentId, setRejectingPaymentId] = useState<string | null>(null);
  const [rejectLoading, setRejectLoading] = useState(false);
  const [appliedSearch, setAppliedSearch] = useState(allPayments);
  const [restrictedCityIds, setRestrictedCityIds] = useState<Set<string>>(new Set());

  // View Booking Details dialog state
  const [showBookingDetailsDialog, setShowBookingDetailsDialog] = useState(false);
  const [detailBooking, setDetailBooking] = useState<any>(null);
  const [detailServiceType, setDetailServiceType] = useState<"safari" | "vehicle" | "hotel" | "volvo_dm" | "volvo_md">("safari");
  const [detailServiceData, setDetailServiceData] = useState<any>(null);
  const [showFullDetailsDialog, setShowFullDetailsDialog] = useState(false);
  const [fullDetailsData, setFullDetailsData] = useState<{ ownHotels: any[]; anotherHotels: any[]; safaris: any[]; vehicles: any[]; volvoDM: any[]; volvoMD: any[] }>({ ownHotels: [], anotherHotels: [], safaris: [], vehicles: [], volvoDM: [], volvoMD: [] });

  const canManage = isAdmin() || isAccount();
  const canSelectPayments = approvalStatus === "pending" || isAdmin();

  const handleViewPayment = (bookingId: string) => {
    setSelectedBookingId(bookingId);
    setShowPaymentDialog(true);
  };

  const handleViewBooking = async (bookingId: string) => {
    if (!bookingId) return;
    try {
      const { data: bookingData } = await supabase
        .from("bookings")
        .select("*, agents(name, company_name)")
        .eq("id", bookingId)
        .maybeSingle();
      if (!bookingData) { toast.error("Booking not found"); return; }

      const [hotelRes, safariRes, vehicleRes, volvoRes] = await Promise.all([
        supabase.from("hotel_bookings").select("*, own_hotels(name), another_hotels(name, cities(name))").eq("booking_id", bookingId),
        supabase.from("safari_bookings").select("*").eq("booking_id", bookingId),
        supabase.from("vehicle_bookings").select("*, transporters(name)").eq("booking_id", bookingId),
        supabase.from("volvo_bookings").select("*, transporters(name)").eq("booking_id", bookingId),
      ]);

      const ownHotels = (hotelRes.data || []).filter((h: any) => h.own_hotel_id);
      const anotherHotels = (hotelRes.data || []).filter((h: any) => h.hotel_id);
      const safaris = safariRes.data || [];
      const vehicles = vehicleRes.data || [];
      const normalize = (s: string) => s?.replace(/[-_ ]/g, "").toLowerCase() || "";
      const volvoDM = (volvoRes.data || []).filter((v: any) => normalize(v.route).includes("delhimanali"));
      const volvoMD = (volvoRes.data || []).filter((v: any) => normalize(v.route).includes("manalidelhi"));

      setDetailBooking(bookingData);
      setFullDetailsData({ ownHotels, anotherHotels, safaris, vehicles, volvoDM, volvoMD });
      setShowFullDetailsDialog(true);
    } catch (error) {
      console.error("Error fetching booking details:", error);
      toast.error("Failed to load booking details");
    }
  };

  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const days = Array.from({ length: 31 }, (_, i) => i + 1);

  const filteredPayments = payments.filter(payment => {
    const matchesCustomer = !searchCustomer ||
      payment.booking?.customer_name?.toLowerCase().includes(searchCustomer.toLowerCase()) ||
      payment.booking?.booking_number?.toLowerCase().includes(searchCustomer.toLowerCase());
    const matchesMode = filterPaymentMode === "all" || (filterPaymentMode === "cash"
      ? isCashPaymentMode(payment.payment_mode)
      : matchesPaymentMode(payment.payment_mode, filterPaymentMode));
    const matchesAgent = filterAgent === "all" || payment.booking?.agent?.name === filterAgent;
    const matchesHotel = filterHotel === "all" || payment.hotel_info?.hotel_name === filterHotel;
    const matchesRoom = filterRoom === "all" || payment.hotel_info?.room_type === filterRoom;
    const matchesPlace = filterPaymentPlace === "all" || payment.city_info?.name === filterPaymentPlace;
    const matchesReference = matchesPaymentReference(payment, filterReference, filterNFTCode);
    const matchesType = filterType === "all" ||
      (filterType === "agent" && payment.booking?.agent) ||
      (filterType === "direct" && !payment.booking?.agent);

    const matchesDate = matchesPaymentDate(payment, approvalStatus, appliedSearch.range);

    return matchesCustomer && matchesMode && matchesDate && matchesAgent && matchesHotel && matchesRoom && matchesPlace && matchesReference && matchesType;
  });

  const { paginatedItems, currentPage, totalPages, goToPage, resetPage, totalItems, startIndex, endIndex } = usePagination(filteredPayments, { itemsPerPage: 15 });
  const totalPaymentAmount = filteredPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

  useEffect(() => {
    if (!authLoading && canManage) {
      fetchPayments();
      fetchFilters();
      // Fetch city restrictions for account users
      if (isAccount() && !isAdmin() && user?.id) {
        supabase.from("account_city_restrictions").select("city_id").eq("user_id", user.id)
          .then(({ data }) => {
            setRestrictedCityIds(new Set((data || []).map((r: any) => r.city_id)));
          });
      }
    }
  }, [authLoading]);

  const fetchFilters = async () => {
    const hotelQuery = serviceLabel === "Another Hotel"
      ? supabase.from("another_hotels").select("id, name").order("name")
      : supabase.from("own_hotels").select("id, name").order("name");
    const [agentsRes, hotelsRes, profilesRes, citiesRes, roomsRes] = await Promise.all([
      supabase.from("agents").select("id, name").order("name"),
      hotelQuery,
      supabase.from("profiles").select("id, username, first_name").order("username"),
      supabase.from("cities").select("id, name").order("name"),
      supabase.from("rooms").select("id, room_type, room_number").order("room_type"),
    ]);
    if (agentsRes.data) setAgents(agentsRes.data);
    if (hotelsRes.data) setHotels(hotelsRes.data);
    if (profilesRes.data) setUsers(profilesRes.data.map(p => ({ id: p.id, name: p.username || p.first_name || "Unknown" })));
    if (citiesRes.data) setCities(citiesRes.data);
    if (roomsRes.data) setRooms(roomsRes.data.map(r => ({ id: r.id, name: r.room_type || r.room_number })));
  };

  const fetchPayments = async (search = appliedSearch) => {
    const request = ++paymentRequest.current;
    setLoading(true);
    setLoadFailed(false);
    try {
      const pageSize = 200;
      const fetchPage = (from: number) => retryRead(() => {
        let query = supabase
          .from("payments")
          .select(`id, amount, payment_mode, payment_date, reference_number, notes, approval_status, approved_at, created_at, created_by, city_id, hotel_id, transporter:transporters(name), direct_hotel:another_hotels!payments_hotel_id_fkey(name, city_id, cities(name)), booking:bookings(id, booking_number, reference, created_at, check_in_date, check_out_date, customer_name, contact_no, total_amount, adults, children, address, agent:agents(name, company_name))`)
          .eq("approval_status", approvalStatus);
        if (paymentType) {
          query = Array.isArray(paymentType)
            ? query.in("payment_type", paymentType)
            : query.eq("payment_type", paymentType);
        } else if (excludePaymentTypes?.length) {
          query = query.or(`payment_type.is.null,payment_type.not.in.(${excludePaymentTypes.join(",")})`);
        }
        if (search.creator !== "all") query = query.eq("created_by", search.creator);
        if (approvalStatus === "pending" && search.range) {
          query = query.gte("payment_date", search.range.from).lte("payment_date", search.range.to);
        }
        return query
          .order(approvalStatus === "approved" ? "approved_at" : "created_at", { ascending: false })
          .order("id")
          .range(from, from + pageSize - 1);
      });

      const data: NonNullable<Awaited<ReturnType<typeof fetchPage>>["data"]> = [];
      for (let offset = 0; ; offset += pageSize) {
        const result = await fetchPage(offset);
        if (request !== paymentRequest.current) return;
        if (result.error) throw result.error;
        const rows = result.data ?? [];
        data.push(...rows);
        if (rows.length < pageSize) break;
      }

      const bookingIds = [...new Set(data.flatMap(p => p.booking?.id ? [p.booking.id] : []))];
      let hotelBookingsMap: Record<string, any> = {};
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      if (bookingIds.length > 0) {
        const hotelPages = await Promise.all(
          Array.from({ length: Math.ceil(bookingIds.length / pageSize) }, (_, page) =>
            supabase.from("hotel_bookings")
              .select("booking_id, room_type, number_of_rooms, hotel:another_hotels(name), own_hotel:own_hotels(name)")
              .in("booking_id", bookingIds.slice(page * pageSize, (page + 1) * pageSize))
          )
        );
        const hotelError = hotelPages.find(result => result.error)?.error;
        if (hotelError) throw hotelError;
        const hotelBookings = hotelPages.flatMap(result => result.data || []);

        const roomIds = [...new Set((hotelBookings || []).map((hb: any) => hb.room_type).filter((rt: any) => rt && uuidRegex.test(rt)))];
        let roomsMap: Record<string, string> = {};
        if (roomIds.length > 0) {
          const { data: rooms } = await supabase.from("rooms").select("id, room_type, room_number").in("id", roomIds);
          roomsMap = (rooms || []).reduce((acc: Record<string, string>, r: any) => ({ ...acc, [r.id]: r.room_type || r.room_number }), {});
        }

        hotelBookings?.forEach((hb: any) => {
          const isUuid = hb.room_type && uuidRegex.test(hb.room_type);
          hotelBookingsMap[hb.booking_id] = {
            hotel_name: hb.hotel?.name || hb.own_hotel?.name || null,
            room_type: isUuid ? (roomsMap[hb.room_type] || hb.room_type) : hb.room_type || null,
            number_of_rooms: hb.number_of_rooms
          };
        });
      }

      const creatorIds = [...new Set((data || []).map((p: any) => p.created_by).filter(Boolean))];
      let profilesMap: Record<string, any> = {};
      if (creatorIds.length > 0) {
        const { data: profiles } = await supabase.from("profiles").select("id, username, first_name, last_name").in("id", creatorIds);
        profilesMap = (profiles || []).reduce((acc, p) => ({ ...acc, [p.id]: p }), {});
      }

      const cityIds = [...new Set((data || []).map((p: any) => p.city_id).filter(Boolean))];
      let citiesMap: Record<string, { name: string }> = {};
      if (cityIds.length > 0) {
        const { data: citiesData } = await supabase.from("cities").select("id, name").in("id", cityIds);
        citiesMap = (citiesData || []).reduce((acc, c) => ({ ...acc, [c.id]: { name: c.name } }), {});
      }

      const paymentsWithDetails = (data || []).map((p: any) => ({
        ...p,
        hotel_info: hotelBookingsMap[p.booking?.id] || (p.direct_hotel ? { hotel_name: p.direct_hotel.name, room_type: null, number_of_rooms: null } : null),
        created_by_profile: p.created_by ? profilesMap[p.created_by] : null,
        city_info: p.city_id ? citiesMap[p.city_id] : (p.direct_hotel?.cities || null),
      }));

      if (request === paymentRequest.current) setPayments(paymentsWithDetails as PaymentWithDetails[]);
    } catch (error) {
      if (request === paymentRequest.current) {
        console.error("Error fetching payments:", error);
        setLoadFailed(true);
      }
    } finally {
      if (request === paymentRequest.current) setLoading(false);
    }
  };

  const handleSearch = () => {
    let range: PaymentSearch["range"] = null;
    if (searchWithDate === "yes") {
      const from = paymentSearchDate(fromYear, fromMonth, fromDay);
      const to = paymentSearchDate(toYear, toMonth, toDay);
      if (!from || !to || from > to) {
        toast.error("Enter a valid date range, with From on or before To");
        return;
      }
      range = { from, to };
    }
    const search = { range, creator: filterUser };
    setAppliedSearch(search);
    resetPage();
    setSelectedPayments(new Set());
    void fetchPayments(search);
  };
  const handleViewAll = () => {
    setSearchWithDate("no");
    setFilterType("all");
    setFilterAgent("all");
    setFilterReference("");
    setFilterHotel("all");
    setFilterRoom("all");
    setFilterUser("all");
    setFilterPackage("all");
    setSearchCustomer("");
    setFilterPaymentPlace("all");
    setFilterPaymentMode("all");
    setFilterNFTCode("");
    setAppliedSearch(allPayments);
    resetPage();
    setSelectedPayments(new Set());
    void fetchPayments(allPayments);
  };

  const handleSelectPayment = (paymentId: string, checked: boolean) => {
    setSelectedPayments(prev => { const newSet = new Set(prev); checked ? newSet.add(paymentId) : newSet.delete(paymentId); return newSet; });
  };
  const handleSelectAll = (checked: boolean) => { setSelectedPayments(checked ? new Set(paginatedItems.map(p => p.id)) : new Set()); };

  const handleBulkApproval = async (status: "approved" | "rejected") => {
    if (selectedPayments.size === 0) { toast.error("Please select at least one payment"); return; }
    try {
      // Account users: can approve all modes EXCEPT cash for restricted cities
      if (status === "approved" && isAccount() && !isAdmin() && restrictedCityIds.size > 0) {
        const { data: rawPayments } = await supabase.from("payments").select("id, city_id, payment_mode, booking_id").in("id", Array.from(selectedPayments));
        const cashPayments = (rawPayments || []).filter(p => isCashPaymentMode(p.payment_mode));
        
        if (cashPayments.length > 0) {
          // Resolve city_id for payments that don't have it set - check hotel_bookings
          const needsCityLookup = cashPayments.filter(p => !p.city_id && p.booking_id);
          if (needsCityLookup.length > 0) {
            const bookingIds = [...new Set(needsCityLookup.map(p => p.booking_id).filter(Boolean))];
            const { data: hotelBookings } = await supabase
              .from("hotel_bookings")
              .select("booking_id, hotel:another_hotels(city_id)")
              .in("booking_id", bookingIds as string[]);
            const bookingCityMap: Record<string, string> = {};
            (hotelBookings || []).forEach((hb: any) => {
              if (hb.hotel?.city_id && hb.booking_id) bookingCityMap[hb.booking_id] = hb.hotel.city_id;
            });
            cashPayments.forEach(p => {
              if (!p.city_id && p.booking_id && bookingCityMap[p.booking_id]) {
                (p as any).resolved_city_id = bookingCityMap[p.booking_id];
              }
            });
          }
          
          const blockedPayments = cashPayments.filter(p => {
            const cityId = p.city_id || (p as any).resolved_city_id;
            return cityId && restrictedCityIds.has(cityId);
          });
          if (blockedPayments.length > 0) {
            const blockedCityNames = [...new Set(blockedPayments.map(bp => {
              const cityId = bp.city_id || (bp as any).resolved_city_id;
              const city = cities.find(c => c.id === cityId);
              return city?.name || "Unknown";
            }))];
            toast.error(`You cannot approve Cash payments for restricted cities: ${blockedCityNames.join(", ")}`);
            return;
          }
        }
      }

      const { data: updated, error } = await supabase.from("payments")
        .update({ approval_status: status, approved_by: user?.id, approved_at: new Date().toISOString() })
        .in("id", Array.from(selectedPayments))
        .eq("approval_status", "pending")
        .select("id, amount, booking_id, payment_type");
      if (error) throw error;

      if (status === "approved") await syncServiceTableOnApproval(updated || []);
      const changed = updated?.length ?? 0;
      if (changed > 0) toast.success(`${changed} payment(s) ${status} successfully`);
      if (changed < selectedPayments.size) toast.error("Some selected payments were already changed. The list has been refreshed.");
      setSelectedPayments(new Set());
      fetchPayments();
    } catch (error) { toast.error("Failed to update payments"); }
  };

  const handleBulkReject = async () => {
    if (!isAdmin()) return;
    if (selectedPayments.size === 0) { toast.error("Please select at least one payment"); return; }
    try {
      const { data: paymentDetails } = await supabase
        .from("payments")
        .select("id, amount, booking_id, payment_type")
        .in("id", Array.from(selectedPayments));

      const { error } = await supabase.from("payments").update({ approval_status: "pending", approved_at: null, approved_by: null }).in("id", Array.from(selectedPayments));
      if (error) throw error;

      if (paymentDetails) {
        await reversePaymentOnRejection(paymentDetails);
      }

      toast.success(`${selectedPayments.size} payment(s) rejected and reverted to pending`);
      setSelectedPayments(new Set());
      fetchPayments();
    } catch (error) { toast.error("Failed to reject payments"); }
  };

  const handleRejectPayment = async () => {
    if (!isAdmin() || !rejectingPaymentId) return;
    setRejectLoading(true);
    try {
      const { data: paymentData } = await supabase
        .from("payments")
        .select("id, amount, booking_id, payment_type")
        .eq("id", rejectingPaymentId)
        .single();

      const { error } = await supabase.from("payments").update({ approval_status: "pending", approved_at: null, approved_by: null }).eq("id", rejectingPaymentId);
      if (error) throw error;

      if (paymentData) {
        await reversePaymentOnRejection([paymentData]);
      }

      toast.success("Payment reverted to pending status");
      fetchPayments();
    } catch (error) { toast.error("Failed to reject payment"); } finally { setRejectLoading(false); setRejectingPaymentId(null); }
  };

  if (authLoading) return <div className="min-h-screen"><AdminHeader title={title} /><main className="p-4"><div className="py-8 text-center text-muted-foreground">Loading...</div></main></div>;
  if (!canManage) return <div className="min-h-screen"><AdminHeader title={title} /><main className="p-4"><div className="py-8 text-center text-muted-foreground">Access denied.</div></main></div>;

  const dateColumnLabel = approvalStatus === "approved" ? "Approve Date" : "Payment Date";
  const statusLabel = approvalStatus === "approved" ? "Approved" : "Pending";
  const hotelFilterLabel = serviceLabel || "Hotel";

  const sty = { border: "1px solid #999", padding: "2px 4px", fontSize: 11, fontFamily: "Arial, Helvetica, sans-serif", minWidth: 0 } as React.CSSProperties;
  const filterRowStyle: React.CSSProperties = { display: "grid", width: "100%", gap: "6px 16px", padding: "4px 10px", alignItems: "center", boxSizing: "border-box" };
  const filterFieldStyle: React.CSSProperties = { display: "flex", alignItems: "center", gap: 4, minWidth: 0, width: "100%" };

  return (
    <div style={{ padding: 12, fontFamily: "Arial, Helvetica, sans-serif", fontSize: 11 }}>
      <div style={{ fontSize: 13, fontWeight: "bold", marginBottom: 8, color: "#333" }}>📋 {title}</div>

      {/* Maroon Search Header */}
      <div style={{ backgroundColor: "#b44a50", color: "#fff", padding: "4px 10px", fontSize: 11, fontWeight: "bold", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span>Search</span>
        <span onClick={handleViewAll} style={{ color: "#fff", cursor: "pointer", textDecoration: "underline", fontSize: 11 }}>View All Records</span>
      </div>

      <div style={{ border: "1px solid #ccc", borderTop: "none", backgroundColor: "#fff", fontSize: 11, width: "100%", boxSizing: "border-box" }}>
            <div style={{ ...filterRowStyle, gridTemplateColumns: "auto auto 1fr", borderBottom: "1px solid #ccc" }}>
              <div style={filterFieldStyle}>
                <label style={{ fontSize: 11 }}>From :</label>
                <select aria-label="From month" value={fromMonth} onChange={e => setFromMonth(e.target.value)} style={{ ...sty, width: 60 }}>
                  {months.map((m, i) => <option key={i} value={String(i + 1)}>{m}</option>)}
                </select>
                <select aria-label="From day" value={fromDay} onChange={e => setFromDay(e.target.value)} style={{ ...sty, width: 45 }}>
                  {days.map(d => <option key={d} value={String(d)}>{d}</option>)}
                </select>
                <input type="text" aria-label="From year" value={fromYear} onChange={e => setFromYear(e.target.value)} style={{ ...sty, width: 50 }} />
              </div>
              <div style={filterFieldStyle}>
                <label style={{ fontSize: 11 }}>To :</label>
                <select aria-label="To month" value={toMonth} onChange={e => setToMonth(e.target.value)} style={{ ...sty, width: 60 }}>
                  {months.map((m, i) => <option key={i} value={String(i + 1)}>{m}</option>)}
                </select>
                <select aria-label="To day" value={toDay} onChange={e => setToDay(e.target.value)} style={{ ...sty, width: 45 }}>
                  {days.map(d => <option key={d} value={String(d)}>{d}</option>)}
                </select>
                <input type="text" aria-label="To year" value={toYear} onChange={e => setToYear(e.target.value)} style={{ ...sty, width: 50 }} />
              </div>
              <div style={filterFieldStyle}>
                <label style={{ fontSize: 11 }}>Search with Date :</label>
                <label style={{ fontSize: 11, display: "flex", alignItems: "center", gap: 2 }}><input type="radio" name="searchDate" checked={searchWithDate === "yes"} onChange={() => setSearchWithDate("yes")} style={{ width: 12, height: 12 }} /> YES</label>
                <label style={{ fontSize: 11, display: "flex", alignItems: "center", gap: 2 }}><input type="radio" name="searchDate" checked={searchWithDate === "no"} onChange={() => setSearchWithDate("no")} style={{ width: 12, height: 12 }} /> NO</label>
              </div>
            </div>
            <div style={{ ...filterRowStyle, gridTemplateColumns: "repeat(3, minmax(0, 1fr))", borderBottom: "1px solid #ccc" }}>
              <div style={filterFieldStyle}>
                <label style={{ fontSize: 11 }}>Type :</label>
                <select value={filterType} onChange={e => setFilterType(e.target.value)} style={{ ...sty, flex: 1 }}>
                  <option value="all">--Select--</option><option value="agent">Agent</option><option value="direct">Direct</option>
                </select>
              </div>
              <div style={filterFieldStyle}>
                <label style={{ fontSize: 11 }}>Agent Name :</label>
                <select value={filterAgent} onChange={e => setFilterAgent(e.target.value)} style={{ ...sty, flex: 1 }}>
                  <option value="all">--Select--</option>
                  {agents.map(a => <option key={a.id} value={a.name}>{a.name}</option>)}
                </select>
              </div>
              <div style={filterFieldStyle}>
                <label style={{ fontSize: 11 }}>Reference :</label>
                <input type="text" aria-label="Reference" value={filterReference} onChange={e => setFilterReference(e.target.value)} style={{ ...sty, flex: 1 }} />
              </div>
            </div>
            <div style={{ ...filterRowStyle, gridTemplateColumns: "repeat(3, minmax(0, 1fr))", borderBottom: "1px solid #ccc" }}>
              <div style={filterFieldStyle}>
                <label style={{ fontSize: 11 }}>{hotelFilterLabel} :</label>
                <select value={filterHotel} onChange={e => setFilterHotel(e.target.value)} style={{ ...sty, flex: 1 }}>
                  <option value="all">--Select--</option>
                  {hotels.map(h => <option key={h.id} value={h.name}>{h.name}</option>)}
                </select>
              </div>
              <div style={filterFieldStyle}>
                <label style={{ fontSize: 11 }}>Room :</label>
                <select value={filterRoom} onChange={e => setFilterRoom(e.target.value)} style={{ ...sty, flex: 1 }}>
                  <option value="all">--Select--</option>
                  {rooms.map(r => <option key={r.id} value={r.name}>{r.name}</option>)}
                </select>
              </div>
              <div style={filterFieldStyle}>
                <label style={{ fontSize: 11 }}>User :</label>
                <select aria-label="User" value={filterUser} onChange={e => setFilterUser(e.target.value)} style={{ ...sty, flex: 1 }}>
                  <option value="all">All users</option>
                  {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </div>
            </div>
            <div style={{ ...filterRowStyle, gridTemplateColumns: "repeat(3, minmax(0, 1fr))", borderBottom: "1px solid #ccc" }}>
              <div style={filterFieldStyle}>
                <label style={{ fontSize: 11 }}>Package :</label>
                <select value={filterPackage} onChange={e => setFilterPackage(e.target.value)} style={{ ...sty, flex: 1 }}>
                  <option value="all">--Select--</option>
                </select>
              </div>
              <div style={filterFieldStyle}>
                <label style={{ fontSize: 11 }}>Customer :</label>
                <input type="text" value={searchCustomer} onChange={e => setSearchCustomer(e.target.value)} style={{ ...sty, flex: 1 }} />
              </div>
              <div style={filterFieldStyle}>
                <label style={{ fontSize: 11 }}>Payment Place :</label>
                <select aria-label="Payment Place" value={filterPaymentPlace} onChange={e => setFilterPaymentPlace(e.target.value)} style={{ ...sty, flex: 1 }}>
                  <option value="all">Select Place</option>
                  {cities.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </div>
            </div>
            <div style={{ ...filterRowStyle, gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) auto" }}>
              <div style={filterFieldStyle}>
                <label style={{ fontSize: 11 }}>Payment Mode :</label>
                <select aria-label="Payment Mode" value={filterPaymentMode} onChange={e => setFilterPaymentMode(e.target.value)} style={{ ...sty, flex: 1 }}>
                  <option value="all">---Select Mode---</option>
                  <option value="cash">Cash in Hand</option><option value="cash in hand">Cash In Hand (Legacy)</option>
                  <option value="Cash in Bank">Cash in Bank</option>
                  <option value="upi">UPI</option><option value="net banking">Net Banking</option>
                  <option value="credit card">Credit Card</option><option value="cheque">Cheque</option>
                </select>
              </div>
              <div style={filterFieldStyle}>
                <label style={{ fontSize: 11 }}>NFT Code :</label>
                <input type="text" aria-label="NFT Code" value={filterNFTCode} onChange={e => setFilterNFTCode(e.target.value)} style={{ ...sty, flex: 1 }} />
              </div>
              <button onClick={handleSearch} style={{ border: "1px solid #888", padding: "2px 12px", fontSize: 11, backgroundColor: "#f5f5f5", cursor: "pointer", height: 22 }}>Search</button>
            </div>
          </div>

        {/* Table Section */}
        {loading ? (
          <div style={{ textAlign: "center", padding: "20px 8px", color: "#999", fontSize: 11 }}>Loading...</div>
        ) : loadFailed ? (
          <div role="alert" className="py-5 text-center">Couldn’t load payments.{" "}<button type="button" className="underline" onClick={() => void fetchPayments()}>Try again</button></div>
        ) : paginatedItems.length === 0 ? (
          <div style={{ textAlign: "center", padding: "20px 8px", color: "#999", fontSize: 11 }}>No {statusLabel.toLowerCase()} payments found.</div>
        ) : (
          <>
          <ZoomableTable style={{ border: "1px solid #ccc", borderTop: "none" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, fontFamily: "Arial, Helvetica, sans-serif" }}>
              <thead>
                <tr style={{ backgroundColor: "#c47a7e", color: "#fff", fontWeight: "bold" }}>
                  {["S.No.","Booking","Customer Name","Package","Payment","Payment Mode",dateColumnLabel,"User","Status"].map(h => (
                    <th key={h} style={{ border: "1px solid #a88", padding: "5px 8px", textAlign: "left", fontWeight: "bold", fontSize: 11, color: "#fff" }}>{h}</th>
                  ))}
                  {canSelectPayments && <th style={{ border: "1px solid #a88", padding: "5px 8px", textAlign: "center", fontWeight: "bold", fontSize: 11, color: "#fff" }}>
                    <input type="checkbox" checked={paginatedItems.length > 0 && selectedPayments.size === paginatedItems.length} onChange={e => handleSelectAll(e.target.checked)} />
                  </th>}
                  <th style={{ border: "1px solid #a88", padding: "5px 8px", textAlign: "left", fontWeight: "bold", fontSize: 11, color: "#fff" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {paginatedItems.map((payment, index) => (
                  <tr key={payment.id} style={{ backgroundColor: index % 2 === 0 ? "#fff" : "#f6f0f0" }}>
                    <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top" }}>{startIndex + index}</td>
                    <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top" }}>
                      <div>Booking: {payment.booking?.created_at ? format(new Date(payment.booking.created_at), "dd/MM/yyyy") : ""}</div>
                      <div>Check-in: {payment.booking?.check_in_date ? format(new Date(payment.booking.check_in_date), "dd/MM/yyyy") : "-"}</div>
                      <div>Check-out: {payment.booking?.check_out_date ? format(new Date(payment.booking.check_out_date), "dd/MM/yyyy") : "-"}</div>
                      <div>No. of Rooms: {payment.hotel_info?.number_of_rooms || 0}</div>
                      <div>{payment.booking?.adults || 0} Adult Children</div>
                      <div>Price: Rs. {payment.booking?.total_amount?.toLocaleString("en-IN") || 0}/-</div>
                    </td>
                    <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top" }}>
                      <div style={{ fontWeight: 500 }}>{payment.booking?.customer_name || "N/A"}</div>
                      <div>Contact No.: {payment.booking?.contact_no || ""}</div>
                      <div>Place : {payment.city_info?.name || payment.booking?.address || ""}</div>
                    </td>
                    <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top" }}>
                      {!payment.booking && payment.transporter ? (
                        <>
                          <div>Transporter : {payment.transporter.name}</div>
                          {payment.notes && <div>{payment.notes}</div>}
                        </>
                      ) : (
                        <>
                          <div>Agent :{payment.booking?.agent?.name || ""}</div>
                          <div>Hotel : {payment.hotel_info?.hotel_name || ""}</div>
                          <div>Room : {payment.hotel_info?.room_type || ""}</div>
                        </>
                      )}
                    </td>
                    <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top", fontWeight: 500 }}>Rs. {payment.amount?.toLocaleString("en-IN") || 0}/-</td>
                    <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top" }}>
                      <div>{paymentModeLabel(payment.payment_mode)}</div>
                      {payment.reference_number && <div>Code={payment.reference_number}</div>}
                    </td>
                    <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top" }}>
                      {approvalStatus === "approved"
                        ? (payment.approved_at ? format(new Date(payment.approved_at), "yyyy-MM-dd") : "N/A")
                        : formatDisplayDate(payment.payment_date, "N/A")
                      }
                    </td>
                    <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top" }}>{payment.created_by_profile?.username || payment.created_by_profile?.first_name || "N/A"}</td>
                    <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top" }}>{statusLabel}</td>
                    {canSelectPayments && <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, verticalAlign: "top", textAlign: "center" }}>
                      <input type="checkbox" checked={selectedPayments.has(payment.id)} onChange={e => handleSelectPayment(payment.id, e.target.checked)} />
                    </td>}
                    <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, verticalAlign: "top" }}>
                      {[
                        ...(payment.booking ? [{ label: "View Booking", fn: () => handleViewBooking(payment.booking.id) }] : []),
        ...(approvalStatus === "pending" ? [{ label: "Approved", fn: async () => {
          if (payment.id) {
            // Account users: block cash approval only for restricted cities
            if (isAccount() && !isAdmin() && isCashPaymentMode(payment.payment_mode) && restrictedCityIds.size > 0) {
              const { data: rawPay } = await supabase.from("payments").select("city_id, booking_id").eq("id", payment.id).single();
              let resolvedCityId = rawPay?.city_id;
              // If city_id is null, resolve from hotel booking
              if (!resolvedCityId && rawPay?.booking_id) {
                const { data: hb } = await supabase
                  .from("hotel_bookings")
                  .select("hotel:another_hotels(city_id)")
                  .eq("booking_id", rawPay.booking_id)
                  .limit(1)
                  .maybeSingle();
                resolvedCityId = (hb as any)?.hotel?.city_id || null;
              }
              if (resolvedCityId && restrictedCityIds.has(resolvedCityId)) {
                const cityName = cities.find(c => c.id === resolvedCityId)?.name || "this city";
                toast.error(`You cannot approve Cash payments for restricted city: ${cityName}`);
                return;
              }
            }
            try {
              const { data: updated, error } = await supabase.from("payments")
                .update({ approval_status: "approved", approved_by: user?.id, approved_at: new Date().toISOString() })
                .eq("id", payment.id).eq("approval_status", "pending")
                .select("id, amount, booking_id, payment_type").maybeSingle();
              if (error) throw error;
              if (updated) {
                await syncServiceTableOnApproval([updated]);
                toast.success("Payment approved successfully");
              } else {
                toast.error("This payment was already changed. The list has been refreshed.");
              }
              fetchPayments();
            } catch { toast.error("Failed to approve payment"); }
          }
        }}] : []),
                        ...(payment.booking ? [
                          { label: "View Payment", fn: () => handleViewPayment(payment.booking.id) },
                          { label: "View Refund Payment", fn: () => navigate(`/admin/refund-payments?id=${payment.booking.id}`) },
                        ] : []),
                      ].map((a, i) => (
                        <span key={i} onClick={a.fn} style={{ color: "#0066cc", cursor: "pointer", fontSize: 10, display: "block" }} onMouseEnter={(e) => (e.currentTarget.style.textDecoration = "underline")} onMouseLeave={(e) => (e.currentTarget.style.textDecoration = "none")}>{a.label}</span>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ZoomableTable>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 10px", borderTop: "1px solid #ddd" }}>
              <div style={{ fontSize: 11, fontWeight: "bold" }}>Total Payment: Rs. {totalPaymentAmount.toLocaleString("en-IN")}/-</div>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <TablePagination currentPage={currentPage} totalPages={totalPages} onPageChange={goToPage} totalItems={totalItems} startIndex={startIndex} endIndex={endIndex} />
                {approvalStatus === "pending" && (
                  <div style={{ display: "flex", gap: 6 }}>
                    <button onClick={() => handleBulkApproval("approved")} disabled={selectedPayments.size === 0} style={{ border: "1px solid #888", padding: "2px 12px", fontSize: 11, backgroundColor: "#4CAF50", color: "#fff", cursor: selectedPayments.size === 0 ? "not-allowed" : "pointer", opacity: selectedPayments.size === 0 ? 0.5 : 1 }}>Approved ({selectedPayments.size})</button>
                    <button onClick={() => handleBulkApproval("rejected")} disabled={selectedPayments.size === 0} style={{ border: "1px solid #888", padding: "2px 12px", fontSize: 11, backgroundColor: "#c00", color: "#fff", cursor: selectedPayments.size === 0 ? "not-allowed" : "pointer", opacity: selectedPayments.size === 0 ? 0.5 : 1 }}>Reject ({selectedPayments.size})</button>
                  </div>
                )}
                {approvalStatus === "approved" && isAdmin() && (
                  <div style={{ display: "flex", gap: 6 }}>
                    <button onClick={handleBulkReject} disabled={selectedPayments.size === 0} style={{ border: "1px solid #888", padding: "2px 12px", fontSize: 11, backgroundColor: "#c00", color: "#fff", cursor: selectedPayments.size === 0 ? "not-allowed" : "pointer", opacity: selectedPayments.size === 0 ? 0.5 : 1 }}>Reject ({selectedPayments.size})</button>
                  </div>
                )}
              </div>
            </div>
          </>
        )}

      <AdminViewPaymentDialog
        open={showPaymentDialog}
        onOpenChange={setShowPaymentDialog}
        bookingId={selectedBookingId}
        onPaymentUpdated={() => void fetchPayments()}
      />

      {/* Full Booking Details Dialog */}
      <Dialog open={showFullDetailsDialog} onOpenChange={setShowFullDetailsDialog}>
        <DialogContent className="max-w-xl max-h-[80vh] overflow-auto p-0 rounded-lg">
          <DialogHeader className="px-4 py-3" style={{ backgroundColor: "#b44a50" }}>
            <DialogTitle className="text-white text-sm font-semibold">View Booking Details</DialogTitle>
          </DialogHeader>
          {detailBooking && (
            <div className="p-4">
              <div className="border border-gray-400 rounded" style={{ backgroundColor: "#f6f0f0" }}>
                <div className="p-4 text-[12px]">
                  <table className="w-full">
                    <tbody>
                      <tr><td className="pr-4 py-0.5" style={{ width: "45%" }}>Type :</td><td className="py-0.5">{detailBooking.booking_type === "agent" ? "Agent" : "Direct"}</td></tr>
                      <tr><td className="pr-4 py-0.5">Reference :</td><td className="py-0.5">{detailBooking.reference || detailBooking.notes || "-"}</td></tr>
                      <tr><td className="pr-4 py-0.5">Email-Id :</td><td className="py-0.5">{detailBooking.email || "-"}</td></tr>
                      <tr><td className="pr-4 py-0.5">Customer Name :</td><td className="py-0.5">{detailBooking.customer_name || "-"}</td></tr>
                      <tr><td className="pr-4 py-0.5">Contact No :</td><td className="py-0.5">{detailBooking.contact_no || "-"}</td></tr>
                      <tr><td className="pr-4 py-0.5">No. of People :</td><td className="py-0.5">{detailBooking.adults || 0} Adult {detailBooking.children || 0} Children</td></tr>
                      <tr><td className="pr-4 py-0.5">Booking From :</td><td className="py-0.5">{detailBooking.check_in_date ? format(new Date(detailBooking.check_in_date), "dd/MM/yyyy") : "-"}</td></tr>
                      <tr><td className="pr-4 py-0.5">Booking To :</td><td className="py-0.5">{detailBooking.check_out_date ? format(new Date(detailBooking.check_out_date), "dd/MM/yyyy") : "-"}</td></tr>

                      {fullDetailsData.ownHotels.map((h: any, i: number) => (
                        <BookingServiceRows key={`own-${i}`} label="Hotel" data={[
                          ["Hotel Name :", h.own_hotels?.name],
                          ["Number of Rooms :", h.number_of_rooms],
                          ["Room Name :", h.room_type],
                          ["Hotel Check In :", h.check_in_date ? format(new Date(h.check_in_date), "dd/MM/yyyy") : "-"],
                          ["Hotel Check Out :", h.check_out_date ? format(new Date(h.check_out_date), "dd/MM/yyyy") : "-"],
                          ["Room Selling Price :", `Rs. ${(h.total_amount || 0).toLocaleString("en-IN")}/-`],
                        ]} />
                      ))}
                      {fullDetailsData.anotherHotels.map((h: any, i: number) => (
                        <BookingServiceRows key={`another-${i}`} label="Another Hotel" data={[
                          ["Another Hotel Name :", h.another_hotels?.name],
                          ["Number of Rooms :", h.number_of_rooms],
                          ["Room Type :", h.room_type],
                          ["Hotel Check In :", h.check_in_date ? format(new Date(h.check_in_date), "dd/MM/yyyy") : "-"],
                          ["Hotel Check Out :", h.check_out_date ? format(new Date(h.check_out_date), "dd/MM/yyyy") : "-"],
                          ["Room Booking Price :", `Rs. ${(h.room_rate || 0).toLocaleString("en-IN")}/-`],
                          ["Room Selling Price :", `Rs. ${(h.total_amount || 0).toLocaleString("en-IN")}/-`],
                        ]} />
                      ))}
                      {fullDetailsData.safaris.map((s: any, i: number) => (
                        <BookingServiceRows key={`safari-${i}`} label="Safari" data={[
                          ["Safari Name :", s.safari_name],
                          ["Safari Date :", s.safari_date ? format(new Date(s.safari_date), "dd/MM/yyyy") : "-"],
                          ["No of Persons :", s.number_of_persons],
                          ["Safari Booking Price :", `Rs. ${(s.rate_per_person || 0).toLocaleString("en-IN")}/-`],
                          ["Safari Selling Price :", `Rs. ${(s.total_amount || 0).toLocaleString("en-IN")}/-`],
                        ]} />
                      ))}
                      {fullDetailsData.vehicles.map((v: any, i: number) => (
                        <BookingServiceRows key={`vehicle-${i}`} label="Another Vehicle" data={[
                          ["Vehicle Details :", v.vehicle_type],
                          ["Vehicle Selling Price :", `Rs. ${(v.total_amount || 0).toLocaleString("en-IN")}/-`],
                          ["Vehicle Booking Price :", `Rs. ${(v.rate || 0).toLocaleString("en-IN")}/-`],
                          ["Transporter :", v.transporters?.name],
                          ["Vehicle Journey Date :", v.pickup_date ? format(new Date(v.pickup_date), "dd/MM/yyyy") : "-"],
                        ]} />
                      ))}
                      {fullDetailsData.volvoDM.map((v: any, i: number) => (
                        <BookingServiceRows key={`dm-${i}`} label="Delhi - Manali" data={[
                          ["No. of Tickets :", v.number_of_seats],
                          ["Ticket No. :", v.ticket_number],
                          ["Seat No. :", v.seat_numbers],
                          ["Transporter :", v.transporters?.name],
                          ["Volvo Journey Date :", v.travel_date ? format(new Date(v.travel_date), "dd/MM/yyyy") : "-"],
                          ["Volvo Booking Price :", `Rs. ${(v.rate_per_seat || 0).toLocaleString("en-IN")}/-`],
                          ["Volvo Selling Price :", `Rs. ${(v.total_amount || 0).toLocaleString("en-IN")}/-`],
                        ]} />
                      ))}
                      {fullDetailsData.volvoMD.map((v: any, i: number) => (
                        <BookingServiceRows key={`md-${i}`} label="Manali - Delhi" data={[
                          ["No. of Tickets :", v.number_of_seats],
                          ["Ticket No. :", v.ticket_number],
                          ["Seat No. :", v.seat_numbers],
                          ["Transporter :", v.transporters?.name],
                          ["Volvo Journey Date :", v.travel_date ? format(new Date(v.travel_date), "dd/MM/yyyy") : "-"],
                          ["Volvo Booking Price :", `Rs. ${(v.rate_per_seat || 0).toLocaleString("en-IN")}/-`],
                          ["Volvo Selling Price :", `Rs. ${(v.total_amount || 0).toLocaleString("en-IN")}/-`],
                        ]} />
                      ))}

                      <tr><td className="pr-4 py-0.5">Date :</td><td className="py-0.5">{detailBooking.created_at ? format(new Date(detailBooking.created_at), "dd/MM/yyyy") : "-"}</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
          <div className="px-4 py-2" style={{ backgroundColor: "#b44a50" }}>
            <span className="text-white text-[11px]">&nbsp;</span>
          </div>
        </DialogContent>
      </Dialog>

      {approvalStatus === "approved" && (
        <AlertDialog open={!!rejectingPaymentId} onOpenChange={() => setRejectingPaymentId(null)}>
          <AlertDialogContent>
            <AlertDialogHeader><AlertDialogTitle>Reject Payment</AlertDialogTitle><AlertDialogDescription>Are you sure you want to reject this payment? It will be reverted to pending status.</AlertDialogDescription></AlertDialogHeader>
            <AlertDialogFooter><AlertDialogCancel disabled={rejectLoading}>Cancel</AlertDialogCancel><AlertDialogAction onClick={handleRejectPayment} disabled={rejectLoading} className="bg-red-600 hover:bg-red-700">{rejectLoading ? "Rejecting..." : "Reject"}</AlertDialogAction></AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}

function BookingServiceRows({ label, data }: { label: string; data: [string, any][] }) {
  return (
    <>
      <tr><td colSpan={2} className="font-bold pt-2 pb-1">{label} :</td></tr>
      {data.map(([k, v], i) => (
        <tr key={i}><td className="pr-4 py-0.5" style={{ width: "45%" }}>{k}</td><td className="py-0.5">{v || "-"}</td></tr>
      ))}
    </>
  );
}
