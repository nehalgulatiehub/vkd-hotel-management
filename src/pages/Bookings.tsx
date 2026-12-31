import { formatBookingDate } from "@/utils/dateFormat";
import { parseHotelNotes, serializeHotelNotes, parseVolvoDetails, serializeVolvoDetails } from "@/utils/bookingNotes";
import { findSavedVolvoLegs, getSavedSafariJourneyDate, missingBookingServiceDate } from "@/utils/bookingServiceDates";
import { paymentBalance } from "@/utils/paymentBalance";
import { DateInput } from "@/components/ui/DateInput";
import { LegacyDatePicker } from "@/components/ui/LegacyDatePicker";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Plus, Search, Trash2 } from "lucide-react";
import { AdminViewPaymentDialog } from "@/components/admin/AdminViewPaymentDialog";
import { UserViewPaymentDialog } from "@/components/booking/UserViewPaymentDialog";
import { PaymentModeOptions } from "@/components/payment/PaymentModeOptions";
import { paymentModeLabel } from "@/utils/paymentMode";
import { isOwnHotelPayment } from "@/utils/paymentCategories";
import { ZoomableTable } from "@/components/ui/ZoomableTable";
import { retryRead } from "@/integrations/supabase/retryRead";
import { useQuery } from "@tanstack/react-query";

// Type for another hotel entry
interface AnotherHotelEntry {
  hotel_id: string;
  num_rooms: string;
  room_type: string;
  check_in: string;
  check_out: string;
  booking_price: string;
  selling_price: string;
  note: string;
}

// Type for additional vehicle entry
interface VehicleEntry {
  details: string;
  transporter_id: string;
  booking_price: string;
  selling_price: string;
  booking_date: string;
  journey_date: string;
  note: string;
}
const emptyVehicleEntry: VehicleEntry = {
  details: "",
  transporter_id: "",
  booking_price: "",
  selling_price: "",
  booking_date: "",
  journey_date: "",
  note: ""
};

const getTodayIso = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const getTomorrowIso = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const toYMD = (val: any): string => {
  if (!val) return "";
  if (typeof val === "string") {
    const match = val.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (match) {
      return `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
    }
  }
  const d = new Date(val);
  if (isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const getInitialBookingFilters = () => {
  const now = new Date();
  return {
    fromMonth: String(now.getMonth() + 1).padStart(2, "0"),
    fromDay: String(now.getDate()).padStart(2, "0"),
    fromYear: String(now.getFullYear()),
    toMonth: String(now.getMonth() + 1).padStart(2, "0"),
    toDay: String(now.getDate()).padStart(2, "0"),
    toYear: String(now.getFullYear()),
    type: "",
    agentName: "",
    hotel: "",
    room: "",
    package: "",
    customer: "",
    reference: "",
    user: "",
    chequeNo: "",
    contact: "",
    email: "",
    searchWithDate: false
  };
};

import { usePagination } from "@/hooks/usePagination";
import { TablePagination } from "@/components/ui/TablePagination";
import { useState, useEffect, useRef } from "react";
import React from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useLocation, useNavigate } from "react-router-dom";
import { BookingReceipt } from "@/components/booking/BookingReceipt";
import { BookingConfirmationVoucher } from "@/components/booking/BookingConfirmationVoucher";
import { CompactFormRow } from "@/components/booking/CompactFormRow";
import { useAuthContext } from "@/contexts/AuthContext";
import { LegacyPanelHeader } from "@/components/legacy/LegacyPanelHeader";
import {
  legacyFilterContainerStyle,
  legacyFilterLabelClass,
  legacyFilterInputClass,
  legacySearchButtonStyle,
} from "@/components/legacy/legacyFilterStyles";

export default function Bookings() {
  const navigate = useNavigate();
  const location = useLocation();
  const { hasMenuAccess, hasRole, isAdmin, isAccount, user, loading: authLoading, roles } = useAuthContext();
  const isAdminRoute = location.pathname.startsWith("/admin") || location.pathname.startsWith("/account");
  const isAddRoute = location.pathname === "/bookings/add";
  
  // Permission checks for booking sections
  const canSeeBookingSection = isAdmin() || isAccount() || hasMenuAccess("booking_section_booking");
  const canSeeDelhiManaliSection = isAdmin() || isAccount() || hasMenuAccess("booking_section_delhi_manali");
  const canSeeManaliDelhiSection = isAdmin() || isAccount() || hasMenuAccess("booking_section_manali_delhi");
  const canSeeSafariSection = isAdmin() || isAccount() || hasMenuAccess("booking_section_safari");
  const canSeeAnotherHotelSection = isAdmin() || isAccount() || hasMenuAccess("booking_section_another_hotel");
  const canSeeVehicleSection = isAdmin() || isAccount() || hasMenuAccess("booking_section_vehicle");
  const canSeeGroupExpensesSection = isAdmin() || isAccount() || hasMenuAccess("booking_section_group_expenses");
  const canSeeVisaSection = isAdmin() || isAccount() || hasMenuAccess("booking_section_visa");
  const canSeeCruiseSection = isAdmin() || isAccount() || hasMenuAccess("booking_section_cruise");

  const [showForm, setShowForm] = useState(isAddRoute);
  const [editingBookingId, setEditingBookingId] = useState<string | null>(null);
  const [safariEdit, setSafariEdit] = useState<{
    bookingId: string;
    serviceId: string;
    journeyDate: string;
    otherSafariTotal: number;
  } | null>(null);
  const existingSafari = safariEdit?.bookingId === editingBookingId ? safariEdit : null;
  const allowUndatedSafari = !!existingSafari && !existingSafari.journeyDate;
  const [safariDateError, setSafariDateError] = useState(false);
  const safariDateField = useRef<HTMLDivElement>(null);
  const bookingSaveInProgress = useRef(false);
  const [isSavingBooking, setIsSavingBooking] = useState(false);
  const [recentBooking, setRecentBooking] = useState<{ id: string; booking_number: string } | null>(null);
  const [rebookSourceId, setRebookSourceId] = useState<string | null>(null);
  
  // Auto-show form when navigating to /bookings/add, hide when on /bookings
  useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    const editId = searchParams.get("edit");
    const rebookId = searchParams.get("rebook");
    
    if (isAddRoute) {
      setShowForm(true);
      setEditingBookingId(null);
      setRebookSourceId(null);
    } else if (rebookId) {
      // Handle ?rebook=bookingId - clone a cancelled booking into a NEW booking form
      const loadBookingForRebook = async () => {
        const { data: booking, error } = await supabase
          .from("bookings")
          .select("*, agents(name)")
          .eq("id", rebookId)
          .maybeSingle();

        if (booking && !error) {
          await handleEditBooking(booking);
          // Clear edit target so submitting creates a brand new booking
          setEditingBookingId(null);
          setRebookSourceId(rebookId);
          setShowForm(true);
          toast.success("Booking details loaded — review and click Create to re-book");
        } else {
          toast.error("Could not load booking for re-booking");
        }
      };
      loadBookingForRebook();
    } else if (editId) {
      // Handle ?edit=bookingId query parameter - fetch booking and load for editing
      const loadBookingForEdit = async () => {
        const { data: booking, error } = await supabase
          .from("bookings")
          .select("*, agents(name)")
          .eq("id", editId)
          .maybeSingle();
        
        if (booking && !error) {
          await handleEditBooking(booking);
        }
      };
      loadBookingForEdit();
    } else if (location.pathname === "/bookings" || location.pathname === "/admin/bookings" || location.pathname === "/account/bookings") {
      setShowForm(false);
      setEditingBookingId(null);
    }
  }, [isAddRoute, location.pathname, location.search]);
  const [agents, setAgents] = useState<any[]>([]);
  const [allAgents, setAllAgents] = useState<any[]>([]);
  const [hotels, setHotels] = useState<any[]>([]);
  const [ownHotels, setOwnHotels] = useState<any[]>([]);
  const [filterRooms, setFilterRooms] = useState<any[]>([]);
  const [anotherHotels, setAnotherHotels] = useState<any[]>([]);
  const [transporters, setTransporters] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [bookingLoadStatus, setBookingLoadStatus] = useState<"loading" | "ready" | "error">("loading");
  const bookingRequest = useRef(0);
  const [users, setUsers] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  
  // Multiple another hotels state
  const [anotherHotelsList, setAnotherHotelsList] = useState<AnotherHotelEntry[]>([{
    hotel_id: "",
    num_rooms: "",
    room_type: "",
    check_in: getTodayIso(),
    check_out: getTomorrowIso(),
    booking_price: "",
    selling_price: "",
    note: ""
  }]);

  // Multiple additional vehicles state
  const [vehiclesList, setVehiclesList] = useState<VehicleEntry[]>([{ ...emptyVehicleEntry }]);
  
  // Dialog states
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [showViewDetailDialog, setShowViewDetailDialog] = useState(false);
  const [showViewPaymentDialog, setShowViewPaymentDialog] = useState(false);
  const [showAdminViewPaymentDialog, setShowAdminViewPaymentDialog] = useState(false);
  const [selectedAdminBookingId, setSelectedAdminBookingId] = useState<string | null>(null);
  const [selectedBooking, setSelectedBooking] = useState<any>(null);
  const [bookingPayments, setBookingPayments] = useState<any[]>([]);
  const [viewDetailOwnHotelInfo, setViewDetailOwnHotelInfo] = useState<any[]>([]);
  const [viewDetailAnotherHotelInfo, setViewDetailAnotherHotelInfo] = useState<any[]>([]);
  const [viewDetailSafariInfo, setViewDetailSafariInfo] = useState<any[]>([]);
  const [viewDetailVehicleInfo, setViewDetailVehicleInfo] = useState<any[]>([]);
  const [viewDetailVolvoDMInfo, setViewDetailVolvoDMInfo] = useState<any[]>([]);
  const [viewDetailVolvoMDInfo, setViewDetailVolvoMDInfo] = useState<any[]>([]);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMode, setPaymentMode] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentCityId, setPaymentCityId] = useState("");
  const [paymentType, setPaymentType] = useState("");
  const [paymentOtherNote, setPaymentOtherNote] = useState("");
  const [paymentModuleTotals, setPaymentModuleTotals] = useState<Record<string, { total: number; paid: number; due: number }>>({});

  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [cancellationReason, setCancellationReason] = useState("");
  const cancellationInProgress = useRef(false);
  const [isCancellingBooking, setIsCancellingBooking] = useState(false);
  const [cancellationCharge, setCancellationCharge] = useState("");
  const [cancellationPaymentMode, setCancellationPaymentMode] = useState("");
  const [cancellationChequeNo, setCancellationChequeNo] = useState("");
  const [cancellationBookingPrice, setCancellationBookingPrice] = useState("");
  const [printBookingId, setPrintBookingId] = useState<string | null>(null);
  const [voucherBookingId, setVoucherBookingId] = useState<string | null>(null);
  const [cities, setCities] = useState<any[]>([]);
  
  // Filter states
  const [filters, setFilters] = useState(getInitialBookingFilters);
  
  // Form state
  const [formData, setFormData] = useState({
    booking_type: "agent",
    agent_id: "",
    reference: "",
    reference_email: "",
    customer_name: "",
    address: "",
    contact_no: "",
    email: "",
    adults: 1,
    children: 0,
    notes: "",
    check_in_date: getTodayIso(),
    check_out_date: getTomorrowIso(),
    include_booking: false,
    include_delhi_manali: false,
    include_manali_delhi: false,
    include_safari: false,
    include_another_hotel: false,
    include_additional_vehicle: false,
    include_group_expenses: false,
    include_visa: false,
    include_cruise: false,
    agent_commission: "",
    cheque_no: "",
    // Booking section fields
    booking_hotel_id: "",
    booking_room: "",
    booking_num_rooms: "",
    booking_room_number: "",
    booking_package_type: "select",
    booking_selected_package: "",
    booking_custom_package: "",
    booking_price: "",
    booking_from: getTodayIso(),
    booking_to: getTomorrowIso(),
    // Delhi-Manali section fields
    dm_num_tickets: "",
    dm_ticket_no: "",
    dm_seat_no: "",
    dm_transporter_id: "",
    dm_booking_date: "",
    dm_journey_date: "",
    dm_booking_price: "",
    dm_selling_price: "",
    // Manali-Delhi section fields
    md_num_tickets: "",
    md_ticket_no: "",
    md_seat_no: "",
    md_transporter_id: "",
    md_booking_date: "",
    md_journey_date: "",
    md_booking_price: "",
    md_selling_price: "",
    // Safari section fields
    safari_transporter_id: "",
    safari_num: "",
    safari_booking_date: "",
    safari_journey_date: "",
    safari_booking_price: "",
    safari_selling_price: "",
    safari_note: "",
    visa_name: "",
    visa_num: "",
    visa_journey_date: "",
    visa_booking_price: "",
    visa_selling_price: "",
    visa_note: "",
    cruise_name: "",
    cruise_num: "",
    cruise_journey_date: "",
    cruise_booking_price: "",
    cruise_selling_price: "",
    cruise_note: "",
    // Another Hotel section fields - removed (now using anotherHotelsList state)
    // Additional Vehicle section fields
    vehicle_details: "",
    vehicle_booking_price: "",
    vehicle_selling_price: "",
    vehicle_transporter_id: "",
    vehicle_booking_date: "",
    vehicle_journey_date: "",
    vehicle_note: "",
    // Group Expenses section fields
    group_expense_amount: "",
    group_expense_details: ""
  });

  const bookingHotelId = formData.booking_hotel_id;
  const {
    data: bookingRooms = [],
    isLoading: bookingRoomsLoading,
    isError: bookingRoomsError,
    isFetching: bookingRoomsFetching,
    refetch: refetchBookingRooms,
  } = useQuery({
    queryKey: ["booking-rooms", user?.id, bookingHotelId],
    enabled: !authLoading && !!user?.id && showForm && canSeeBookingSection && formData.include_booking && !!bookingHotelId,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .from("rooms")
        .select("id, room_number, room_type")
        .eq("hotel_id", bookingHotelId)
        .order("room_number")
        .abortSignal(signal);

      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    // Wait for auth to hydrate — otherwise RLS-protected queries can return empty
    // when navigating back to this page before the session is ready.
    if (authLoading) return;
    if (!user?.id) return;
    fetchOwnHotels();
    fetchHotels();
    fetchAnotherHotels();
    fetchTransporters();
    fetchBookings();
    fetchCities();
    fetchUsers();
  }, [authLoading, user?.id]);


  useEffect(() => {
    // Wait until auth + roles are loaded so admin/account users don't get filtered to created_by only
    if (authLoading) return;
    if (user?.id) fetchAgents();
  }, [authLoading, user?.id, roles]);

  const fetchUsers = async () => {
    const { data } = await supabase.from("profiles").select("id, username, first_name, last_name").order("username");
    setUsers(data || []);
  };

  const fetchCities = async () => {
    const { data, error } = await supabase
      .from("cities")
      .select("*")
      .order("name");
    
    if (error) {
      console.error("Failed to load cities", error);
    } else {
      setCities(data || []);
    }
  };

  const fetchOwnHotels = async () => {
    const { data, error } = await supabase
      .from("own_hotels")
      .select("*")
      .order("name");
    
    if (error) {
      console.error("Failed to load own hotels", error);
    } else {
      setOwnHotels(data || []);
    }
  };

  const fetchFilterRoomsForHotel = async (hotelId: string) => {
    if (!hotelId) {
      setFilterRooms([]);
      return;
    }
    const { data, error } = await supabase
      .from("rooms")
      .select("*")
      .eq("hotel_id", hotelId)
      .order("room_number");
    
    if (error) {
      console.error("Failed to load filter rooms", error);
    } else {
      setFilterRooms(data || []);
    }
  };

  const fetchAgents = async () => {
    // Load all agents for the search filter dropdown (visible to everyone)
    const { data: allData, error: allErr } = await retryRead(() =>
      supabase.from("agents").select("*").order("name")
    );
    if (allErr) {
      console.error("Failed to load agents", allErr);
      toast.error("Failed to load agents");
      return;
    }
    setAllAgents(allData || []);

    // For the create form: non-admin/non-account users only see agents they created
    if (!isAdmin() && !isAccount() && user?.id) {
      setAgents((allData || []).filter((a: any) => a.created_by === user.id));
    } else {
      setAgents(allData || []);
    }
  };

  const fetchHotels = async () => {
    const { data, error } = await supabase
      .from("another_hotels")
      .select("*")
      .order("name");
    
    if (error) {
      console.error("Failed to load hotels", error);
    } else {
      setHotels(data || []);
    }
  };

  const fetchAnotherHotels = async () => {
    const { data, error } = await supabase
      .from("another_hotels")
      .select("*")
      .order("name");
    
    if (error) {
      console.error("Failed to load another hotels", error);
    } else {
      setAnotherHotels(data || []);
    }
  };

  const fetchTransporters = async () => {
    const { data, error } = await supabase
      .from("transporters")
      .select("*")
      .order("name");
    
    if (error) {
      console.error("Failed to load transporters", error);
    } else {
      setTransporters(data || []);
    }
  };

  const loadBookings = async () => {
    const pageSize = 200;
    // Embed related rows by booking so the request does not grow with the number of UUIDs.
    const fetchPage = (offset: number) => retryRead(() => supabase
      .from("bookings")
      .select(`
        *, agents(name), guests(first_name, last_name),
        creator:profiles!bookings_created_by_fkey(username, first_name, last_name),
        hotel_bookings(own_hotel_id, room_type, notes, number_of_rooms, total_amount,
          check_in_date, check_out_date, own_hotels(name)),
        payments(amount, payment_type)
      `)
      .neq("status", "cancelled")
      .eq("include_booking", true)
      .not("hotel_bookings.own_hotel_id", "is", null)
      .order("created_at", { ascending: false })
      .order("id")
      .range(offset, offset + pageSize - 1)
    );
    const data: NonNullable<Awaited<ReturnType<typeof fetchPage>>["data"]> = [];
    for (let offset = 0; ; offset += pageSize) {
      const { data: page, error } = await fetchPage(offset);
      if (error) throw error;
      const rows = page ?? [];
      data.push(...rows);
      if (rows.length < pageSize) break;
    }

    // Get room names for UUIDs
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const roomIds = [...new Set(data.flatMap(row => row.hotel_bookings)
      .flatMap(hotel => hotel.room_type && uuidRegex.test(hotel.room_type) ? [hotel.room_type] : []))];
    const roomsMap = new Map<string, { name: string; room_number: string }>();
    for (let offset = 0; offset < roomIds.length; offset += 100) {
      const { data: roomsData } = await retryRead(() => supabase.from("rooms")
        .select("id, room_type, room_number").in("id", roomIds.slice(offset, offset + 100)));
      for (const room of roomsData ?? []) {
        roomsMap.set(room.id, { name: room.room_type || room.room_number, room_number: room.room_number });
      }
    }

    return data.map(({ hotel_bookings, payments, creator, ...booking }) => {
      const hb = hotel_bookings[hotel_bookings.length - 1];
      const roomId = hb?.room_type && uuidRegex.test(hb.room_type) ? hb.room_type : null;
      const roomInfo = roomId ? roomsMap.get(roomId) : null;
      const notes = parseHotelNotes(hb?.notes);
      const info = hb ? {
        hotel_id: hb.own_hotel_id,
        room_id: roomId,
        hotel_name: hb.own_hotels?.name || null,
        room_type: roomInfo?.name || hb.room_type,
        room_number: notes.roomNumber || roomInfo?.room_number || null,
        number_of_rooms: hb.number_of_rooms,
        total_amount: Number(hb.total_amount) || 0,
        check_in_date: hb.check_in_date,
        check_out_date: hb.check_out_date,
        package: notes.packageText || null
      } : null;
      const ownTotal = info?.total_amount ?? 0;
      const ownPaid = payments.reduce((total, payment) =>
        isOwnHotelPayment(payment.payment_type) ? total + (Number(payment.amount) || 0) : total, 0);
      const creatorName = creator?.username || `${creator?.first_name || ""} ${creator?.last_name || ""}`.trim();
      return {
        ...booking,
        hotel_info: info,
        own_total_amount: ownTotal,
        own_paid_amount: ownPaid,
        own_due_amount: paymentBalance(ownTotal, ownPaid),
        created_by_name: booking.created_by ? creatorName || "Unknown User" : "-"
      };
    });
  };

  const fetchBookings = async () => {
    const request = ++bookingRequest.current;
    setBookingLoadStatus("loading");
    try {
      const rows = await loadBookings();
      if (request !== bookingRequest.current) return;
      setBookings(rows);
      setBookingLoadStatus("ready");
    } catch (error) {
      if (request !== bookingRequest.current) return;
      console.error("Failed to load bookings", error);
      setBookingLoadStatus("error");
    }
  };

  const reloadBookingList = () => {
    void fetchBookings();
    void fetchAgents();
  };

  const resetBookingSearch = () => {
    setFilters(getInitialBookingFilters());
    reloadBookingList();
  };

  const saveBooking = async (createSeparateBooking = false) => {
    if (bookingSaveInProgress.current) return;
    const missingDate = missingBookingServiceDate(formData, allowUndatedSafari);
    if (missingDate) {
      if (missingDate === "safari journey date") {
        setSafariDateError(true);
        safariDateField.current?.scrollIntoView({ block: "center" });
        safariDateField.current?.querySelector("select")?.focus({ preventScroll: true });
      }
      toast.error(`Select the ${missingDate} before saving.`);
      return;
    }
    const isEditing = !!editingBookingId;

    // Use the most specific dates available (priority order):
    // 1. If "Booking" section is enabled, use formData.booking_from and booking_to
    // 2. If "Another Hotel" section is enabled, use first hotel's dates
    // 3. Otherwise fall back to other service dates or today/tomorrow
    const firstAnotherHotelCheckIn = anotherHotelsList[0]?.check_in || "";
    const firstAnotherHotelCheckOut = anotherHotelsList[0]?.check_out || "";

    const todayIso = getTodayIso();
    const tomorrowIso = getTomorrowIso();

    let finalCheckIn = "";
    if (formData.include_booking && formData.booking_from) {
      finalCheckIn = formData.booking_from;
    } else if (formData.include_another_hotel && firstAnotherHotelCheckIn) {
      finalCheckIn = firstAnotherHotelCheckIn;
    } else {
      finalCheckIn =
        formData.booking_from ||
        firstAnotherHotelCheckIn ||
        formData.check_in_date ||
        (vehiclesList[0]?.booking_date || "") ||
        (vehiclesList[0]?.journey_date || "") ||
        formData.safari_journey_date ||
        formData.safari_booking_date ||
        formData.dm_journey_date ||
        formData.md_journey_date ||
        todayIso;
    }

    let finalCheckOut = "";
    if (formData.include_booking && formData.booking_to) {
      finalCheckOut = formData.booking_to;
    } else if (formData.include_another_hotel && firstAnotherHotelCheckOut) {
      finalCheckOut = firstAnotherHotelCheckOut;
    } else {
      finalCheckOut =
        formData.booking_to ||
        firstAnotherHotelCheckOut ||
        formData.check_out_date ||
        (vehiclesList[0]?.journey_date || "") ||
        (vehiclesList[0]?.booking_date || "") ||
        formData.safari_journey_date ||
        formData.safari_booking_date ||
        formData.dm_journey_date ||
        formData.md_journey_date ||
        finalCheckIn ||
        tomorrowIso;
    }


    bookingSaveInProgress.current = true;
    setIsSavingBooking(true);
    try {
      const creatorId = user?.id;
      if (!isEditing && !createSeparateBooking && creatorId && formData.customer_name.trim()) {
        const recentSince = new Date(Date.now() - 5 * 60 * 1000).toISOString();
        const { data: match, error } = await retryRead(() => supabase
          .from("bookings")
          .select("id, booking_number")
          .eq("created_by", creatorId)
          .eq("customer_name", formData.customer_name)
          .eq("check_in_date", finalCheckIn)
          .eq("check_out_date", finalCheckOut)
          .eq("status", "confirmed")
          .gte("created_at", recentSince)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle());
        if (error) throw error;
        if (match) {
          setRecentBooking(match);
          return;
        }
      }

      // Prepare main booking data
      const bookingData = {
        ...(!isEditing && { booking_number: `BK${Date.now().toString().slice(-8)}` }),
        booking_type: formData.booking_type,
        agent_id: formData.booking_type === "agent" && formData.agent_id ? formData.agent_id : null,
        reference: formData.reference,
        reference_email: formData.reference_email,
        customer_name: formData.customer_name,
        address: formData.address,
        contact_no: formData.contact_no,
        email: formData.email,
        check_in_date: finalCheckIn,
        check_out_date: finalCheckOut,

        adults: formData.adults,
        children: formData.children,
        notes: formData.notes,
        include_booking: formData.include_booking,
        include_delhi_manali: formData.include_delhi_manali,
        include_manali_delhi: formData.include_manali_delhi,
        include_safari: formData.include_safari,
        include_another_hotel: formData.include_another_hotel,
        include_additional_vehicle: formData.include_additional_vehicle,
        include_group_expenses: formData.include_group_expenses,
        include_visa: formData.include_visa,
        include_cruise: formData.include_cruise,
        agent_commission: formData.agent_commission ? parseFloat(formData.agent_commission) : null,
        cheque_no: formData.cheque_no,
        status: "confirmed" as const,
        // Never reset payment figures on edit — they are derived from actual payments
        ...(!isEditing && {
          payment_status: "pending" as const,
          total_amount: 0,
          paid_amount: 0,
          due_amount: 0,
        }),
      };

      let bookingId: string;
      
      if (isEditing) {
        // Update existing booking — stamp the displayed booking date with the edit
        // date via updated_at, but keep created_at intact so the row keeps its
        // position in the list.
        const { error: bookingError } = await supabase
          .from("bookings")
          .update({ ...bookingData, updated_at: new Date().toISOString() })
          .eq("id", editingBookingId);


        if (bookingError) throw bookingError;
        bookingId = editingBookingId;

        // Delete services that will be replaced and Safari rows only when Safari is removed.
        const deletionResults = await Promise.all([
          supabase.from("hotel_bookings").delete().eq("booking_id", bookingId),
          supabase.from("volvo_bookings").delete().eq("booking_id", bookingId),
          ...(!formData.include_safari ? [supabase.from("safari_bookings").delete().eq("booking_id", bookingId)] : []),
          supabase.from("vehicle_bookings").delete().eq("booking_id", bookingId),
          supabase.from("group_expenses").delete().eq("booking_id", bookingId),
          (supabase as any).from("visa_bookings").delete().eq("booking_id", bookingId),
          (supabase as any).from("cruise_bookings").delete().eq("booking_id", bookingId)
        ]);
        const deletionError = deletionResults.find(result => result.error)?.error;
        if (deletionError) throw deletionError;
      } else {
        // Insert new booking
        const { data: bookingResult, error: bookingError } = await supabase
          .from("bookings")
          .insert([bookingData])
          .select()
          .single();

        if (bookingError) throw bookingError;
        bookingId = bookingResult.id;
      }

      // Calculate total amounts from all services
      let totalAmount = 0;

      // Insert Hotel Booking if included
      if (formData.include_booking && formData.booking_hotel_id) {
        const hotelAmount = formData.booking_price ? parseFloat(formData.booking_price) : 0;
        totalAmount += hotelAmount;
        
        const hotelBookingData = {
          booking_id: bookingId,
          own_hotel_id: formData.booking_hotel_id, // Use own_hotel_id instead of hotel_id
          hotel_id: null,
          check_in_date: finalCheckIn,
          check_out_date: finalCheckOut,
          room_type: formData.booking_room === "none" ? null : formData.booking_room,
          number_of_rooms: formData.booking_room === "none" ? 0 : (formData.booking_num_rooms ? parseInt(formData.booking_num_rooms) : 1),
          room_rate: hotelAmount,
          total_amount: hotelAmount,
          paid_amount: 0,
          due_amount: hotelAmount,
          notes: serializeHotelNotes(formData.booking_package_type, formData.booking_selected_package,
            formData.booking_custom_package, formData.booking_room_number)
        };
        
        const { error: hotelError } = await supabase
          .from("hotel_bookings")
          .insert([hotelBookingData]);
        
        if (hotelError) throw hotelError;
      }

      // Insert Delhi-Manali Volvo Booking if included
      if (formData.include_delhi_manali) {
        const volvoAmount = formData.dm_selling_price ? parseFloat(formData.dm_selling_price) : 0;
        totalAmount += volvoAmount;
        
        const volvoData = {
          booking_id: bookingId,
          route: "delhi_manali",
          travel_date: formData.dm_journey_date || null,
          number_of_seats: formData.dm_num_tickets ? parseInt(formData.dm_num_tickets) : 1,
          rate_per_seat: formData.dm_booking_price ? parseFloat(formData.dm_booking_price) : 0,
          total_amount: volvoAmount,
          paid_amount: 0,
          due_amount: volvoAmount,
          notes: serializeVolvoDetails(formData.dm_ticket_no, formData.dm_seat_no, formData.dm_transporter_id, formData.dm_booking_date)
        };
        
        const { error: volvoError } = await supabase
          .from("volvo_bookings")
          .insert([volvoData]);
        
        if (volvoError) throw volvoError;
      }

      // Insert Manali-Delhi Volvo Booking if included
      if (formData.include_manali_delhi) {
        const volvoAmount = formData.md_selling_price ? parseFloat(formData.md_selling_price) : 0;
        totalAmount += volvoAmount;
        
        const volvoData = {
          booking_id: bookingId,
          route: "manali_delhi",
          travel_date: formData.md_journey_date || null,
          number_of_seats: formData.md_num_tickets ? parseInt(formData.md_num_tickets) : 1,
          rate_per_seat: formData.md_booking_price ? parseFloat(formData.md_booking_price) : 0,
          total_amount: volvoAmount,
          paid_amount: 0,
          due_amount: volvoAmount,
          notes: serializeVolvoDetails(formData.md_ticket_no, formData.md_seat_no, formData.md_transporter_id, formData.md_booking_date)
        };
        
        const { error: volvoError } = await supabase
          .from("volvo_bookings")
          .insert([volvoData]);
        
        if (volvoError) throw volvoError;
      }

      // Edit the existing Safari in place so its saved details and history are retained.
      if (formData.include_safari) {
        const safariAmount = formData.safari_selling_price ? parseFloat(formData.safari_selling_price) : 0;
        totalAmount += safariAmount + (existingSafari?.otherSafariTotal ?? 0);
        
        const selectedTransporter = transporters.find(t => t.id === formData.safari_transporter_id);
        const safariTransporterName = selectedTransporter?.name || (formData.safari_transporter_id ? formData.safari_transporter_id : "Safari");

        const noteWithTransporter = formData.safari_transporter_id
          ? `${formData.safari_note ? formData.safari_note.trim() + " " : ""}[Transporter ID: ${formData.safari_transporter_id}]`
          : (formData.safari_note || "");

        const safariData = {
          safari_name: safariTransporterName || "Safari",
          number_of_persons: formData.safari_num ? parseInt(formData.safari_num) : 1,
          rate_per_person: formData.safari_booking_price ? parseFloat(formData.safari_booking_price) : 0,
          total_amount: safariAmount,
          notes: noteWithTransporter
        };
        const journeyDate = formData.safari_journey_date.trim();
        const { error: safariError } = existingSafari
          ? await supabase.from("safari_bookings").update({
              ...safariData,
              ...(journeyDate && { safari_date: journeyDate }),
            }).eq("id", existingSafari.serviceId).eq("booking_id", bookingId).select("id").single()
          : await supabase.from("safari_bookings").insert({
              ...safariData,
              booking_id: bookingId,
              safari_date: journeyDate,
              paid_amount: 0,
              due_amount: safariAmount,
            });

        if (safariError) throw safariError;
      }

      // Insert Visa Booking if included
      if (formData.include_visa) {
        const visaAmount = formData.visa_selling_price ? parseFloat(formData.visa_selling_price) : 0;
        totalAmount += visaAmount;

        const { error: visaError } = await (supabase as any)
          .from("visa_bookings")
          .insert([{
            booking_id: bookingId,
            visa_name: formData.visa_name || "Visa",
            visa_date: formData.visa_journey_date || null,
            number_of_persons: formData.visa_num ? parseInt(formData.visa_num) : 1,
            rate_per_person: formData.visa_booking_price ? parseFloat(formData.visa_booking_price) : 0,
            total_amount: visaAmount,
            paid_amount: 0,
            due_amount: visaAmount,
            notes: formData.visa_note
          }]);

        if (visaError) console.error("Visa booking error:", visaError);
      }

      // Insert Cruise Booking if included
      if (formData.include_cruise) {
        const cruiseAmount = formData.cruise_selling_price ? parseFloat(formData.cruise_selling_price) : 0;
        totalAmount += cruiseAmount;

        const { error: cruiseError } = await (supabase as any)
          .from("cruise_bookings")
          .insert([{
            booking_id: bookingId,
            cruise_name: formData.cruise_name || "Cruise",
            cruise_date: formData.cruise_journey_date || null,
            number_of_persons: formData.cruise_num ? parseInt(formData.cruise_num) : 1,
            rate_per_person: formData.cruise_booking_price ? parseFloat(formData.cruise_booking_price) : 0,
            total_amount: cruiseAmount,
            paid_amount: 0,
            due_amount: cruiseAmount,
            notes: formData.cruise_note
          }]);

        if (cruiseError) console.error("Cruise booking error:", cruiseError);
      }

      // Insert Another Hotel Bookings if included (supports multiple hotels)
      if (formData.include_another_hotel) {
        // Save every Another Hotel row, even when no hotel has been picked yet
        const validHotels = anotherHotelsList.length > 0
          ? anotherHotelsList
          : [{ hotel_id: "", selling_price: "", booking_price: "", num_rooms: "", room_type: "", check_in: "", check_out: "", note: "" } as any];
        for (const hotel of validHotels) {
          const hotelAmount = hotel.selling_price ? parseFloat(hotel.selling_price) : 0;
          totalAmount += hotelAmount;

          const anotherHotelData = {
            booking_id: bookingId,
            hotel_id: hotel.hotel_id || null,
            own_hotel_id: null,
            check_in_date: hotel.check_in || finalCheckIn,
            check_out_date: hotel.check_out || finalCheckOut,
            room_type: hotel.room_type || null,
            number_of_rooms: hotel.num_rooms ? parseInt(hotel.num_rooms) : 1,
            room_rate: hotel.booking_price ? parseFloat(hotel.booking_price) : 0,
            total_amount: hotelAmount,
            paid_amount: 0,
            due_amount: hotelAmount,
            notes: hotel.note || null
          };

          const { error: anotherHotelError } = await supabase
            .from("hotel_bookings")
            .insert([anotherHotelData]);

          if (anotherHotelError) {
            console.error("Another hotel booking error:", anotherHotelError);
            toast.error(`Failed to save another hotel booking: ${anotherHotelError.message}`);
          }
        }
      }



      // Insert Additional Vehicle Bookings if included (supports multiple vehicles)
      if (formData.include_additional_vehicle) {
        const validVehicles = vehiclesList.filter(
          (v) => v.details || v.transporter_id || v.selling_price || v.booking_price
        );
        for (const vehicle of validVehicles) {
          const vehicleAmount = vehicle.selling_price ? parseFloat(vehicle.selling_price) : 0;
          totalAmount += vehicleAmount;

          const vehicleData = {
            booking_id: bookingId,
            transporter_id: vehicle.transporter_id || null,
            vehicle_type: "other" as const,
            pickup_date: vehicle.booking_date || null,
            dropoff_date: vehicle.journey_date || null,
            rate: vehicle.booking_price ? parseFloat(vehicle.booking_price) : 0,
            total_amount: vehicleAmount,
            paid_amount: 0,
            due_amount: vehicleAmount,
            notes: `${vehicle.details}\n${vehicle.note}`
          };

          const { error: vehicleError } = await supabase
            .from("vehicle_bookings")
            .insert([vehicleData]);

          if (vehicleError) console.error("Vehicle booking error:", vehicleError);
        }
      }

      // Insert Group Expenses if included
      if (formData.include_group_expenses && formData.group_expense_amount) {
        const expenseAmount = parseFloat(formData.group_expense_amount);
        totalAmount += expenseAmount;
        
        const expenseData = {
          booking_id: bookingId,
          amount: expenseAmount,
          description: formData.group_expense_details,
          expense_date: new Date().toISOString().split('T')[0],
          category: "Group Expense"
        };
        
        const { error: expenseError } = await supabase
          .from("group_expenses")
          .insert([expenseData]);
        
        if (expenseError) console.error("Group expense error:", expenseError);
      }

      // Update booking with calculated totals (paid amount derived from real payments)
      const { data: paymentRows } = await supabase
        .from("payments")
        .select("amount")
        .eq("booking_id", bookingId);
      const paidAmount = (paymentRows || []).reduce(
        (sum: number, p: any) => sum + (Number(p.amount) || 0),
        0
      );
      const dueAmount = Math.max(totalAmount - paidAmount, 0);

      const { error: updateTotalsError } = await supabase
        .from("bookings")
        .update({
          total_amount: totalAmount,
          paid_amount: paidAmount,
          due_amount: dueAmount,
          payment_status: paidAmount <= 0 ? "pending" : dueAmount <= 0 ? "paid" : "partial"
        })
        .eq("id", bookingId);

      if (updateTotalsError) console.error("Error updating totals:", updateTotalsError);

      if (updateTotalsError) console.error("Error updating totals:", updateTotalsError);

      // If this was a re-booking of a cancelled booking, mark the old one as re-booked
      // so it no longer appears in the Cancelled Bookings list
      if (!isEditing && rebookSourceId) {
        const { data: oldBooking } = await supabase
          .from("bookings")
          .select("notes")
          .eq("id", rebookSourceId)
          .maybeSingle();
        const oldNotes = (oldBooking?.notes || "").trim();
        if (!oldNotes.includes("[REBOOKED]")) {
          await supabase
            .from("bookings")
            .update({ notes: `${oldNotes ? oldNotes + " " : ""}[REBOOKED]` })
            .eq("id", rebookSourceId);
        }
        setRebookSourceId(null);
      }

      toast.success(isEditing ? "Booking updated successfully" : `Booking ${bookingData.booking_number} created successfully`);
      setShowForm(false);
      setEditingBookingId(null);
      if (isAddRoute) navigate("/bookings", { replace: true });
      fetchBookings();
      // Reset form
      setFormData({
        booking_type: "agent",
        agent_id: "",
        reference: "",
        reference_email: "",
        customer_name: "",
        address: "",
        contact_no: "",
        email: "",
        adults: 1,
        children: 0,
        notes: "",
        check_in_date: getTodayIso(),
        check_out_date: getTomorrowIso(),
        include_booking: false,
        include_delhi_manali: false,
        include_manali_delhi: false,
        include_safari: false,
        include_another_hotel: false,
        include_additional_vehicle: false,
        include_group_expenses: false,
        include_visa: false,
        include_cruise: false,
        agent_commission: "",
        cheque_no: "",
        booking_hotel_id: "",
        booking_room: "",
        booking_num_rooms: "",
        booking_room_number: "",
        booking_package_type: "select",
        booking_selected_package: "",
        booking_custom_package: "",
        booking_price: "",
        booking_from: getTodayIso(),
        booking_to: getTomorrowIso(),
        dm_num_tickets: "",
        dm_ticket_no: "",
        dm_seat_no: "",
        dm_transporter_id: "",
        dm_booking_date: "",
        dm_journey_date: "",
        dm_booking_price: "",
        dm_selling_price: "",
        md_num_tickets: "",
        md_ticket_no: "",
        md_seat_no: "",
        md_transporter_id: "",
        md_booking_date: "",
        md_journey_date: "",
        md_booking_price: "",
        md_selling_price: "",
        safari_transporter_id: "",
        safari_num: "",
        safari_booking_date: "",
        safari_journey_date: "",
        safari_booking_price: "",
        safari_selling_price: "",
        safari_note: "",
        visa_name: "",
        visa_num: "",
        visa_journey_date: "",
        visa_booking_price: "",
        visa_selling_price: "",
        visa_note: "",
        cruise_name: "",
        cruise_num: "",
        cruise_journey_date: "",
        cruise_booking_price: "",
        cruise_selling_price: "",
        cruise_note: "",
        vehicle_details: "",
        vehicle_booking_price: "",
        vehicle_selling_price: "",
        vehicle_transporter_id: "",
        vehicle_booking_date: "",
        vehicle_journey_date: "",
        vehicle_note: "",
        group_expense_amount: "",
        group_expense_details: ""
      });
      // Reset another hotels list
      setVehiclesList([{ ...emptyVehicleEntry }]);
      setAnotherHotelsList([{
        hotel_id: "",
        num_rooms: "",
        room_type: "",
        check_in: "",
        check_out: "",
        booking_price: "",
        selling_price: "",
        note: ""
      }]);
    } catch (error: any) {
      // If the session/refresh token is invalid, Supabase will fail before any DB write.
      if (
        error?.code === "refresh_token_not_found" ||
        String(error?.message || "").includes("Invalid Refresh Token")
      ) {
        console.error("Auth expired while creating booking:", error);
        toast.error("Session expired. Please sign in again.");
        await supabase.auth.signOut();
        navigate("/auth", { replace: true });
        return;
      }

      const action = isEditing ? "update" : "create";
      console.error(`Failed to ${action} booking:`, error);
      toast.error(error?.message ? `Could not ${action} booking. ${error.message}` : `Could not ${action} booking. Please try again.`);
    } finally {
      bookingSaveInProgress.current = false;
      setIsSavingBooking(false);
    }
  };

  const filteredBookings = bookings.filter(booking => {
    // Basic search
    const matchesSearch = !searchTerm || 
      booking.booking_number?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      booking.customer_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      booking.reference?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      booking.agents?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      booking.contact_no?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      booking.email?.toLowerCase().includes(searchTerm.toLowerCase());

    
    // Type filter
    const matchesType = !filters.type || booking.booking_type === filters.type;
    
    // Agent filter
    const matchesAgent = !filters.agentName || booking.agent_id === filters.agentName;
    
    // Customer filter
    const matchesCustomer = !filters.customer || 
      booking.customer_name?.toLowerCase().includes(filters.customer.toLowerCase());
    
    // Reference filter
    const matchesReference = !filters.reference || 
      booking.reference?.toLowerCase().includes(filters.reference.toLowerCase());
    
    // Cheque No filter
    const matchesCheque = !filters.chequeNo || 
      booking.cheque_no?.toLowerCase().includes(filters.chequeNo.toLowerCase());
    
    // Hotel filter - check if booking has hotel_bookings matching selected hotel
    const matchesHotel = !filters.hotel || booking.hotel_info?.hotel_id === filters.hotel;
    
    // Room filter - check if booking has hotel_bookings matching selected room
    const matchesRoom = !filters.room || booking.hotel_info?.room_id === filters.room;

    // User filter
    const matchesUser = !filters.user || booking.created_by === filters.user;

    // Contact filter
    const matchesContact = !filters.contact ||
      booking.contact_no?.toLowerCase().includes(filters.contact.toLowerCase());

    // Email filter — match either primary email or reference email
    const emailQ = filters.email?.toLowerCase().trim();
    const matchesEmail = !emailQ ||
      booking.email?.toLowerCase().includes(emailQ) ||
      booking.reference_email?.toLowerCase().includes(emailQ);
    
    // Date filter — filter by Booking From date (check_in_date), inclusive range.
    let matchesDate = true;
    if (filters.searchWithDate) {
      const now = new Date();
      const defY = String(now.getFullYear());
      const defM = String(now.getMonth() + 1).padStart(2, "0");
      const defD = String(now.getDate()).padStart(2, "0");

      const fromY = filters.fromYear || defY;
      const fromM = String(filters.fromMonth || defM).padStart(2, "0");
      const fromD = String(filters.fromDay || defD).padStart(2, "0");
      const fromStr = `${fromY}-${fromM}-${fromD}`;

      const toY = filters.toYear || defY;
      const toM = String(filters.toMonth || defM).padStart(2, "0");
      const toD = String(filters.toDay || defD).padStart(2, "0");
      const toStr = `${toY}-${toM}-${toD}`;

      const rawStayDate = booking.hotel_info?.check_in_date || booking.check_in_date;
      const bookingStayDate = toYMD(rawStayDate);
      const bookingDate = bookingStayDate || toYMD(booking.created_at);

      if (!bookingDate) {
        matchesDate = false;
      } else {
        if (bookingDate < fromStr || bookingDate > toStr) {
          matchesDate = false;
        }
      }
    }

    
    return matchesSearch && matchesType && matchesAgent && matchesCustomer && 
           matchesReference && matchesCheque && matchesDate && matchesHotel && matchesRoom && matchesUser &&
           matchesContact && matchesEmail;
  });

  // When a Booking From date range is applied, sort results ascending by Booking From date.
  const bookingFromTime = (b: any) => {
    const raw = b.hotel_info?.check_in_date || b.check_in_date;
    if (!raw) return Number.MAX_SAFE_INTEGER;
    const dateStr = toYMD(raw);
    if (!dateStr) return Number.MAX_SAFE_INTEGER;
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(y, m - 1, d).getTime();
  };
  const dateRangeActive = Boolean(filters.searchWithDate);
  const displayedBookings = dateRangeActive
    ? [...filteredBookings].sort((a: any, b: any) => bookingFromTime(a) - bookingFromTime(b))
    : filteredBookings;

  const pagination = usePagination(displayedBookings);


  // Summary totals: admins see everything, other users only their own bookings
  const totalsBookings = (isAdmin() || isAccount())
    ? filteredBookings
    : filteredBookings.filter((b: any) => b.created_by === user?.id);
  const summaryTotals = {
    total: totalsBookings.reduce((s: number, b: any) => s + (Number(b.own_total_amount) || 0), 0),
    paid: totalsBookings.reduce((s: number, b: any) => s + (Number(b.own_paid_amount) || 0), 0),
    due: totalsBookings.reduce((s: number, b: any) => s + (Number(b.own_due_amount) || 0), 0),

  };
  
  useEffect(() => {
    pagination.resetPage();
  }, [searchTerm, filters]);

  useEffect(() => {
    if (pagination.currentPage > Math.max(1, pagination.totalPages)) {
      pagination.goToPage(pagination.totalPages);
    }
  }, [pagination.currentPage, pagination.totalPages]);

  const months = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"];
  const days = Array.from({ length: 31 }, (_, i) => (i + 1).toString());
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 10 }, (_, i) => (currentYear - i).toString());

  // Action handlers
  const handleViewDetails = async (booking: any) => {
    setSelectedBooking(booking);
    setViewDetailOwnHotelInfo([]);
    setViewDetailAnotherHotelInfo([]);
    setViewDetailSafariInfo([]);
    setViewDetailVehicleInfo([]);
    setViewDetailVolvoDMInfo([]);
    setViewDetailVolvoMDInfo([]);
    setShowViewDetailDialog(true);
    
    // Fetch all service bookings in parallel
    // Note: safari_bookings doesn't have transporter_id FK, uses safari_name field instead
    const [hotelRes, safariRes, vehicleRes, volvoRes] = await Promise.all([
      supabase
        .from("hotel_bookings")
        .select("*, own_hotels(name), another_hotels(name, cities(name))")
        .eq("booking_id", booking.id),
      supabase.from("safari_bookings").select("*").eq("booking_id", booking.id),
      supabase.from("vehicle_bookings").select("*, transporters(name)").eq("booking_id", booking.id),
      // Do not filter by route here because historical data uses multiple route formats
      // (e.g. "delhi_manali" vs "delhi_manali"). We'll split in-memory.
      // NOTE: volvo_bookings has no FK relationship to transporters in this schema,
      // so selecting transporters(name) triggers a PGRST200 error and returns no data.
      supabase.from("volvo_bookings").select("*").eq("booking_id", booking.id),
    ]);

    // Process hotel bookings - separate Own Hotels from Another Hotels
    if (hotelRes.data && hotelRes.data.length > 0) {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const roomIds = [...new Set(hotelRes.data.map((hb: any) => hb.room_type).filter((rt: any) => rt && uuidRegex.test(rt)))];
      let roomsMap: Record<string, string> = {};
      
      if (roomIds.length > 0) {
        const { data: roomsData } = await supabase.from("rooms").select("id, room_type, room_number").in("id", roomIds);
        roomsMap = (roomsData || []).reduce((acc: Record<string, string>, r: any) => ({ ...acc, [r.id]: r.room_type || r.room_number }), {});
      }

      // Separate Own Hotels from Another Hotels
      const ownHotelBookings = hotelRes.data.filter((hb: any) => hb.own_hotel_id && hb.own_hotels?.name);
      const anotherHotelBookings = hotelRes.data.filter((hb: any) => hb.hotel_id && hb.another_hotels?.name);

      setViewDetailOwnHotelInfo(ownHotelBookings.map((hb: any) => ({
        hotelName: hb.own_hotels?.name || "-",
        roomName: hb.room_type && uuidRegex.test(hb.room_type) ? (roomsMap[hb.room_type] || hb.room_type) : (hb.room_type || "-"),
        numberOfRooms: hb.number_of_rooms || 1,
        notes: hb.notes || "",
        checkIn: hb.check_in_date || "",
        checkOut: hb.check_out_date || "",
        totalAmount: hb.total_amount || 0,
        roomRate: hb.room_rate || 0,
      })));

      setViewDetailAnotherHotelInfo(anotherHotelBookings.map((hb: any) => ({
        hotelName: hb.another_hotels?.name || "-",
        roomName: hb.room_type && uuidRegex.test(hb.room_type) ? (roomsMap[hb.room_type] || hb.room_type) : (hb.room_type || "-"),
        numberOfRooms: hb.number_of_rooms || 1,
        notes: hb.notes || "",
        checkIn: hb.check_in_date || "",
        checkOut: hb.check_out_date || "",
        totalAmount: hb.total_amount || 0,
        roomRate: hb.room_rate || 0,
      })));
    }

    if (safariRes.data) {
      setViewDetailSafariInfo(safariRes.data.map((sb: any) => ({
        transporter: sb.safari_name || "-",
        safariDate: sb.safari_date,
        numberOfPersons: sb.number_of_persons || 0,
        ratePerPerson: sb.rate_per_person || 0,
        totalAmount: sb.total_amount || 0,
        notes: sb.notes || "",
      })));
    }

    if (vehicleRes.data) {
      setViewDetailVehicleInfo(vehicleRes.data.map((vb: any) => {
        const [vehicleDetails, ...noteParts] = String(vb.notes || "").split("\n");
        const vehicleNote = noteParts.join("\n").trim();

        return {
          vehicleType: vehicleDetails?.trim() || vb.vehicle_type || "-",
          transporter: vb.transporters?.name || "-",
          pickupDate: vb.pickup_date,
          rate: vb.rate || 0,
          totalAmount: vb.total_amount || 0,
          notes: vehicleNote,
        };
      }));
    }

    const normalizeRoute = (route: unknown) =>
      String(route ?? "")
        .toLowerCase()
        .replace(/\s+/g, "")
        .replace(/[-_]/g, "");

    const volvoRows = volvoRes.data || [];
    const dmRows = volvoRows.filter((v: any) => normalizeRoute(v.route) === "delhimanali");
    const mdRows = volvoRows.filter((v: any) => normalizeRoute(v.route) === "manalidelhi");

    const mapVolvoRow = (vb: any) => {
      const parsed = parseVolvoDetails(vb);
      return {
        numberOfSeats: vb.number_of_seats || 0,
        ticketNumber: vb.ticket_number || parsed.ticketNumber || "-",
        seatNumbers: vb.seat_numbers || parsed.seatNumbers || "-",
        transporter: transporters.find(t => t.id === parsed.transporterId)?.name || "-",
        travelDate: vb.travel_date,
        ratePerSeat: vb.rate_per_seat || 0,
        totalAmount: vb.total_amount || 0,
          notes: vb.notes || "",
      };
    };

    setViewDetailVolvoDMInfo(dmRows.map(mapVolvoRow));
    setViewDetailVolvoMDInfo(mdRows.map(mapVolvoRow));
  };

  const handlePrintBooking = (booking: any) => {
    setPrintBookingId(booking.id);
    // Wait for the receipt component to fully render before printing
    setTimeout(() => {
      window.print();
    }, 800);
  };

  const fetchBookingPayments = async (bookingId: string) => {
    const { data } = await supabase
      .from("payments")
      .select("id, amount, payment_date, payment_mode, reference_number, notes, approval_status, cities(name)")
      .eq("booking_id", bookingId)
      .order("payment_date", { ascending: false });
    setBookingPayments(data || []);
  };

  // Edit Payment states
  const [editingPayment, setEditingPayment] = useState<any>(null);
  const [editPaymentAmount, setEditPaymentAmount] = useState("");
  const [editPaymentMode, setEditPaymentMode] = useState("");
  const [editPaymentReference, setEditPaymentReference] = useState("");
  const [editPaymentCityId, setEditPaymentCityId] = useState("");
  const [showEditPaymentDialog, setShowEditPaymentDialog] = useState(false);

  const handleEditPaymentClick = (payment: any) => {
    if (!isAdmin()) return;
    setEditingPayment(payment);
    setEditPaymentAmount(payment.amount?.toString() || "");
    setEditPaymentMode(payment.payment_mode || "");
    setEditPaymentReference(payment.reference_number || "");
    setEditPaymentCityId(payment.city_id || "");
    setShowEditPaymentDialog(true);
  };

  const recalcBookingTotals = async (bookingId: string) => {
    try {
      const { data: booking } = await supabase
        .from("bookings")
        .select("total_amount")
        .eq("id", bookingId)
        .maybeSingle();
      const { data: pays } = await supabase
        .from("payments")
        .select("amount")
        .eq("booking_id", bookingId);
      const totalPaid = (pays || []).reduce((s: number, p: any) => s + (Number(p.amount) || 0), 0);
      const totalAmount = Number(booking?.total_amount || 0);
      const due = totalAmount - totalPaid;
      const status = totalPaid <= 0 ? "pending" : due <= 0 ? "paid" : "partial";
      await supabase
        .from("bookings")
        .update({ paid_amount: totalPaid, due_amount: due, payment_status: status })
        .eq("id", bookingId);
    } catch (e) {
      console.error("Recalc booking totals failed:", e);
    }
  };

  const handleEditPaymentSave = async () => {
    if (!isAdmin()) return;
    if (!editingPayment || !editPaymentAmount || !editPaymentMode) {
      toast.error("Please fill in required fields");
      return;
    }

    try {
      const { error } = await supabase
        .from("payments")
        .update({
          amount: parseFloat(editPaymentAmount),
          payment_mode: editPaymentMode,
          reference_number: editPaymentReference,
          city_id: editPaymentCityId || null,
        })
        .eq("id", editingPayment.id);

      if (error) throw error;

      const bookingId = editingPayment.booking_id || selectedBooking?.id;
      if (bookingId) await recalcBookingTotals(bookingId);

      toast.success("Payment updated successfully");
      setShowEditPaymentDialog(false);
      setEditingPayment(null);

      if (selectedBooking?.id) {
        await fetchBookingPayments(selectedBooking.id);
      }
      fetchBookings();
    } catch (error) {
      console.error("Error updating payment:", error);
      toast.error("Failed to update payment");
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    if (!isAdmin()) return;
    if (!window.confirm("Are you sure you want to delete this payment?")) {
      return;
    }

    try {
      const bookingId = selectedBooking?.id;
      const { error } = await supabase
        .from("payments")
        .delete()
        .eq("id", paymentId);

      if (error) throw error;

      if (bookingId) await recalcBookingTotals(bookingId);

      toast.success("Payment deleted successfully");

      if (bookingId) {
        await fetchBookingPayments(bookingId);
      }
      fetchBookings();
    } catch (error) {
      console.error("Error deleting payment:", error);
      toast.error("Failed to delete payment");
    }
  };


  const handleViewPayment = async (booking: any) => {
    // Use the same service-wise payment dialog for both admin and user panels
    setSelectedAdminBookingId(booking.id);
    setShowAdminViewPaymentDialog(true);
  };

  const handleRefundPayment = (booking: any) => {
    navigate(isAdminRoute ? `/admin/refund-payments?id=${booking.id}` : `/refunds?id=${booking.id}`);
  };

  const handleEditBooking = async (booking: any) => {
    setSafariDateError(false);
    
    try {
      // Fetch all related booking data
      const [hotelData, volvoData, safariData, vehicleData, expenseData, visaData, cruiseData] = await Promise.all([
        supabase.from("hotel_bookings").select("*").eq("booking_id", booking.id),
        supabase.from("volvo_bookings").select("*").eq("booking_id", booking.id),
        supabase.from("safari_bookings").select("*").eq("booking_id", booking.id).order("created_at").order("id"),
        supabase.from("vehicle_bookings").select("*").eq("booking_id", booking.id),
        supabase.from("group_expenses").select("*").eq("booking_id", booking.id),
        (supabase as any).from("visa_bookings").select("*").eq("booking_id", booking.id),
        (supabase as any).from("cruise_bookings").select("*").eq("booking_id", booking.id)
      ]);

      for (const result of [hotelData, volvoData, safariData, vehicleData, expenseData, visaData, cruiseData]) {
        if (result.error) throw result.error;
      }

      const hotelRows = hotelData.data || [];
      const hotelBooking = hotelRows.find((h: any) => h.own_hotel_id) || hotelRows.find((h: any) => !h.hotel_id);
      const anotherHotelRows = hotelRows.filter((h: any) => h.hotel_id);
      const { delhiManali: delhiManaliVolvo, manaliDelhi: manaliDelhiVolvo } = findSavedVolvoLegs(volvoData.data || []);
      const [safariBooking, ...otherSafariRows] = safariData.data || [];
      const safariJourneyDate = getSavedSafariJourneyDate(safariBooking?.safari_date, booking.safari_journey_date);
      setEditingBookingId(booking.id);
      setSafariEdit(safariBooking ? {
        bookingId: booking.id,
        serviceId: safariBooking.id,
        journeyDate: safariJourneyDate,
        otherSafariTotal: otherSafariRows.reduce((total, row) => total + (row.total_amount ?? 0), 0),
      } : null);
      const visaBooking = visaData.data?.[0];
      const cruiseBooking = cruiseData.data?.[0];
      const vehicleBooking = vehicleData.data?.[0];
      const groupExpense = expenseData.data?.[0];

      // Pre-fill form with ALL booking data
      setFormData({
        booking_type: booking.booking_type || "agent",
        agent_id: booking.agent_id || "",
        reference: booking.reference || "",
        reference_email: booking.reference_email || "",
        customer_name: booking.customer_name || "",
        address: booking.address || "",
        contact_no: booking.contact_no || "",
        email: booking.email || "",
        adults: booking.adults || 1,
        children: booking.children || 0,
        notes: booking.notes || "",
        check_in_date: booking.check_in_date || "",
        check_out_date: booking.check_out_date || "",
        include_booking: booking.include_booking || false,
        include_delhi_manali: !!delhiManaliVolvo,
        include_manali_delhi: !!manaliDelhiVolvo,
        include_safari: !!safariBooking,
        include_another_hotel: booking.include_another_hotel || false,
        include_additional_vehicle: booking.include_additional_vehicle || false,
        include_group_expenses: booking.include_group_expenses || false,
        include_visa: !!visaBooking,
        include_cruise: !!cruiseBooking,
        agent_commission: booking.agent_commission?.toString() || "",
        cheque_no: booking.cheque_no || "",
        // Hotel booking data - use own_hotel_id if available
        booking_hotel_id: hotelBooking?.own_hotel_id || hotelBooking?.hotel_id || "",
        booking_room: hotelBooking ? (hotelBooking.room_type && hotelBooking.number_of_rooms !== 0 ? hotelBooking.room_type : "none") : "",
        booking_num_rooms: hotelBooking?.number_of_rooms?.toString() ?? "",
        booking_room_number: parseHotelNotes(hotelBooking?.notes).roomNumber,
        booking_package_type: parseHotelNotes(hotelBooking?.notes).packageType,
        booking_selected_package: parseHotelNotes(hotelBooking?.notes).selectedPackage,
        booking_custom_package: parseHotelNotes(hotelBooking?.notes).customPackage,
        booking_price: hotelBooking?.total_amount?.toString() || "",
        booking_from: hotelBooking?.check_in_date || booking.check_in_date || getTodayIso(),
        booking_to: hotelBooking?.check_out_date || booking.check_out_date || getTomorrowIso(),
        // Delhi-Manali volvo data
        dm_num_tickets: delhiManaliVolvo?.number_of_seats?.toString() || "",
        dm_ticket_no: parseVolvoDetails(delhiManaliVolvo).ticketNumber,
        dm_seat_no: parseVolvoDetails(delhiManaliVolvo).seatNumbers,
        dm_transporter_id: parseVolvoDetails(delhiManaliVolvo).transporterId,
        dm_booking_date: parseVolvoDetails(delhiManaliVolvo).bookingDate,
        dm_journey_date: delhiManaliVolvo?.travel_date || "",
        dm_booking_price: delhiManaliVolvo?.rate_per_seat?.toString() || "",
        dm_selling_price: delhiManaliVolvo?.total_amount?.toString() || "",
        // Manali-Delhi volvo data
        md_num_tickets: manaliDelhiVolvo?.number_of_seats?.toString() || "",
        md_ticket_no: parseVolvoDetails(manaliDelhiVolvo).ticketNumber,
        md_seat_no: parseVolvoDetails(manaliDelhiVolvo).seatNumbers,
        md_transporter_id: parseVolvoDetails(manaliDelhiVolvo).transporterId,
        md_booking_date: parseVolvoDetails(manaliDelhiVolvo).bookingDate,
        md_journey_date: manaliDelhiVolvo?.travel_date || "",
        md_booking_price: manaliDelhiVolvo?.rate_per_seat?.toString() || "",
        md_selling_price: manaliDelhiVolvo?.total_amount?.toString() || "",
        // Safari data
        safari_transporter_id: safariBooking?.notes?.match(/\[Transporter ID:\s*([^\]]+)\]/)?.[1]
          || transporters.find(t => t.name?.trim().toLowerCase() === safariBooking?.safari_name?.trim().toLowerCase())?.id
          || "",
        safari_num: safariBooking?.number_of_persons?.toString() || "",
        safari_booking_date: "",
        safari_journey_date: safariBooking ? safariJourneyDate : "",
        safari_booking_price: safariBooking?.rate_per_person?.toString() || "",
        safari_selling_price: safariBooking?.total_amount?.toString() || "",
        safari_note: (safariBooking?.notes || "").replace(/\[Transporter ID:\s*[^\]]+\]/g, "").trim(),
        visa_name: visaBooking?.visa_name || "",
        visa_num: visaBooking?.number_of_persons?.toString() || "",
        visa_journey_date: visaBooking?.visa_date || "",
        visa_booking_price: visaBooking?.rate_per_person?.toString() || "",
        visa_selling_price: visaBooking?.total_amount?.toString() || "",
        visa_note: visaBooking?.notes || "",
        cruise_name: cruiseBooking?.cruise_name || "",
        cruise_num: cruiseBooking?.number_of_persons?.toString() || "",
        cruise_journey_date: cruiseBooking?.cruise_date || "",
        cruise_booking_price: cruiseBooking?.rate_per_person?.toString() || "",
        cruise_selling_price: cruiseBooking?.total_amount?.toString() || "",
        cruise_note: cruiseBooking?.notes || "",
        // Another hotel data is now managed via anotherHotelsList state
        // Vehicle data
        vehicle_details: vehicleBooking?.notes?.split("\n")[0] || "",
        vehicle_booking_price: vehicleBooking?.rate?.toString() || "",
        vehicle_selling_price: vehicleBooking?.total_amount?.toString() || "",
        vehicle_transporter_id: vehicleBooking?.transporter_id || "",
        vehicle_booking_date: vehicleBooking?.pickup_date || "",
        vehicle_journey_date: vehicleBooking?.dropoff_date || "",
        vehicle_note: vehicleBooking?.notes?.split("\n")[1] || "",
        // Group expense data
        group_expense_amount: groupExpense?.amount?.toString() || "",
        group_expense_details: groupExpense?.description || ""
      });

      // Load all additional vehicles for editing
      const loadedVehicles = (vehicleData.data || []).map((vb: any) => {
        const [details, ...noteParts] = String(vb.notes || "").split("\n");
        return {
          details: details || "",
          transporter_id: vb.transporter_id || "",
          booking_price: vb.rate?.toString() || "",
          selling_price: vb.total_amount?.toString() || "",
          booking_date: vb.pickup_date || "",
          journey_date: vb.dropoff_date || "",
          note: noteParts.join("\n").trim()
        } as VehicleEntry;
      });
      setVehiclesList(loadedVehicles.length ? loadedVehicles : [{ ...emptyVehicleEntry }]);

      // Load existing Another Hotel rows so editing does not wipe them
      setAnotherHotelsList(
        anotherHotelRows.length
          ? anotherHotelRows.map((h: any) => ({
              hotel_id: h.hotel_id || "",
              num_rooms: h.number_of_rooms?.toString() || "",
              room_type: h.room_type || "",
              check_in: h.check_in_date || "",
              check_out: h.check_out_date || "",
              booking_price: h.room_rate?.toString() || "",
              selling_price: h.total_amount?.toString() || "",
              note: h.notes || ""
            }))
          : [{ hotel_id: "", num_rooms: "", room_type: "", check_in: "", check_out: "", booking_price: "", selling_price: "", note: "" }]
      );

      setShowForm(true);
      toast.success("Booking loaded for editing");
    } catch (error) {
      console.error("Error loading booking for edit:", error);
      toast.error("Failed to load booking details");
    }
  };

  const handleAddPayment = async (booking: any) => {
    setSelectedBooking(booking);
    setPaymentAmount("");
    setPaymentMode("");
    setPaymentReference("");
    setPaymentCityId("");
    setPaymentType("");
    setPaymentOtherNote("");
    setPaymentModuleTotals({});
    fetchCities();
    setShowPaymentDialog(true);

    // Load per-module (service-wise) amounts so the dialog can show the
    // respective module's total & due instead of the whole booking amount.
    try {
      const [safari, hotels, vehicle, volvo, visa, cruise] = await Promise.all([
        supabase.from("safari_bookings").select("total_amount, paid_amount, due_amount").eq("booking_id", booking.id),
        supabase.from("hotel_bookings").select("total_amount, paid_amount, due_amount, own_hotel_id").eq("booking_id", booking.id),
        supabase.from("vehicle_bookings").select("total_amount, paid_amount, due_amount").eq("booking_id", booking.id),
        supabase.from("volvo_bookings").select("total_amount, paid_amount, due_amount, route").eq("booking_id", booking.id),
        (supabase as any).from("visa_bookings").select("total_amount, paid_amount, due_amount").eq("booking_id", booking.id),
        (supabase as any).from("cruise_bookings").select("total_amount, paid_amount, due_amount").eq("booking_id", booking.id),
      ]);

      const sum = (rows: any[] | null | undefined) => ({
        total: (rows || []).reduce((s, r) => s + (Number(r.total_amount) || 0), 0),
        paid: (rows || []).reduce((s, r) => s + (Number(r.paid_amount) || 0), 0),
        due: (rows || []).reduce((s, r) => s + paymentBalance(r.total_amount, r.paid_amount), 0),
      });

      const volvoRows = (volvo.data as any[]) || [];
      const hotelRows = (hotels.data as any[]) || [];
      const totals: Record<string, { total: number; paid: number; due: number }> = {
        booking: {
          total: Number(booking.own_total_amount ?? booking.total_amount ?? 0),
          paid: Number(booking.own_paid_amount ?? booking.paid_amount ?? 0),
          due: paymentBalance(booking.own_total_amount ?? booking.total_amount, booking.own_paid_amount ?? booking.paid_amount),
        },
        safari: sum(safari.data as any[]),
        another_hotel: sum(hotelRows.filter(h => !h.own_hotel_id)),
        vehicle: sum(vehicle.data as any[]),
        delhi_manali: sum(volvoRows.filter(v => v.route === "delhi_manali")),
        manali_delhi: sum(volvoRows.filter(v => v.route === "manali_delhi")),
        visa: sum(visa.data as any[]),
        cruise: sum(cruise.data as any[]),
      };
      setPaymentModuleTotals(totals);
    } catch (e) {
      console.error("Failed to load module totals for payment dialog:", e);
    }
  };


  const canCancelBooking = (booking: { created_by?: string | null }) =>
    !!user && (booking.created_by === user.id || isAdmin() || isAccount() || hasRole("manager"));

  const handleCancelBooking = (booking: any) => {
    setSelectedBooking(booking);
    setCancellationReason("");
    setCancellationCharge("0");
    setCancellationPaymentMode("");
    setCancellationChequeNo("");
    setCancellationBookingPrice(String(booking?.total_amount ?? 0));
    setShowCancelDialog(true);
  };

  const submitPayment = async () => {
    if (!paymentAmount || !paymentMode) {
      toast.error("Please fill in required fields");
      return;
    }

    if (isSubmittingPayment) return;
    setIsSubmittingPayment(true);

    try {
      const amount = parseFloat(paymentAmount);
      
      // Insert payment record
      const { error: paymentError } = await supabase
        .from("payments")
        .insert({
          booking_id: selectedBooking.id,
          amount: amount,
          payment_mode: paymentMode,
          reference_number: paymentReference,
          payment_date: new Date().toISOString().split('T')[0],
          city_id: paymentCityId || null,
          payment_type: paymentType || null,
          notes: paymentType === "other" ? (paymentOtherNote || null) : null,
        });

      if (paymentError) throw paymentError;

      await recalcBookingTotals(selectedBooking.id);

      toast.success("Payment added successfully");
      setShowPaymentDialog(false);
      fetchBookings();
    } catch (error) {
      console.error("Payment error:", error);
      toast.error("Failed to add payment");
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const submitCancellation = async () => {
    if (!selectedBooking || cancellationInProgress.current) return;
    const charges = Number(cancellationCharge || "0");
    const editedPrice = Number(cancellationBookingPrice);
    if (!Number.isFinite(charges) || charges < 0 || !Number.isFinite(editedPrice) || editedPrice < 0) {
      toast.error("Enter valid non-negative booking price and cancellation charge");
      return;
    }
    cancellationInProgress.current = true;
    setIsCancellingBooking(true);
    try {
      const { error } = await supabase.rpc("cancel_booking", {
        p_booking_id: selectedBooking.id,
        p_charges: charges,
        p_booking_total: editedPrice,
        p_reason: cancellationReason || `Payment Mode: ${cancellationPaymentMode}${cancellationChequeNo ? `, Cheque No: ${cancellationChequeNo}` : ''}`,
      });
      if (error) throw error;

      toast.success("Booking cancelled successfully");
      setShowCancelDialog(false);
      fetchBookings();
    } catch (error) {
      console.error("Cancellation error:", error);
      const message = (error as { message?: string })?.message;
      toast.error(message || "Failed to cancel booking");
    } finally {
      cancellationInProgress.current = false;
      setIsCancellingBooking(false);
    }
  };

  const bookingListMessage = bookingLoadStatus === "loading" ? (
    <span role="status">Loading bookings…</span>
  ) : bookingLoadStatus === "error" ? (
    <div role="alert">
      Couldn’t load bookings.{" "}
      <button type="button" className="font-medium underline" onClick={reloadBookingList}>Try again</button>
    </div>
  ) : filteredBookings.length === 0 ? "No bookings found" : null;

  return (
    <div className="bookings-page min-h-screen bg-background">
      <div className="print:hidden">
        {!isAdminRoute && <Header title="Booking Management" />}
        <main className="p-3">
        <LegacyPanelHeader
          className="mb-3"
          title={showForm ? (editingBookingId ? "Edit Booking" : "Create Booking") : "View Booking"}
          right={
            <div className="flex gap-2">
              {!showForm && (
                <Button
                  onClick={resetBookingSearch}
                  variant="outline"
                  size="sm"
                  className="bg-white/10 border-white/40 text-white hover:bg-white/20 hover:text-white"
                >
                  View All
                </Button>
              )}
              <Button
                onClick={() => {
                  setShowForm(!showForm);
                  if (!showForm) {
                    setEditingBookingId(null);
                  }
                }}
                className="bg-gradient-primary"
                size="sm"
              >
                <Plus className="h-3 w-3 mr-1" />
                {showForm ? "View Bookings" : "Create Booking"}
              </Button>
            </div>
          }
        />

        {showForm ? (
          <div className="flex justify-center px-4">
          <Card className="w-full max-w-7xl border-[#d9a89a]" style={{ backgroundColor: '#F5E6E0' }}>
            <CardHeader className="py-2 px-4">
              <p className="text-[10px] text-red-500 text-right m-0">*  - Required fields</p>
            </CardHeader>
            <CardContent className="p-4 [&_input]:bg-white [&_input]:border-[#d9a89a] [&_textarea]:bg-white [&_textarea]:border-[#d9a89a] [&_button[role=combobox]]:bg-white [&_button[role=combobox]]:border-[#d9a89a]">

              <form onSubmit={(event) => { event.preventDefault(); void saveBooking(); }} className="space-y-1">
                {/* Type */}
                <CompactFormRow label="Type" required>
                  <RadioGroup
                    value={formData.booking_type}
                    onValueChange={(value) => setFormData({ ...formData, booking_type: value })}
                    className="flex gap-3"
                  >
                    <div className="flex items-center space-x-1">
                      <RadioGroupItem value="agent" id="agent" className="h-3 w-3" />
                      <Label htmlFor="agent" className="text-[11px]">Agent</Label>
                    </div>
                    <div className="flex items-center space-x-1">
                      <RadioGroupItem value="direct" id="direct" className="h-3 w-3" />
                      <Label htmlFor="direct" className="text-[11px]">Direct from customer</Label>
                    </div>
                  </RadioGroup>
                </CompactFormRow>

                {/* Agent Selection */}
                {formData.booking_type === "agent" && (
                  <CompactFormRow label="Agent" required>
                    <Select
                      value={formData.agent_id}
                      onValueChange={(value) => setFormData({ ...formData, agent_id: value === "none" ? "" : value })}
                    >
                      <SelectTrigger className="w-64">
                        <SelectValue placeholder="-----Select-----" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">----Select----</SelectItem>
                        {agents.map((agent) => (
                          <SelectItem key={agent.id} value={agent.id}>
                            {agent.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </CompactFormRow>
                )}

                <CompactFormRow label="Reference">
                  <Input
                    value={formData.reference}
                    onChange={(e) => setFormData({ ...formData, reference: e.target.value })}
                    className="w-64"
                  />
                </CompactFormRow>

                <CompactFormRow label="Reference Email">
                  <Input
                    type="email"
                    value={formData.reference_email}
                    onChange={(e) => setFormData({ ...formData, reference_email: e.target.value })}
                    className="w-64"
                  />
                </CompactFormRow>

                <CompactFormRow label="Customer Name">
                  <Input
                    value={formData.customer_name}
                    onChange={(e) => setFormData({ ...formData, customer_name: e.target.value })}
                    className="w-64"
                  />
                </CompactFormRow>

                <CompactFormRow label="Address">
                  <Textarea
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    rows={2}
                    className="w-64"
                  />
                </CompactFormRow>

                <CompactFormRow label="Contact No.">
                  <Input
                    value={formData.contact_no}
                    onChange={(e) => setFormData({ ...formData, contact_no: e.target.value })}
                    className="w-64"
                  />
                </CompactFormRow>

                <CompactFormRow label="Email">
                  <Input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-64"
                  />
                </CompactFormRow>

                <CompactFormRow label="No of People">
                  <div className="flex gap-2 items-center">
                    <Input
                      type="number"
                      min="0"
                      value={formData.adults}
                      onChange={(e) => setFormData({ ...formData, adults: parseInt(e.target.value) || 0 })}
                      className="w-16"
                    />
                    <span className="text-[11px]">Adult</span>
                    <Input
                      type="number"
                      min="0"
                      value={formData.children}
                      onChange={(e) => setFormData({ ...formData, children: parseInt(e.target.value) || 0 })}
                      className="w-16"
                    />
                    <span className="text-[11px]">Children</span>
                  </div>
                </CompactFormRow>

                <CompactFormRow label="Note">
                  <Textarea
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    rows={2}
                    className="w-64"
                  />
                </CompactFormRow>

                {/* Service Inclusions */}
                {canSeeBookingSection && (
                  <CompactFormRow label="Booking">
                    <RadioGroup
                      value={formData.include_booking ? "yes" : "no"}
                      onValueChange={(value) => setFormData(prev => ({
                        ...prev,
                        include_booking: value === "yes",
                        booking_from: prev.booking_from || getTodayIso(),
                        booking_to: prev.booking_to || getTomorrowIso()
                      }))}
                      className="flex gap-3"
                    >
                      <div className="flex items-center space-x-1">
                        <RadioGroupItem value="yes" id="booking-yes" className="h-3 w-3" />
                        <Label htmlFor="booking-yes" className="text-[11px]">Yes</Label>
                      </div>
                      <div className="flex items-center space-x-1">
                        <RadioGroupItem value="no" id="booking-no" className="h-3 w-3" />
                        <Label htmlFor="booking-no" className="text-[11px]">No</Label>
                      </div>
                    </RadioGroup>
                  </CompactFormRow>
                )}

                {/* Booking Details Section */}
                {canSeeBookingSection && formData.include_booking && (
                  <div className="ml-28 border-l-2 border-primary/30 pl-3 py-1 space-y-1">
                    <CompactFormRow label="Hotel" className="!w-auto">
                      <Select
                        value={bookingHotelId}
                        onValueChange={(value) => setFormData((prev) => ({
                          ...prev,
                          booking_hotel_id: value === "none" ? "" : value,
                          booking_room: "",
                          booking_room_number: "",
                        }))}
                      >
                        <SelectTrigger className="w-48">
                          <SelectValue placeholder="-----Select-----" />
                        </SelectTrigger>
                        <SelectContent className="bg-background z-50">
                          <SelectItem value="none">----Select----</SelectItem>
                          {ownHotels.map((hotel) => (
                            <SelectItem key={hotel.id} value={hotel.id}>
                              {hotel.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </CompactFormRow>

                    <CompactFormRow label="Room" className="!w-auto">
                      <Select
                        value={formData.booking_room}
                        onValueChange={(value) => setFormData((prev) => ({ ...prev, booking_room: value }))}
                        disabled={!bookingHotelId || bookingRoomsLoading}
                      >
                        <SelectTrigger className="w-48">
                          <SelectValue placeholder={bookingRoomsLoading ? "Loading rooms…" : "-----Select-----"} />
                        </SelectTrigger>
                        <SelectContent className="bg-background z-50">
                          <SelectItem value="none">----Select----</SelectItem>
                          {bookingRooms.map((room) => (
                            <SelectItem key={room.id} value={room.id}>
                              {room.room_number} - {room.room_type}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {bookingRoomsError && (
                        <Button
                          type="button"
                          variant="link"
                          size="sm"
                          disabled={bookingRoomsFetching}
                          onClick={() => void refetchBookingRooms()}
                        >
                          Could not load rooms. Retry
                        </Button>
                      )}
                    </CompactFormRow>

                    <CompactFormRow label="No of Rooms" className="!w-auto">
                      <Input
                        type="number"
                        min="0"
                        value={formData.booking_room === "none" ? "0" : formData.booking_num_rooms}
                        disabled={formData.booking_room === "none"}
                        onChange={(e) => setFormData({ ...formData, booking_num_rooms: e.target.value })}
                        className="w-20"
                      />
                    </CompactFormRow>

                    <CompactFormRow label="Room Number" className="!w-auto">
                      <Input
                        placeholder="Optional"
                        value={formData.booking_room_number || ""}
                        onChange={(e) => setFormData({ ...formData, booking_room_number: e.target.value })}
                        className="w-24"
                      />
                    </CompactFormRow>

                    <CompactFormRow label="Package Type" className="!w-auto">
                      <RadioGroup
                        value={formData.booking_package_type}
                        onValueChange={(value) => setFormData({ ...formData, booking_package_type: value })}
                        className="flex gap-3"
                      >
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="select" id="pkg-select" className="h-3 w-3" />
                          <Label htmlFor="pkg-select" className="text-[11px]">Select Package</Label>
                        </div>
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="custom" id="pkg-custom" className="h-3 w-3" />
                          <Label htmlFor="pkg-custom" className="text-[11px]">Custom Package</Label>
                        </div>
                      </RadioGroup>
                    </CompactFormRow>

                    {formData.booking_package_type === "select" && (
                      <CompactFormRow label="Package" className="!w-auto">
                        <select
                          value={formData.booking_selected_package}
                          onChange={(e) => setFormData({ ...formData, booking_selected_package: e.target.value })}
                          className="h-6 text-[11px] border border-input bg-background px-1 rounded-sm w-48"
                        >
                          <option value="">--Select Package--</option>
                          <option value="EP">EP (Room Only)</option>
                          <option value="CP">CP (Room + Breakfast)</option>
                          <option value="MAP">MAP (Breakfast + Dinner)</option>
                          <option value="AP">AP (All Meals)</option>
                        </select>
                      </CompactFormRow>
                    )}


                    {formData.booking_package_type === "custom" && (
                      <CompactFormRow label="Package Note" className="!w-auto">
                        <Textarea
                          placeholder="Enter custom package details..."
                          value={formData.booking_custom_package}
                          onChange={(e) => setFormData({ ...formData, booking_custom_package: e.target.value })}
                          rows={2}
                          className="w-48"
                        />
                      </CompactFormRow>
                    )}

                    <CompactFormRow label="Price" className="!w-auto">
                      <Input
                        type="number"
                        step="0.01"
                        value={formData.booking_price}
                        onChange={(e) => setFormData({ ...formData, booking_price: e.target.value })}
                        className="w-24"
                      />
                    </CompactFormRow>

                    <div className="flex gap-2">
                      <CompactFormRow label="From" className="!w-auto">
                        <LegacyDatePicker
                          value={formData.booking_from}
                          onChange={(e) => setFormData((prev) => ({ ...prev, booking_from: e.target.value }))}
                          className="w-32"
                        />
                      </CompactFormRow>
                      <CompactFormRow label="To" className="!w-auto">
                        <LegacyDatePicker
                          value={formData.booking_to}
                          onChange={(e) => setFormData((prev) => ({ ...prev, booking_to: e.target.value }))}
                          className="w-32"
                        />
                      </CompactFormRow>
                    </div>
                  </div>
                )}

                {/* DELHI - MANALI Toggle + Details */}
                {canSeeDelhiManaliSection && (
                  <>
                    <CompactFormRow label="DELHI - MANALI">
                      <RadioGroup
                        value={formData.include_delhi_manali ? "yes" : "no"}
                        onValueChange={(value) => setFormData({ ...formData, include_delhi_manali: value === "yes" })}
                        className="flex gap-3"
                      >
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="yes" id="dm-yes" className="h-3 w-3" />
                          <Label htmlFor="dm-yes" className="text-[11px]">Yes</Label>
                        </div>
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="no" id="dm-no" className="h-3 w-3" />
                          <Label htmlFor="dm-no" className="text-[11px]">No</Label>
                        </div>
                      </RadioGroup>
                    </CompactFormRow>
                    {formData.include_delhi_manali && (
                      <div className="ml-28 border-l-2 border-primary/30 pl-3 py-1 space-y-1">
                        <CompactFormRow label="No. Tickets" className="!w-auto">
                          <Input
                            type="number"
                            min="1"
                            value={formData.dm_num_tickets}
                            onChange={(e) => setFormData({ ...formData, dm_num_tickets: e.target.value })}
                            className="w-20"
                          />
                        </CompactFormRow>
                        <CompactFormRow label="Ticket No." className="!w-auto">
                          <Input
                            value={formData.dm_ticket_no}
                            onChange={(e) => setFormData({ ...formData, dm_ticket_no: e.target.value })}
                            className="w-32"
                          />
                        </CompactFormRow>
                        <CompactFormRow label="Seat No." className="!w-auto">
                          <Input
                            value={formData.dm_seat_no}
                            onChange={(e) => setFormData({ ...formData, dm_seat_no: e.target.value })}
                            className="w-32"
                          />
                        </CompactFormRow>
                        <CompactFormRow label="Transporter" className="!w-auto">
                          <Select
                            value={formData.dm_transporter_id}
                            onValueChange={(value) => setFormData({ ...formData, dm_transporter_id: value === "none" ? "" : value })}
                          >
                            <SelectTrigger className="w-40">
                              <SelectValue placeholder="Select" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">----Select----</SelectItem>
                              {transporters.map((transporter) => (
                                <SelectItem key={transporter.id} value={transporter.id}>
                                  {transporter.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </CompactFormRow>
                        <div className="flex gap-2">
                          <CompactFormRow label="Booking Date" className="!w-auto">
                            <LegacyDatePicker
                              value={formData.dm_booking_date}
                              onChange={(e) => setFormData((prev) => ({ ...prev, dm_booking_date: e.target.value }))}
                              className="w-32"
                            />
                          </CompactFormRow>
                          <CompactFormRow label="Journey Date" className="!w-auto">
                            <LegacyDatePicker
                              value={formData.dm_journey_date}
                              showEmpty
                              onChange={(e) => setFormData((prev) => ({ ...prev, dm_journey_date: e.target.value }))}
                              className="w-32"
                            />
                          </CompactFormRow>
                        </div>
                        <div className="flex gap-2">
                          <CompactFormRow label="Booking Price" className="!w-auto">
                            <Input
                              type="number"
                              step="0.01"
                              value={formData.dm_booking_price}
                              onChange={(e) => setFormData({ ...formData, dm_booking_price: e.target.value })}
                              className="w-24"
                            />
                          </CompactFormRow>
                          <CompactFormRow label="Selling Price" className="!w-auto">
                            <Input
                              type="number"
                              step="0.01"
                              value={formData.dm_selling_price}
                              onChange={(e) => setFormData({ ...formData, dm_selling_price: e.target.value })}
                              className="w-24"
                            />
                          </CompactFormRow>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* MANALI - DELHI Toggle + Details */}
                {canSeeManaliDelhiSection && (
                  <>
                    <CompactFormRow label="MANALI - DELHI">
                      <RadioGroup
                        value={formData.include_manali_delhi ? "yes" : "no"}
                        onValueChange={(value) => setFormData({ ...formData, include_manali_delhi: value === "yes" })}
                        className="flex gap-3"
                      >
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="yes" id="md-yes" className="h-3 w-3" />
                          <Label htmlFor="md-yes" className="text-[11px]">Yes</Label>
                        </div>
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="no" id="md-no" className="h-3 w-3" />
                          <Label htmlFor="md-no" className="text-[11px]">No</Label>
                        </div>
                      </RadioGroup>
                    </CompactFormRow>
                    {formData.include_manali_delhi && (
                      <div className="ml-28 border-l-2 border-primary/30 pl-3 py-1 space-y-1">
                        <CompactFormRow label="No. Tickets" className="!w-auto">
                          <Input
                            type="number"
                            min="1"
                            value={formData.md_num_tickets}
                            onChange={(e) => setFormData({ ...formData, md_num_tickets: e.target.value })}
                            className="w-20"
                          />
                        </CompactFormRow>
                        <CompactFormRow label="Ticket No." className="!w-auto">
                          <Input
                            value={formData.md_ticket_no}
                            onChange={(e) => setFormData({ ...formData, md_ticket_no: e.target.value })}
                            className="w-32"
                          />
                        </CompactFormRow>
                        <CompactFormRow label="Seat No." className="!w-auto">
                          <Input
                            value={formData.md_seat_no}
                            onChange={(e) => setFormData({ ...formData, md_seat_no: e.target.value })}
                            className="w-32"
                          />
                        </CompactFormRow>
                        <CompactFormRow label="Transporter" className="!w-auto">
                          <Select
                            value={formData.md_transporter_id}
                            onValueChange={(value) => setFormData({ ...formData, md_transporter_id: value === "none" ? "" : value })}
                          >
                            <SelectTrigger className="w-40">
                              <SelectValue placeholder="Select" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">----Select----</SelectItem>
                              {transporters.map((transporter) => (
                                <SelectItem key={transporter.id} value={transporter.id}>
                                  {transporter.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </CompactFormRow>
                        <div className="flex gap-2">
                          <CompactFormRow label="Booking Date" className="!w-auto">
                            <LegacyDatePicker
                              value={formData.md_booking_date}
                              onChange={(e) => setFormData((prev) => ({ ...prev, md_booking_date: e.target.value }))}
                              className="w-32"
                            />
                          </CompactFormRow>
                          <CompactFormRow label="Journey Date" className="!w-auto">
                            <LegacyDatePicker
                              value={formData.md_journey_date}
                              showEmpty
                              onChange={(e) => setFormData((prev) => ({ ...prev, md_journey_date: e.target.value }))}
                              className="w-32"
                            />
                          </CompactFormRow>
                        </div>
                        <div className="flex gap-2">
                          <CompactFormRow label="Booking Price" className="!w-auto">
                            <Input
                              type="number"
                              step="0.01"
                              value={formData.md_booking_price}
                              onChange={(e) => setFormData({ ...formData, md_booking_price: e.target.value })}
                              className="w-24"
                            />
                          </CompactFormRow>
                          <CompactFormRow label="Selling Price" className="!w-auto">
                            <Input
                              type="number"
                              step="0.01"
                              value={formData.md_selling_price}
                              onChange={(e) => setFormData({ ...formData, md_selling_price: e.target.value })}
                              className="w-24"
                            />
                          </CompactFormRow>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* Safari Toggle + Details */}
                {canSeeSafariSection && (
                  <>
                    <CompactFormRow label="Safari">
                      <RadioGroup
                        value={formData.include_safari ? "yes" : "no"}
                        onValueChange={(value) => setFormData({ ...formData, include_safari: value === "yes" })}
                        className="flex gap-3"
                      >
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="yes" id="safari-yes" className="h-3 w-3" />
                          <Label htmlFor="safari-yes" className="text-[11px]">Yes</Label>
                        </div>
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="no" id="safari-no" className="h-3 w-3" />
                          <Label htmlFor="safari-no" className="text-[11px]">No</Label>
                        </div>
                      </RadioGroup>
                    </CompactFormRow>
                    {formData.include_safari && (
                      <div className="ml-28 border-l-2 border-primary/30 pl-3 py-1 space-y-1">
                        <CompactFormRow label="Transporter" className="!w-auto">
                          <Select
                            value={formData.safari_transporter_id}
                            onValueChange={(value) => setFormData({ ...formData, safari_transporter_id: value === "none" ? "" : value })}
                          >
                            <SelectTrigger className="w-40">
                              <SelectValue placeholder="Select" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">----Select----</SelectItem>
                              {transporters.map((transporter) => (
                                <SelectItem key={transporter.id} value={transporter.id}>
                                  {transporter.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </CompactFormRow>
                        <CompactFormRow label="No. Safari" className="!w-auto">
                          <Input
                            type="number"
                            min="1"
                            value={formData.safari_num}
                            onChange={(e) => setFormData({ ...formData, safari_num: e.target.value })}
                            className="w-20"
                          />
                        </CompactFormRow>
                        <div className="flex gap-2">
                          <CompactFormRow label="Booking Date" className="!w-auto">
                            <LegacyDatePicker
                              value={formData.safari_booking_date}
                              onChange={(e) => setFormData((prev) => ({ ...prev, safari_booking_date: e.target.value }))}
                              className="w-32"
                            />
                          </CompactFormRow>
                          <CompactFormRow label={allowUndatedSafari ? "Journey Date" : "Journey Date *"} className="!w-auto">
                            <div ref={safariDateField}>
                              <LegacyDatePicker
                                name="safari_journey_date"
                                label="Safari journey date"
                                value={formData.safari_journey_date}
                                showEmpty
                                invalid={safariDateError && !formData.safari_journey_date}
                                describedBy={(safariDateError || allowUndatedSafari) && !formData.safari_journey_date ? "safari-journey-date-help" : undefined}
                                onChange={(e) => {
                                  setSafariDateError(false);
                                  setFormData((prev) => ({ ...prev, safari_journey_date: e.target.value }));
                                }}
                                className="w-32"
                              />
                              {(safariDateError || allowUndatedSafari) && !formData.safari_journey_date && (
                                <p id="safari-journey-date-help" className={`mt-1 max-w-48 text-xs ${safariDateError ? "text-destructive" : "text-muted-foreground"}`}>
                                  {safariDateError ? "Select the Safari journey date." : "Add the journey date when it’s confirmed."}
                                </p>
                              )}
                            </div>
                          </CompactFormRow>
                        </div>
                        <div className="flex gap-2">
                          <CompactFormRow label="Booking Price" className="!w-auto">
                            <Input
                              type="number"
                              step="0.01"
                              value={formData.safari_booking_price}
                              onChange={(e) => setFormData({ ...formData, safari_booking_price: e.target.value })}
                              className="w-24"
                            />
                          </CompactFormRow>
                          <CompactFormRow label="Selling Price" className="!w-auto">
                            <Input
                              type="number"
                              step="0.01"
                              value={formData.safari_selling_price}
                              onChange={(e) => setFormData({ ...formData, safari_selling_price: e.target.value })}
                              className="w-24"
                            />
                          </CompactFormRow>
                        </div>
                        <CompactFormRow label="Note" className="!w-auto">
                          <Textarea
                            value={formData.safari_note}
                            onChange={(e) => setFormData({ ...formData, safari_note: e.target.value })}
                            rows={2}
                            className="w-48"
                          />
                        </CompactFormRow>
                      </div>
                    )}
                  </>
                )}

                {/* Visa Toggle + Details */}
                {canSeeVisaSection && (
                  <>
                    <CompactFormRow label="Visa">
                      <RadioGroup
                        value={formData.include_visa ? "yes" : "no"}
                        onValueChange={(value) => setFormData({ ...formData, include_visa: value === "yes" })}
                        className="flex gap-3"
                      >
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="yes" id="visa-yes" className="h-3 w-3" />
                          <Label htmlFor="visa-yes" className="text-[11px]">Yes</Label>
                        </div>
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="no" id="visa-no" className="h-3 w-3" />
                          <Label htmlFor="visa-no" className="text-[11px]">No</Label>
                        </div>
                      </RadioGroup>
                    </CompactFormRow>
                    {formData.include_visa && (
                      <div className="ml-28 border-l-2 border-primary/30 pl-3 py-1 space-y-1">
                        <CompactFormRow label="Visa Name" className="!w-auto">
                          <Input
                            value={formData.visa_name}
                            onChange={(e) => setFormData({ ...formData, visa_name: e.target.value })}
                            className="w-40"
                          />
                        </CompactFormRow>
                        <CompactFormRow label="No. of Persons" className="!w-auto">
                          <Input
                            type="number"
                            min="1"
                            value={formData.visa_num}
                            onChange={(e) => setFormData({ ...formData, visa_num: e.target.value })}
                            className="w-20"
                          />
                        </CompactFormRow>
                        <CompactFormRow label="Visa Date" className="!w-auto">
                          <LegacyDatePicker
                            value={formData.visa_journey_date}
                            showEmpty
                            onChange={(e) => setFormData((prev) => ({ ...prev, visa_journey_date: e.target.value }))}
                            className="w-32"
                          />
                        </CompactFormRow>
                        <div className="flex gap-2">
                          <CompactFormRow label="Booking Price" className="!w-auto">
                            <Input
                              type="number"
                              step="0.01"
                              value={formData.visa_booking_price}
                              onChange={(e) => setFormData({ ...formData, visa_booking_price: e.target.value })}
                              className="w-24"
                            />
                          </CompactFormRow>
                          <CompactFormRow label="Selling Price" className="!w-auto">
                            <Input
                              type="number"
                              step="0.01"
                              value={formData.visa_selling_price}
                              onChange={(e) => setFormData({ ...formData, visa_selling_price: e.target.value })}
                              className="w-24"
                            />
                          </CompactFormRow>
                        </div>
                        <CompactFormRow label="Note" className="!w-auto">
                          <Textarea
                            value={formData.visa_note}
                            onChange={(e) => setFormData({ ...formData, visa_note: e.target.value })}
                            rows={2}
                            className="w-48"
                          />
                        </CompactFormRow>
                      </div>
                    )}
                  </>
                )}

                {/* Cruise Toggle + Details */}
                {canSeeCruiseSection && (
                  <>
                    <CompactFormRow label="Cruise">
                      <RadioGroup
                        value={formData.include_cruise ? "yes" : "no"}
                        onValueChange={(value) => setFormData({ ...formData, include_cruise: value === "yes" })}
                        className="flex gap-3"
                      >
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="yes" id="cruise-yes" className="h-3 w-3" />
                          <Label htmlFor="cruise-yes" className="text-[11px]">Yes</Label>
                        </div>
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="no" id="cruise-no" className="h-3 w-3" />
                          <Label htmlFor="cruise-no" className="text-[11px]">No</Label>
                        </div>
                      </RadioGroup>
                    </CompactFormRow>
                    {formData.include_cruise && (
                      <div className="ml-28 border-l-2 border-primary/30 pl-3 py-1 space-y-1">
                        <CompactFormRow label="Cruise Name" className="!w-auto">
                          <Input
                            value={formData.cruise_name}
                            onChange={(e) => setFormData({ ...formData, cruise_name: e.target.value })}
                            className="w-40"
                          />
                        </CompactFormRow>
                        <CompactFormRow label="No. of Persons" className="!w-auto">
                          <Input
                            type="number"
                            min="1"
                            value={formData.cruise_num}
                            onChange={(e) => setFormData({ ...formData, cruise_num: e.target.value })}
                            className="w-20"
                          />
                        </CompactFormRow>
                        <CompactFormRow label="Cruise Date" className="!w-auto">
                          <LegacyDatePicker
                            value={formData.cruise_journey_date}
                            showEmpty
                            onChange={(e) => setFormData((prev) => ({ ...prev, cruise_journey_date: e.target.value }))}
                            className="w-32"
                          />
                        </CompactFormRow>
                        <div className="flex gap-2">
                          <CompactFormRow label="Booking Price" className="!w-auto">
                            <Input
                              type="number"
                              step="0.01"
                              value={formData.cruise_booking_price}
                              onChange={(e) => setFormData({ ...formData, cruise_booking_price: e.target.value })}
                              className="w-24"
                            />
                          </CompactFormRow>
                          <CompactFormRow label="Selling Price" className="!w-auto">
                            <Input
                              type="number"
                              step="0.01"
                              value={formData.cruise_selling_price}
                              onChange={(e) => setFormData({ ...formData, cruise_selling_price: e.target.value })}
                              className="w-24"
                            />
                          </CompactFormRow>
                        </div>
                        <CompactFormRow label="Note" className="!w-auto">
                          <Textarea
                            value={formData.cruise_note}
                            onChange={(e) => setFormData({ ...formData, cruise_note: e.target.value })}
                            rows={2}
                            className="w-48"
                          />
                        </CompactFormRow>
                      </div>
                    )}
                  </>
                )}

                {/* Another Hotel Toggle + Details */}
                {canSeeAnotherHotelSection && (
                  <>
                    <CompactFormRow label="Another Hotel">
                      <RadioGroup
                        value={formData.include_another_hotel ? "yes" : "no"}
                        onValueChange={(value) => setFormData(prev => ({ ...prev, include_another_hotel: value === "yes" }))}
                        className="flex gap-3"
                      >
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="yes" id="hotel-yes" className="h-3 w-3" />
                          <Label htmlFor="hotel-yes" className="text-[11px]">Yes</Label>
                        </div>
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="no" id="hotel-no" className="h-3 w-3" />
                          <Label htmlFor="hotel-no" className="text-[11px]">No</Label>
                        </div>
                      </RadioGroup>
                    </CompactFormRow>
                    {formData.include_another_hotel && (
                      <div className="ml-28 border-l-2 border-primary/30 pl-3 py-1 space-y-3">
                        <div className="flex items-center justify-between">
                          <p className="text-[10px] font-semibold text-primary">Another Hotel Details</p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-6 text-[10px] px-2"
                            onClick={() => setAnotherHotelsList([...anotherHotelsList, {
                              hotel_id: "",
                              num_rooms: "",
                              room_type: "",
                              check_in: "",
                              check_out: "",
                              booking_price: "",
                              selling_price: "",
                              note: ""
                            }])}
                          >
                            <Plus className="h-3 w-3 mr-1" />
                            Add More Hotel
                          </Button>
                        </div>
                        
                        {anotherHotelsList.map((hotel, index) => {
                          const updateHotel = (field: keyof AnotherHotelEntry, value: string) => {
                            setAnotherHotelsList((prev) => {
                              const newList = [...prev];
                              newList[index] = { ...newList[index], [field]: value };
                              return newList;
                            });
                          };
                          
                          const removeHotel = () => {
                            if (anotherHotelsList.length > 1) {
                              const newList = anotherHotelsList.filter((_, i) => i !== index);
                              setAnotherHotelsList(newList);
                            }
                          };
                          
                          return (
                            <div key={index} className="border border-muted rounded-md p-2 space-y-1 relative">
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-[9px] font-medium text-muted-foreground">Hotel #{index + 1}</span>
                                {anotherHotelsList.length > 1 && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="h-5 w-5 p-0 text-destructive hover:text-destructive"
                                    onClick={removeHotel}
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                )}
                              </div>
                              <CompactFormRow label="Hotel" className="!w-auto">
                                <Select
                                  value={hotel.hotel_id}
                                  onValueChange={(value) => updateHotel('hotel_id', value === "none" ? "" : value)}
                                >
                                  <SelectTrigger className="w-48">
                                    <SelectValue placeholder="-----Select-----" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="none">----Select----</SelectItem>
                                    {anotherHotels.map((h) => (
                                      <SelectItem key={h.id} value={h.id}>
                                        {h.name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </CompactFormRow>
                              <CompactFormRow label="No. Rooms" className="!w-auto">
                                <Input
                                  type="number"
                                  min="1"
                                  value={hotel.num_rooms}
                                  onChange={(e) => updateHotel('num_rooms', e.target.value)}
                                  className="w-20"
                                />
                              </CompactFormRow>
                              <CompactFormRow label="Room Type" className="!w-auto">
                                <Select
                                  value={hotel.room_type}
                                  onValueChange={(value) => updateHotel('room_type', value)}
                                >
                                  <SelectTrigger className="w-32">
                                    <SelectValue placeholder="Select" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="standard">Standard</SelectItem>
                                    <SelectItem value="deluxe">Deluxe</SelectItem>
                                    <SelectItem value="suite">Suite</SelectItem>
                                  </SelectContent>
                                </Select>
                              </CompactFormRow>
                              <div className="flex gap-2">
                                <CompactFormRow label="Check In" className="!w-auto">
                                  <LegacyDatePicker
                                    value={hotel.check_in}
                                    onChange={(e) => updateHotel('check_in', e.target.value)}
                                    className="w-32"
                                  />
                                </CompactFormRow>
                                <CompactFormRow label="Check Out" className="!w-auto">
                                  <LegacyDatePicker
                                    value={hotel.check_out}
                                    onChange={(e) => updateHotel('check_out', e.target.value)}
                                    className="w-32"
                                  />
                                </CompactFormRow>
                              </div>
                              <div className="flex gap-2">
                                <CompactFormRow label="Booking Price" className="!w-auto">
                                  <Input
                                    type="number"
                                    step="0.01"
                                    value={hotel.booking_price}
                                    onChange={(e) => updateHotel('booking_price', e.target.value)}
                                    className="w-24"
                                  />
                                </CompactFormRow>
                                <CompactFormRow label="Selling Price" className="!w-auto">
                                  <Input
                                    type="number"
                                    step="0.01"
                                    value={hotel.selling_price}
                                    onChange={(e) => updateHotel('selling_price', e.target.value)}
                                    className="w-24"
                                  />
                                </CompactFormRow>
                              </div>
                              <CompactFormRow label="Note" className="!w-auto">
                                <Textarea
                                  value={hotel.note}
                                  onChange={(e) => updateHotel('note', e.target.value)}
                                  rows={2}
                                  className="w-48"
                                />
                              </CompactFormRow>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                {/* Additional Vehicle Toggle + Details */}
                {canSeeVehicleSection && (
                  <>
                    <CompactFormRow label="Add. Vehicle">
                      <RadioGroup
                        value={formData.include_additional_vehicle ? "yes" : "no"}
                        onValueChange={(value) => setFormData({ ...formData, include_additional_vehicle: value === "yes" })}
                        className="flex gap-3"
                      >
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="yes" id="vehicle-yes" className="h-3 w-3" />
                          <Label htmlFor="vehicle-yes" className="text-[11px]">Yes</Label>
                        </div>
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="no" id="vehicle-no" className="h-3 w-3" />
                          <Label htmlFor="vehicle-no" className="text-[11px]">No</Label>
                        </div>
                      </RadioGroup>
                    </CompactFormRow>
                    {formData.include_additional_vehicle && (
                      <div className="ml-28 border-l-2 border-primary/30 pl-3 py-1 space-y-3">
                        <div className="flex items-center justify-between">
                          <p className="text-[10px] font-semibold text-primary">Additional Vehicle Details</p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-6 text-[10px] px-2"
                            onClick={() => setVehiclesList([...vehiclesList, { ...emptyVehicleEntry }])}
                          >
                            <Plus className="h-3 w-3 mr-1" />
                            Add More Vehicle
                          </Button>
                        </div>

                        {vehiclesList.map((vehicle, index) => {
                          const updateVehicle = (field: keyof VehicleEntry, value: string) => {
                            setVehiclesList((prev) => {
                              const newList = [...prev];
                              newList[index] = { ...newList[index], [field]: value };
                              return newList;
                            });
                          };

                          const removeVehicle = () => {
                            if (vehiclesList.length > 1) {
                              setVehiclesList(vehiclesList.filter((_, i) => i !== index));
                            }
                          };

                          return (
                            <div key={index} className="border border-muted rounded-md p-2 space-y-1 relative">
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-[9px] font-medium text-muted-foreground">Vehicle #{index + 1}</span>
                                {vehiclesList.length > 1 && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="h-5 w-5 p-0 text-destructive hover:text-destructive"
                                    onClick={removeVehicle}
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                )}
                              </div>
                              <CompactFormRow label="Details" className="!w-auto">
                                <Input
                                  value={vehicle.details}
                                  onChange={(e) => updateVehicle("details", e.target.value)}
                                  className="w-48"
                                />
                              </CompactFormRow>
                              <CompactFormRow label="Transporter" className="!w-auto">
                                <Select
                                  value={vehicle.transporter_id}
                                  onValueChange={(value) => updateVehicle("transporter_id", value === "none" ? "" : value)}
                                >
                                  <SelectTrigger className="w-40">
                                    <SelectValue placeholder="Select" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="none">----Select----</SelectItem>
                                    {transporters.map((transporter) => (
                                      <SelectItem key={transporter.id} value={transporter.id}>
                                        {transporter.name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </CompactFormRow>
                              <div className="flex gap-2">
                                <CompactFormRow label="Booking Price" className="!w-auto">
                                  <Input
                                    type="number"
                                    step="0.01"
                                    value={vehicle.booking_price}
                                    onChange={(e) => updateVehicle("booking_price", e.target.value)}
                                    className="w-24"
                                  />
                                </CompactFormRow>
                                <CompactFormRow label="Selling Price" className="!w-auto">
                                  <Input
                                    type="number"
                                    step="0.01"
                                    value={vehicle.selling_price}
                                    onChange={(e) => updateVehicle("selling_price", e.target.value)}
                                    className="w-24"
                                  />
                                </CompactFormRow>
                              </div>
                              <div className="flex gap-2">
                                <CompactFormRow label="Booking Date" className="!w-auto">
                                  <LegacyDatePicker
                                    value={vehicle.booking_date}
                                    onChange={(e) => updateVehicle("booking_date", e.target.value)}
                                    className="w-32"
                                  />
                                </CompactFormRow>
                                <CompactFormRow label="Journey Date" className="!w-auto">
                                  <LegacyDatePicker
                                    value={vehicle.journey_date}
                                    onChange={(e) => updateVehicle("journey_date", e.target.value)}
                                    className="w-32"
                                  />
                                </CompactFormRow>
                              </div>
                              <CompactFormRow label="Note" className="!w-auto">
                                <Textarea
                                  value={vehicle.note}
                                  onChange={(e) => updateVehicle("note", e.target.value)}
                                  rows={2}
                                  className="w-48"
                                />
                              </CompactFormRow>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                {/* Group Expenses Toggle + Details */}
                {canSeeGroupExpensesSection && (
                  <>
                    <CompactFormRow label="Group Expenses">
                      <RadioGroup
                        value={formData.include_group_expenses ? "yes" : "no"}
                        onValueChange={(value) => setFormData({ ...formData, include_group_expenses: value === "yes" })}
                        className="flex gap-3"
                      >
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="yes" id="expenses-yes" className="h-3 w-3" />
                          <Label htmlFor="expenses-yes" className="text-[11px]">Yes</Label>
                        </div>
                        <div className="flex items-center space-x-1">
                          <RadioGroupItem value="no" id="expenses-no" className="h-3 w-3" />
                          <Label htmlFor="expenses-no" className="text-[11px]">No</Label>
                        </div>
                      </RadioGroup>
                    </CompactFormRow>
                    {formData.include_group_expenses && (
                      <div className="ml-28 border-l-2 border-primary/30 pl-3 py-1 space-y-1">
                        <CompactFormRow label="Amount" className="!w-auto">
                          <Input
                            type="number"
                            step="0.01"
                            value={formData.group_expense_amount}
                            onChange={(e) => setFormData({ ...formData, group_expense_amount: e.target.value })}
                            className="w-24"
                          />
                        </CompactFormRow>
                        <CompactFormRow label="Details" className="!w-auto">
                          <Textarea
                            value={formData.group_expense_details}
                            onChange={(e) => setFormData({ ...formData, group_expense_details: e.target.value })}
                            rows={2}
                            className="w-48"
                          />
                        </CompactFormRow>
                      </div>
                    )}
                  </>
                )}

                {/* Agent Commission */}
                {formData.booking_type === "agent" && (
                  <CompactFormRow label="Commission">
                    <Input
                      type="number"
                      step="0.01"
                      value={formData.agent_commission}
                      onChange={(e) => setFormData({ ...formData, agent_commission: e.target.value })}
                      className="w-24"
                    />
                  </CompactFormRow>
                )}

                <CompactFormRow label="Cheque No.">
                  <Input
                    value={formData.cheque_no}
                    onChange={(e) => setFormData({ ...formData, cheque_no: e.target.value })}
                    className="w-40"
                  />
                </CompactFormRow>

                <div className="flex justify-center gap-4 pt-4">
                  <Button type="submit" disabled={isSavingBooking} variant="outline" size="sm" className="bg-gray-100 border-gray-400 hover:bg-gray-200 text-gray-700 px-6">
                    {isSavingBooking ? "Saving…" : editingBookingId ? "Update" : "Create"}
                  </Button>
                  <Button 
                    type="button" 
                    variant="outline"
                    size="sm"
                    className="bg-gray-100 border-gray-400 hover:bg-gray-200 text-gray-700 px-6"
                    onClick={() => {
                      setEditingBookingId(null);
                      setFormData({
                        booking_type: "agent",
                        agent_id: "",
                        reference: "",
                        reference_email: "",
                        customer_name: "",
                        address: "",
                        contact_no: "",
                        email: "",
                        adults: 1,
                        children: 0,
                        notes: "",
                        check_in_date: getTodayIso(),
                        check_out_date: getTomorrowIso(),
                        include_booking: false,
                        include_delhi_manali: false,
                        include_manali_delhi: false,
                        include_safari: false,
                        include_another_hotel: false,
                        include_additional_vehicle: false,
                        include_group_expenses: false,
                        include_visa: false,
                        include_cruise: false,
                        agent_commission: "",
                        cheque_no: "",
                        booking_hotel_id: "",
                        booking_room: "",
                        booking_num_rooms: "",
                        booking_room_number: "",
                        booking_package_type: "select",
                        booking_selected_package: "",
                        booking_custom_package: "",
                        booking_price: "",
                        booking_from: getTodayIso(),
                        booking_to: getTomorrowIso(),
                        dm_num_tickets: "",
                        dm_ticket_no: "",
                        dm_seat_no: "",
                        dm_transporter_id: "",
                        dm_booking_date: "",
                        dm_journey_date: "",
                        dm_booking_price: "",
                        dm_selling_price: "",
                        md_num_tickets: "",
                        md_ticket_no: "",
                        md_seat_no: "",
                        md_transporter_id: "",
                        md_booking_date: "",
                        md_journey_date: "",
                        md_booking_price: "",
                        md_selling_price: "",
                        safari_transporter_id: "",
                        safari_num: "",
                        safari_booking_date: "",
                        safari_journey_date: "",
                        safari_booking_price: "",
                        safari_selling_price: "",
                        safari_note: "",
                        visa_name: "",
                        visa_num: "",
                        visa_journey_date: "",
                        visa_booking_price: "",
                        visa_selling_price: "",
                        visa_note: "",
                        cruise_name: "",
                        cruise_num: "",
                        cruise_journey_date: "",
                        cruise_booking_price: "",
                        cruise_selling_price: "",
                        cruise_note: "",
                        vehicle_details: "",
                        vehicle_booking_price: "",
                        vehicle_selling_price: "",
                        vehicle_transporter_id: "",
                        vehicle_booking_date: "",
                        vehicle_journey_date: "",
                        vehicle_note: "",
                        group_expense_amount: "",
                        group_expense_details: ""
                      });
                      setVehiclesList([{ ...emptyVehicleEntry }]);
                      setAnotherHotelsList([{
                        hotel_id: "",
                        num_rooms: "",
                        room_type: "",
                        check_in: "",
                        check_out: "",
                        booking_price: "",
                        selling_price: "",
                        note: ""
                      }]);
                    }}
                  >
                    Reset
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
          </div>
        ) : (

          <>
            {isAdminRoute ? (
              <div style={{ fontFamily: "Arial, Helvetica, sans-serif", fontSize: 11 }}>
                <div style={{ border: "1px solid #ccc", marginBottom: 0 }}>
                  <div style={{ backgroundColor: "#b44a50", color: "#fff", padding: "4px 10px", fontSize: 11, fontWeight: "bold", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span>Search</span>
                    <span onClick={resetBookingSearch} style={{ color: "#fff", cursor: "pointer", textDecoration: "underline", fontSize: 11 }}>View All Records</span>
                  </div>
                  <div style={{ backgroundColor: "#fff", borderTop: "1px solid #ccc", width: "100%", boxSizing: "border-box", fontSize: 11 }}>
                    {/* Row 1: Date */}
                    <div className="legacy-filter-row" style={{ display: "grid", gridTemplateColumns: "auto auto 1fr", gap: "6px 16px", padding: "4px 10px", borderBottom: "1px solid #ccc", alignItems: "center" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <label style={{ fontSize: 11 }}>From :</label>
                        <LegacyDatePicker
                          value={`${filters.fromYear || ''}-${String(filters.fromMonth || '').padStart(2,'0')}-${String(filters.fromDay || '').padStart(2,'0')}`}
                          onChange={(e) => { const [y,m,d] = e.target.value.split('-'); setFilters((current) => ({...current, fromYear:y, fromMonth:m.padStart(2,'0'), fromDay:d.padStart(2,'0')})); }}
                        />
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <label style={{ fontSize: 11 }}>To :</label>
                        <LegacyDatePicker
                          value={`${filters.toYear || ''}-${String(filters.toMonth || '').padStart(2,'0')}-${String(filters.toDay || '').padStart(2,'0')}`}
                          onChange={(e) => { const [y,m,d] = e.target.value.split('-'); setFilters((current) => ({...current, toYear:y, toMonth:m.padStart(2,'0'), toDay:d.padStart(2,'0')})); }}
                        />
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <label style={{ fontSize: 11 }}>Search with Date :</label>
                        <label style={{ fontSize: 11, display: "flex", alignItems: "center", gap: 2 }}><input type="radio" name="adminSWD" checked={filters.searchWithDate} onChange={() => setFilters((current) => ({...current, searchWithDate: true}))} style={{ width: 12, height: 12 }} /> YES</label>
                        <label style={{ fontSize: 11, display: "flex", alignItems: "center", gap: 2 }}><input type="radio" name="adminSWD" checked={!filters.searchWithDate} onChange={() => setFilters((current) => ({...current, searchWithDate: false}))} style={{ width: 12, height: 12 }} /> NO</label>
                      </div>
                    </div>
                    {/* Row 2: Type, Agent, Reference, User */}
                    <div className="legacy-filter-row" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "6px 16px", padding: "4px 10px", borderBottom: "1px solid #ccc", alignItems: "center" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 4, width: "100%" }}>
                        <label style={{ fontSize: 11, whiteSpace: "nowrap" }}>Type :</label>
                        <select value={filters.type} onChange={(e) => setFilters({...filters, type: e.target.value})} style={{ border: "1px solid #999", padding: "2px 4px", fontSize: 11, flex: 1 }}>
                          <option value="">--Select--</option><option value="agent">Agent</option><option value="direct">Direct</option>
                        </select>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 4, width: "100%" }}>
                        <label style={{ fontSize: 11, whiteSpace: "nowrap" }}>Agent Name :</label>
                        <select value={filters.agentName} onChange={(e) => setFilters({...filters, agentName: e.target.value})} style={{ border: "1px solid #999", padding: "2px 4px", fontSize: 11, flex: 1 }}>
                          <option value="">--Select--</option>
                          {allAgents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                        </select>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 4, width: "100%" }}>
                        <label style={{ fontSize: 11, whiteSpace: "nowrap" }}>Reference :</label>
                        <input value={filters.reference} onChange={(e) => setFilters({...filters, reference: e.target.value})} style={{ border: "1px solid #999", padding: "2px 4px", fontSize: 11, flex: 1 }} />
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 4, width: "100%" }}>
                        <label style={{ fontSize: 11, whiteSpace: "nowrap" }}>User :</label>
                        <select value={filters.user} onChange={(e) => setFilters({...filters, user: e.target.value})} style={{ border: "1px solid #999", padding: "2px 4px", fontSize: 11, flex: 1 }}>
                          <option value="">--Select--</option>
                          {users.map(u => <option key={u.id} value={u.id}>{u.username || `${u.first_name || ''} ${u.last_name || ''}`.trim() || 'Unknown'}</option>)}
                        </select>
                      </div>
                    </div>
                    {/* Row 3: Contact, Email */}
                    <div className="legacy-filter-row" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "6px 16px", padding: "4px 10px", borderBottom: "1px solid #ccc", alignItems: "center" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 4, width: "100%" }}>
                        <label style={{ fontSize: 11, whiteSpace: "nowrap" }}>Contact No :</label>
                        <input value={filters.contact} onChange={(e) => setFilters({...filters, contact: e.target.value})} style={{ border: "1px solid #999", padding: "2px 4px", fontSize: 11, flex: 1 }} />
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 4, width: "100%" }}>
                        <label style={{ fontSize: 11, whiteSpace: "nowrap" }}>Email :</label>
                        <input value={filters.email} onChange={(e) => setFilters({...filters, email: e.target.value})} style={{ border: "1px solid #999", padding: "2px 4px", fontSize: 11, flex: 1 }} />
                      </div>
                    </div>
                    {/* Row 4: Hotel, Room, Package, Customer, Search */}
                    <div className="legacy-filter-row" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr)) auto", gap: "6px 16px", padding: "4px 10px", alignItems: "center" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 4, width: "100%" }}>
                        <label style={{ fontSize: 11, whiteSpace: "nowrap" }}>Hotel :</label>
                        <select value={filters.hotel} onChange={(e) => { setFilters({...filters, hotel: e.target.value, room: ""}); fetchFilterRoomsForHotel(e.target.value); }} style={{ border: "1px solid #999", padding: "2px 4px", fontSize: 11, flex: 1 }}>
                          <option value="">--Select--</option>
                          {ownHotels.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                        </select>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 4, width: "100%" }}>
                        <label style={{ fontSize: 11, whiteSpace: "nowrap" }}>Room :</label>
                        <select value={filters.room} onChange={(e) => setFilters({...filters, room: e.target.value})} disabled={!filters.hotel} style={{ border: "1px solid #999", padding: "2px 4px", fontSize: 11, flex: 1 }}>
                          <option value="">--Select--</option>
                          {filterRooms.map(r => <option key={r.id} value={r.id}>{r.room_type || r.room_number}</option>)}
                        </select>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 4, width: "100%" }}>
                        <label style={{ fontSize: 11, whiteSpace: "nowrap" }}>Package :</label>
                        <select value={filters.package} onChange={(e) => setFilters({...filters, package: e.target.value})} style={{ border: "1px solid #999", padding: "2px 4px", fontSize: 11, flex: 1 }}>
                          <option value="">--Select--</option>
                        </select>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 4, width: "100%" }}>
                        <label style={{ fontSize: 11, whiteSpace: "nowrap" }}>Customer :</label>
                        <input value={filters.customer} onChange={(e) => setFilters({...filters, customer: e.target.value})} style={{ border: "1px solid #999", padding: "2px 4px", fontSize: 11, flex: 1 }} />
                      </div>
                      <button type="button" onClick={() => fetchBookings()} style={{ border: "1px solid #888", padding: "2px 12px", fontSize: 11, backgroundColor: "#f5f5f5", cursor: "pointer", height: 22 }}>Search</button>
                    </div>
                  </div>
                </div>
                <ZoomableTable style={{ border: "1px solid #ccc", borderTop: "none" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, fontFamily: "Arial, Helvetica, sans-serif" }}>
                    <thead>
                      <tr style={{ backgroundColor: "#c47a7e", color: "#fff", fontWeight: "bold" }}>
                        {["S.No.","Booking ID","Type","User","Customer Details","Package Details","Booking Price","Date","Actions"].map(h => (
                          <th key={h} style={{ border: "1px solid #a88", padding: "5px 8px", textAlign: "left", fontWeight: "bold", fontSize: 11, color: "#fff" }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {bookingListMessage ? (
                        <tr><td colSpan={9} style={{ border: "1px solid #ddd", padding: "20px 8px", textAlign: "center", color: "#999", fontSize: 11 }}>{bookingListMessage}</td></tr>
                      ) : (
                        pagination.paginatedItems.map((booking: any, index: number) => (
                          <tr key={booking.id} style={{ backgroundColor: index % 2 === 0 ? "#fff" : "#f6f0f0" }}>
                            <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top" }}>{pagination.startIndex + index}</td>
                            <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top", fontWeight: 500 }}>{booking.booking_number || "-"}</td>
                            <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top" }}>
                              {booking.booking_type === "agent" ? <><div>Agent</div><div style={{ fontSize: 10, color: "#888" }}>{booking.agents?.name || "-"}</div></> : "Direct"}
                            </td>
                            <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top" }}>{booking.created_by_name || "-"}</td>
                            <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top" }}>
                              <div style={{ fontWeight: 500 }}>{booking.customer_name || "-"}</div>
                              <div style={{ fontSize: 10, color: "#888" }}>Contact No.: {booking.contact_no || "-"}</div>
                            </td>
                            <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top" }}>
                              <div style={{ fontSize: 10 }}>
                                {booking.hotel_info && (<><div><strong>Hotel :</strong> {booking.hotel_info.hotel_name || "-"}</div><div><strong>Room :</strong> {booking.hotel_info.room_type || "-"}</div>{booking.hotel_info.room_number && <div><strong>Room No :</strong> {booking.hotel_info.room_number}</div>}{booking.hotel_info.number_of_rooms && <div><strong>Rooms :</strong> {booking.hotel_info.number_of_rooms}</div>}</>)}
                                {!booking.hotel_info && booking.include_booking && <div>✓ Hotel Booking</div>}
                                {booking.include_group_expenses && <div>✓ Group Expenses</div>}
                                {booking.hotel_info?.package && <div><strong>Package :</strong> {booking.hotel_info.package}</div>}
                              </div>
                            </td>
                            <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top" }}>
                              <div style={{ fontSize: 10 }}>
                                <div><strong>Booking Price:</strong> Rs. {booking.own_total_amount || 0}/-</div>
                                <div><strong>Total Received:</strong> Rs. {booking.own_paid_amount || 0}/-</div>
                                <div style={{ color: "#c00" }}><strong>Due Payment:</strong> Rs. {booking.own_due_amount || 0}/-</div>

                              </div>
                            </td>
                            <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, color: "#606060", verticalAlign: "top" }}>
                              <div style={{ fontSize: 10 }}>
                                <div><strong>Date:</strong> {formatBookingDate(booking)}</div>
                                <div><strong>Booking From:</strong> {booking.check_in_date ? new Date(booking.check_in_date).toLocaleDateString("en-GB") : "-"}</div>
                                <div><strong>Booking to:</strong> {booking.check_out_date ? new Date(booking.check_out_date).toLocaleDateString("en-GB") : "-"}</div>
                              </div>
                            </td>
                            <td style={{ border: "1px solid #ddd", padding: "5px 8px", fontSize: 11, verticalAlign: "top" }}>
                              {(() => {
                                const isOwner = booking.created_by === user?.id || isAdmin();
                                const actions = [
                                  { label: "View Booking", fn: () => handleViewDetails(booking), always: true },
                                  { label: "Print Booking", fn: () => handlePrintBooking(booking), always: true },
                                  { label: "Booking Voucher", fn: () => setVoucherBookingId(booking.id), always: true },
                                  { label: "Edit Booking", fn: () => handleEditBooking(booking), always: false },
                                  { label: "Add Payment", fn: () => handleAddPayment(booking), always: false },
                                  { label: "View Payment", fn: () => handleViewPayment(booking), always: true },
                                  { label: "View Refund Payment", fn: () => handleRefundPayment(booking), always: true },
                                ].filter(a => isOwner || a.always);
                                if (canCancelBooking(booking)) {
                                  actions.push({ label: "Cancel", fn: () => handleCancelBooking(booking), always: true });
                                }
                                return actions.map((a, i) => (
                                  <span key={i} onClick={a.fn} style={{ color: "#0066cc", cursor: "pointer", fontSize: 10, display: "block" }} onMouseEnter={(e) => (e.currentTarget.style.textDecoration = "underline")} onMouseLeave={(e) => (e.currentTarget.style.textDecoration = "none")}>{a.label}</span>
                                ));
                              })()}
                            </td>

                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ZoomableTable>
                {bookingLoadStatus === "ready" && <>
                <div style={{ padding: "6px 10px", fontSize: 11, fontFamily: "Arial, Helvetica, sans-serif", color: "#c00", fontStyle: "italic" }}>
                  <strong>Total Booking Price :</strong> Rs. {summaryTotals.total.toLocaleString('en-IN')} /-&nbsp;&nbsp;&nbsp;&nbsp;
                  <strong>Total Received Payment :</strong> Rs. {summaryTotals.paid.toLocaleString('en-IN')} /-&nbsp;&nbsp;&nbsp;&nbsp;
                  <strong>Net Balance :</strong> Rs. {summaryTotals.due.toLocaleString('en-IN')} /-
                </div>
                <TablePagination currentPage={pagination.currentPage} totalPages={pagination.totalPages} onPageChange={pagination.goToPage} totalItems={pagination.totalItems} startIndex={pagination.startIndex} endIndex={pagination.endIndex} />
                </>}
              </div>
            ) : (
            <>
            <div className="mb-3" style={legacyFilterContainerStyle}>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-3 py-2">
                <div className="flex items-center gap-1.5">
                  <span className={legacyFilterLabelClass}>From :</span>
                  <LegacyDatePicker
                    value={`${filters.fromYear || ''}-${String(filters.fromMonth || '').padStart(2,'0')}-${String(filters.fromDay || '').padStart(2,'0')}`}
                    onChange={(e) => { const [y,m,d] = e.target.value.split('-'); setFilters((current) => ({...current, fromYear:y, fromMonth:m.padStart(2,'0'), fromDay:d.padStart(2,'0')})); }}
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={legacyFilterLabelClass}>To :</span>
                  <LegacyDatePicker
                    value={`${filters.toYear || ''}-${String(filters.toMonth || '').padStart(2,'0')}-${String(filters.toDay || '').padStart(2,'0')}`}
                    onChange={(e) => { const [y,m,d] = e.target.value.split('-'); setFilters((current) => ({...current, toYear:y, toMonth:m.padStart(2,'0'), toDay:d.padStart(2,'0')})); }}
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={legacyFilterLabelClass}>Search with Date :</span>
                  <label className="flex items-center gap-1 text-[13px]"><input type="radio" name="searchWithDate" checked={filters.searchWithDate} onChange={() => setFilters((current) => ({...current, searchWithDate: true}))} className="w-3 h-3" /> YES</label>
                  <label className="flex items-center gap-1 text-[13px]"><input type="radio" name="searchWithDate" checked={!filters.searchWithDate} onChange={() => setFilters((current) => ({...current, searchWithDate: false}))} className="w-3 h-3" /> NO</label>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-3 py-2">
                <div className="flex items-center gap-1.5">
                  <span className={legacyFilterLabelClass}>Type :</span>
                  <select value={filters.type} onChange={(e) => setFilters({...filters, type: e.target.value})} className={`${legacyFilterInputClass} min-w-[100px]`}>
                    <option value="">--Select--</option><option value="agent">Agent</option><option value="direct">Direct</option>
                  </select>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={legacyFilterLabelClass}>Agent Name :</span>
                  <select value={filters.agentName} onChange={(e) => setFilters({...filters, agentName: e.target.value})} className={`${legacyFilterInputClass} min-w-[140px]`}>
                    <option value="">--Select--</option>
                    {allAgents.map(agent => (<option key={agent.id} value={agent.id}>{agent.name}</option>))}
                  </select>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={legacyFilterLabelClass}>Reference :</span>
                  <input value={filters.reference} onChange={(e) => setFilters({...filters, reference: e.target.value})} className={`${legacyFilterInputClass} w-28`} />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={legacyFilterLabelClass}>User :</span>
                  <select value={filters.user} onChange={(e) => setFilters({...filters, user: e.target.value})} className={`${legacyFilterInputClass} min-w-[120px]`}>
                    <option value="">--Select--</option>
                    {users.map(u => (<option key={u.id} value={u.id}>{u.username || `${u.first_name || ''} ${u.last_name || ''}`.trim() || 'Unknown'}</option>))}
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-3 py-2">
                <div className="flex items-center gap-1.5">
                  <span className={legacyFilterLabelClass}>Contact No :</span>
                  <input value={filters.contact} onChange={(e) => setFilters({...filters, contact: e.target.value})} className={`${legacyFilterInputClass} w-36`} />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={legacyFilterLabelClass}>Email :</span>
                  <input value={filters.email} onChange={(e) => setFilters({...filters, email: e.target.value})} className={`${legacyFilterInputClass} w-52`} />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 pb-2">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  <div className="flex items-center gap-1.5">
                    <span className={legacyFilterLabelClass}>Hotel :</span>
                    <select value={filters.hotel} onChange={(e) => { setFilters({...filters, hotel: e.target.value, room: ""}); fetchFilterRoomsForHotel(e.target.value); }} className={`${legacyFilterInputClass} min-w-[140px]`}>
                      <option value="">--Select--</option>
                      {ownHotels.map(hotel => (<option key={hotel.id} value={hotel.id}>{hotel.name}</option>))}
                    </select>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className={legacyFilterLabelClass}>Room :</span>
                    <select value={filters.room} onChange={(e) => setFilters({...filters, room: e.target.value})} disabled={!filters.hotel} className={`${legacyFilterInputClass} min-w-[120px] disabled:bg-muted`}>
                      <option value="">{filters.hotel ? "--Select--" : "Select hotel"}</option>
                      {filterRooms.map(room => (<option key={room.id} value={room.id}>{room.room_type || room.room_number}</option>))}
                    </select>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className={legacyFilterLabelClass}>Package :</span>
                    <select value={filters.package} onChange={(e) => setFilters({...filters, package: e.target.value})} className={`${legacyFilterInputClass} min-w-[120px]`}>
                      <option value="">--Select--</option><option value="all">All Packages</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className={legacyFilterLabelClass}>Customer :</span>
                    <input value={filters.customer} onChange={(e) => setFilters({...filters, customer: e.target.value})} className={`${legacyFilterInputClass} w-32`} />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => fetchBookings()} style={legacySearchButtonStyle}>Search</button>
                  <button type="button" onClick={resetBookingSearch} style={{ ...legacySearchButtonStyle, backgroundColor: "#e2e8f0", color: "#333" }}>View All Records</button>
                </div>
              </div>
            </div>
            <Card>
              <CardContent className="p-0">
                <ZoomableTable>
                  <table className="w-full border-collapse">
                    <thead>
                      <tr style={{ backgroundColor: "#D4A59A" }}>
                        <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">S.No.</th>
                        <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">Booking ID</th>
                        <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">Type</th>
                        <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">User</th>
                        <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">Customer Details</th>
                        <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">Package Details</th>
                        <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">Booking Price</th>
                        <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">Date</th>
                        <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bookingListMessage ? (
                        <tr><td colSpan={9} className="border border-[#c99] px-4 py-8 text-center text-muted-foreground">{bookingListMessage}</td></tr>
                      ) : (
                        pagination.paginatedItems.map((booking, index) => (
                          <tr key={booking.id} style={{ backgroundColor: "#F5E6E0" }}>
                            <td className="border border-[#c99] px-3 py-2 text-xs align-top">{pagination.startIndex + index}</td>
                            <td className="border border-[#c99] px-3 py-2 text-xs align-top font-medium">{booking.booking_number || "-"}</td>
                            <td className="border border-[#c99] px-3 py-2 text-xs align-top">
                              {booking.booking_type === "agent" ? (<><div>Agent</div><div className="text-muted-foreground">{booking.agents?.name || "-"}</div></>) : (<div>Direct</div>)}
                            </td>
                            <td className="border border-[#c99] px-3 py-2 text-xs align-top">{booking.created_by_name || "-"}</td>
                            <td className="border border-[#c99] px-3 py-2 text-xs align-top">
                              <div className="font-medium">{booking.customer_name || "-"}</div>
                              <div className="text-muted-foreground">Contact No.: {booking.contact_no || "-"}</div>
                            </td>
                            <td className="border border-[#c99] px-3 py-2 text-xs align-top">
                              <div className="space-y-1">
                                {booking.hotel_info && (<><div><strong>Hotel :</strong> {booking.hotel_info.hotel_name || "-"}</div><div><strong>Room :</strong> {booking.hotel_info.room_type || "-"}</div>{booking.hotel_info.room_number && <div><strong>Room No :</strong> {booking.hotel_info.room_number}</div>}{booking.hotel_info.number_of_rooms && <div><strong>Rooms :</strong> {booking.hotel_info.number_of_rooms}</div>}</>)}
                                {!booking.hotel_info && booking.include_booking && <div>✓ Hotel Booking</div>}
                                {booking.include_group_expenses && <div>✓ Group Expenses</div>}
                                {booking.hotel_info?.package && <div><strong>Package :</strong> {booking.hotel_info.package}</div>}
                              </div>
                            </td>
                            <td className="border border-[#c99] px-3 py-2 text-xs align-top">
                              <div className="space-y-1">
                                <div><strong>Booking Price:</strong> Rs. {booking.own_total_amount || 0}/-</div>
                                <div><strong>Total Received:</strong> Rs. {booking.own_paid_amount || 0}/-</div>
                                <div className="text-destructive"><strong>Due Payment:</strong> Rs. {booking.own_due_amount || 0}/-</div>

                              </div>
                            </td>
                            <td className="border border-[#c99] px-3 py-2 text-xs align-top">
                              <div className="space-y-1">
                                <div><strong>Date:</strong> {formatBookingDate(booking)}</div>
                                <div><strong>Booking From:</strong> {booking.check_in_date ? new Date(booking.check_in_date).toLocaleDateString() : "-"}</div>
                                <div><strong>Booking to:</strong> {booking.check_out_date ? new Date(booking.check_out_date).toLocaleDateString() : "-"}</div>
                              </div>
                            </td>
                            <td className="border border-[#c99] px-3 py-2 align-top">
                              <div className="flex flex-col gap-1">
                                {(() => {
                                  const isOwner = booking.created_by === user?.id || isAdmin();
                                  return (
                                    <>
                                      <Button size="sm" variant="link" className="h-auto p-0 text-[11px] text-primary" onClick={() => handleViewDetails(booking)}>View Details</Button>
                                      <Button size="sm" variant="link" className="h-auto p-0 text-[11px] text-primary" onClick={() => handlePrintBooking(booking)}>Print Booking</Button>
                                      <Button size="sm" variant="link" className="h-auto p-0 text-[11px] text-primary" onClick={() => setVoucherBookingId(booking.id)}>Booking Voucher</Button>
                                      {isOwner && (
                                        <>
                                          <Button size="sm" variant="link" className="h-auto p-0 text-[11px] text-primary" onClick={() => handleEditBooking(booking)}>Edit Booking</Button>
                                          <Button size="sm" variant="link" className="h-auto p-0 text-[11px] text-primary" onClick={() => handleAddPayment(booking)}>Add Payment</Button>
                                        </>
                                      )}
                                      <Button size="sm" variant="link" className="h-auto p-0 text-[11px] text-primary" onClick={() => handleViewPayment(booking)}>View Payment</Button>
                                      <Button size="sm" variant="link" className="h-auto p-0 text-[11px] text-primary" onClick={() => handleRefundPayment(booking)}>Refund Payment</Button>
                                      {canCancelBooking(booking) && <Button size="sm" variant="link" className="h-auto p-0 text-[11px] text-destructive" onClick={() => handleCancelBooking(booking)}>Cancel</Button>}
                                    </>
                                  );
                                })()}
                              </div>
                            </td>

                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ZoomableTable>
                {bookingLoadStatus === "ready" && <>
                <div className="p-3 space-y-1 border-t border-[#c99]" style={{ backgroundColor: "#F5E6E0" }}>
                  <div className="font-semibold text-sm">Total Booking Price : Rs. {summaryTotals.total.toLocaleString('en-IN')} /-</div>
                  <div className="flex gap-8 text-sm">
                    <span className="font-semibold">Total Received Payment : Rs. {summaryTotals.paid.toLocaleString('en-IN')} /-</span>
                    <span className="font-semibold">Net Balance : Rs. {summaryTotals.due.toLocaleString('en-IN')} /-</span>
                  </div>
                </div>
                <TablePagination currentPage={pagination.currentPage} totalPages={pagination.totalPages} onPageChange={pagination.goToPage} totalItems={pagination.totalItems} startIndex={pagination.startIndex} endIndex={pagination.endIndex} />
                </>}
              </CardContent>
            </Card>
            </>
            )}
          </>
        )}

        {/* View Booking Details Dialog */}
        <Dialog open={showViewDetailDialog} onOpenChange={setShowViewDetailDialog}>
          <DialogContent className="max-w-xl max-h-[80vh] overflow-auto p-0 rounded-lg">
            <div className="px-4 py-2" style={{ backgroundColor: "#1e6e99" }}>
              <DialogTitle className="text-white text-sm font-semibold">View Booking Details</DialogTitle>
            </div>
            {selectedBooking && (
              <div className="p-4">
                <div className="border border-gray-400 rounded" style={{ backgroundColor: "#F5E6E0" }}>
                  <div className="p-4 text-[12px]">
                    <table className="w-full">
                      <tbody>
                        <tr><td className="pr-4 py-0.5" style={{ width: '45%' }}>Type :</td><td className="py-0.5 capitalize">{selectedBooking.booking_type === "agent" ? "Agent" : "Direct"}</td></tr>
                        {selectedBooking.booking_type === "agent" && (
                          <tr><td className="pr-4 py-0.5">Agent Name :</td><td className="py-0.5">{selectedBooking.agents?.name || "-"}</td></tr>
                        )}
                        <tr><td className="pr-4 py-0.5">Reference :</td><td className="py-0.5">{selectedBooking.reference || "-"}</td></tr>
                        <tr><td className="pr-4 py-0.5">Reference Email :</td><td className="py-0.5">{selectedBooking.reference_email || "-"}</td></tr>
                        <tr><td className="pr-4 py-0.5">Email-Id :</td><td className="py-0.5">{selectedBooking.email || "-"}</td></tr>
                        <tr><td className="pr-4 py-0.5">Customer Name :</td><td className="py-0.5">{selectedBooking.customer_name || "-"}</td></tr>
                        <tr><td className="pr-4 py-0.5">Contact No :</td><td className="py-0.5">{selectedBooking.contact_no || "-"}</td></tr>
                        <tr><td className="pr-4 py-0.5">Address :</td><td className="py-0.5 whitespace-pre-wrap">{selectedBooking.address || "-"}</td></tr>
                        <tr><td className="pr-4 py-0.5">No. of People :</td><td className="py-0.5">{selectedBooking.adults || 0} Adult {selectedBooking.children || 0} Children</td></tr>
                        <tr><td className="pr-4 py-0.5">Booking From :</td><td className="py-0.5">{selectedBooking.check_in_date ? new Date(selectedBooking.check_in_date).toLocaleDateString("en-GB") : "-"}</td></tr>
                        <tr><td className="pr-4 py-0.5">Booking To :</td><td className="py-0.5">{selectedBooking.check_out_date ? new Date(selectedBooking.check_out_date).toLocaleDateString("en-GB") : "-"}</td></tr>
                        {selectedBooking.cheque_no && <tr><td className="pr-4 py-0.5">Cheque No :</td><td className="py-0.5">{selectedBooking.cheque_no}</td></tr>}
                        {selectedBooking.special_requests && <tr><td className="pr-4 py-0.5">Special Requests :</td><td className="py-0.5 whitespace-pre-wrap">{selectedBooking.special_requests}</td></tr>}
                        
                        {/* Own Hotel Section (Hotel) */}
                        {viewDetailOwnHotelInfo.length > 0 && viewDetailOwnHotelInfo.map((hotel, idx) => (
                          <React.Fragment key={`own-hotel-${idx}`}>
                            <tr><td colSpan={2} className="font-bold pt-3 pb-1">Hotel :</td></tr>
                            <tr><td className="pr-4 py-0.5">Hotel Name :</td><td className="py-0.5">{hotel.hotelName}</td></tr>
                            <tr><td className="pr-4 py-0.5">Number of Rooms :</td><td className="py-0.5">{hotel.numberOfRooms}</td></tr>
                            <tr><td className="pr-4 py-0.5">Room Name :</td><td className="py-0.5">{hotel.roomName}</td></tr>
                            <tr><td className="pr-4 py-0.5">Hotel Check In :</td><td className="py-0.5">{hotel.checkIn ? new Date(hotel.checkIn).toLocaleDateString("en-GB") : "-"}</td></tr>
                            <tr><td className="pr-4 py-0.5">Hotel Check Out :</td><td className="py-0.5">{hotel.checkOut ? new Date(hotel.checkOut).toLocaleDateString("en-GB") : "-"}</td></tr>
                            <tr><td className="pr-4 py-0.5">Room Selling Price :</td><td className="py-0.5">Rs. {(hotel.totalAmount || 0).toLocaleString('en-IN')}/-</td></tr>
                            {hotel.notes && <tr><td className="pr-4 py-0.5">Package / Notes :</td><td className="py-0.5 whitespace-pre-wrap">{hotel.notes}</td></tr>}
                          </React.Fragment>
                        ))}
                        
                        {/* Another Hotel Section */}
                        {viewDetailAnotherHotelInfo.length > 0 && viewDetailAnotherHotelInfo.map((hotel, idx) => (
                          <React.Fragment key={`another-hotel-${idx}`}>
                            <tr><td colSpan={2} className="font-bold pt-3 pb-1">Another Hotel :</td></tr>
                            <tr><td className="pr-4 py-0.5">Another Hotel Name :</td><td className="py-0.5">{hotel.hotelName}</td></tr>
                            <tr><td className="pr-4 py-0.5">Number of Rooms :</td><td className="py-0.5">{hotel.numberOfRooms}</td></tr>
                            <tr><td className="pr-4 py-0.5">Room Type :</td><td className="py-0.5">{hotel.roomName}</td></tr>
                            <tr><td className="pr-4 py-0.5">Hotel Booking Date :</td><td className="py-0.5">{formatBookingDate(selectedBooking)}</td></tr>
                            <tr><td className="pr-4 py-0.5">Hotel Check In :</td><td className="py-0.5">{hotel.checkIn ? new Date(hotel.checkIn).toLocaleDateString("en-GB") : "-"}</td></tr>
                            <tr><td className="pr-4 py-0.5">Hotel Check Out :</td><td className="py-0.5">{hotel.checkOut ? new Date(hotel.checkOut).toLocaleDateString("en-GB") : "-"}</td></tr>
                            <tr><td className="pr-4 py-0.5">Room Booking Price :</td><td className="py-0.5">Rs. {(hotel.roomRate || 0).toLocaleString('en-IN')}/-</td></tr>
                            <tr><td className="pr-4 py-0.5">Room Selling Price :</td><td className="py-0.5">Rs. {(hotel.totalAmount || 0).toLocaleString('en-IN')}/-</td></tr>
                            {hotel.notes && <tr><td className="pr-4 py-0.5">Package / Notes :</td><td className="py-0.5 whitespace-pre-wrap">{hotel.notes}</td></tr>}
                          </React.Fragment>
                        ))}
                        
                        {/* Safari Section */}
                        {viewDetailSafariInfo.length > 0 && viewDetailSafariInfo.map((safari, idx) => (
                          <React.Fragment key={`safari-${idx}`}>
                            <tr><td colSpan={2} className="font-bold pt-3 pb-1">Safari :</td></tr>
                            <tr><td className="pr-4 py-0.5">Transporter :</td><td className="py-0.5">{safari.transporter}</td></tr>
                            <tr><td className="pr-4 py-0.5">Safari Booking Date :</td><td className="py-0.5">{formatBookingDate(selectedBooking)}</td></tr>
                            <tr><td className="pr-4 py-0.5">Safari Date :</td><td className="py-0.5">{safari.safariDate ? new Date(safari.safariDate).toLocaleDateString("en-GB") : "-"}</td></tr>
                            <tr><td className="pr-4 py-0.5">No of Safari :</td><td className="py-0.5">{safari.numberOfPersons}</td></tr>
                            <tr><td className="pr-4 py-0.5">Safari Booking Price :</td><td className="py-0.5">Rs. {(safari.ratePerPerson || 0).toLocaleString('en-IN')}/-</td></tr>
                            <tr><td className="pr-4 py-0.5">Safari Selling Price :</td><td className="py-0.5">Rs. {(safari.totalAmount || 0).toLocaleString('en-IN')}/-</td></tr>
                            {safari.notes && <tr><td className="pr-4 py-0.5">Safari Notes :</td><td className="py-0.5 whitespace-pre-wrap">{safari.notes}</td></tr>}
                          </React.Fragment>
                        ))}
                        
                        {/* Delhi-Manali Volvo Section */}
                        {(selectedBooking.include_delhi_manali || viewDetailVolvoDMInfo.length > 0) && (
                          viewDetailVolvoDMInfo.length > 0 ? (
                            viewDetailVolvoDMInfo.map((volvo, idx) => (
                              <React.Fragment key={`dm-${idx}`}>
                                <tr><td colSpan={2} className="font-bold pt-3 pb-1">Delhi - Manali :</td></tr>
                                <tr><td className="pr-4 py-0.5">No. of Tickets :</td><td className="py-0.5">{volvo.numberOfSeats}</td></tr>
                                <tr><td className="pr-4 py-0.5">Ticket No. :</td><td className="py-0.5">{volvo.ticketNumber}</td></tr>
                                <tr><td className="pr-4 py-0.5">Seat No. :</td><td className="py-0.5">{volvo.seatNumbers}</td></tr>
                                <tr><td className="pr-4 py-0.5">Transporter :</td><td className="py-0.5">{volvo.transporter}</td></tr>
                                <tr><td className="pr-4 py-0.5">Volvo Booking Date :</td><td className="py-0.5">{formatBookingDate(selectedBooking)}</td></tr>
                                <tr><td className="pr-4 py-0.5">Volvo Journey Date :</td><td className="py-0.5">{volvo.travelDate ? new Date(volvo.travelDate).toLocaleDateString("en-GB") : "-"}</td></tr>
                                <tr><td className="pr-4 py-0.5">Volvo Booking Price :</td><td className="py-0.5">Rs. {(volvo.ratePerSeat || 0).toLocaleString('en-IN')}/-</td></tr>
                                <tr><td className="pr-4 py-0.5">Volvo Selling Price :</td><td className="py-0.5">Rs. {(volvo.totalAmount || 0).toLocaleString('en-IN')}/-</td></tr>
                                {volvo.notes && <tr><td className="pr-4 py-0.5">Volvo Notes :</td><td className="py-0.5 whitespace-pre-wrap">{volvo.notes}</td></tr>}
                              </React.Fragment>
                            ))
                          ) : (
                            <React.Fragment key="dm-empty">
                              <tr><td colSpan={2} className="font-bold pt-3 pb-1">Delhi - Manali :</td></tr>
                              <tr><td className="pr-4 py-0.5">Details :</td><td className="py-0.5">-</td></tr>
                            </React.Fragment>
                          )
                        )}
                        
                        {/* Manali-Delhi Volvo Section */}
                        {(selectedBooking.include_manali_delhi || viewDetailVolvoMDInfo.length > 0) && (
                          viewDetailVolvoMDInfo.length > 0 ? (
                            viewDetailVolvoMDInfo.map((volvo, idx) => (
                              <React.Fragment key={`md-${idx}`}>
                                <tr><td colSpan={2} className="font-bold pt-3 pb-1">Manali - Delhi :</td></tr>
                                <tr><td className="pr-4 py-0.5">No. of Tickets :</td><td className="py-0.5">{volvo.numberOfSeats}</td></tr>
                                <tr><td className="pr-4 py-0.5">Ticket No. :</td><td className="py-0.5">{volvo.ticketNumber}</td></tr>
                                <tr><td className="pr-4 py-0.5">Seat No. :</td><td className="py-0.5">{volvo.seatNumbers}</td></tr>
                                <tr><td className="pr-4 py-0.5">Transporter :</td><td className="py-0.5">{volvo.transporter}</td></tr>
                                <tr><td className="pr-4 py-0.5">Volvo Booking Date :</td><td className="py-0.5">{formatBookingDate(selectedBooking)}</td></tr>
                                <tr><td className="pr-4 py-0.5">Volvo Journey Date :</td><td className="py-0.5">{volvo.travelDate ? new Date(volvo.travelDate).toLocaleDateString("en-GB") : "-"}</td></tr>
                                <tr><td className="pr-4 py-0.5">Volvo Booking Price :</td><td className="py-0.5">Rs. {(volvo.ratePerSeat || 0).toLocaleString('en-IN')}/-</td></tr>
                                <tr><td className="pr-4 py-0.5">Volvo Selling Price :</td><td className="py-0.5">Rs. {(volvo.totalAmount || 0).toLocaleString('en-IN')}/-</td></tr>
                                {volvo.notes && <tr><td className="pr-4 py-0.5">Volvo Notes :</td><td className="py-0.5 whitespace-pre-wrap">{volvo.notes}</td></tr>}
                              </React.Fragment>
                            ))
                          ) : (
                            <React.Fragment key="md-empty">
                              <tr><td colSpan={2} className="font-bold pt-3 pb-1">Manali - Delhi :</td></tr>
                              <tr><td className="pr-4 py-0.5">Details :</td><td className="py-0.5">-</td></tr>
                            </React.Fragment>
                          )
                        )}
                        
                        {/* Another Vehicle Section */}
                        {viewDetailVehicleInfo.length > 0 && viewDetailVehicleInfo.map((vehicle, idx) => (
                          <React.Fragment key={`vehicle-${idx}`}>
                            <tr><td colSpan={2} className="font-bold pt-3 pb-1">Another Vehicle :</td></tr>
                            <tr><td className="pr-4 py-0.5">Vehicle Details :</td><td className="py-0.5">{vehicle.vehicleType}</td></tr>
                            <tr><td className="pr-4 py-0.5">Vehicle Selling Price :</td><td className="py-0.5">Rs. {(vehicle.totalAmount || 0).toLocaleString('en-IN')}/-</td></tr>
                            <tr><td className="pr-4 py-0.5">Vehicle Booking Price :</td><td className="py-0.5">Rs. {(vehicle.rate || 0).toLocaleString('en-IN')}/-</td></tr>
                            <tr><td className="pr-4 py-0.5">Transporter :</td><td className="py-0.5">{vehicle.transporter}</td></tr>
                            <tr><td className="pr-4 py-0.5">Vehicle Booking Date :</td><td className="py-0.5">{formatBookingDate(selectedBooking)}</td></tr>
                            <tr><td className="pr-4 py-0.5">Vehicle Journey Date :</td><td className="py-0.5">{vehicle.pickupDate ? new Date(vehicle.pickupDate).toLocaleDateString("en-GB") : "-"}</td></tr>
                            {vehicle.notes && <tr><td className="pr-4 py-0.5">Vehicle Notes :</td><td className="py-0.5 whitespace-pre-wrap">{vehicle.notes}</td></tr>}
                          </React.Fragment>
                        ))}
                        
                        {selectedBooking.notes && <tr><td className="pr-4 py-0.5 pt-3">Booking Notes :</td><td className="py-0.5 pt-3 whitespace-pre-wrap">{selectedBooking.notes}</td></tr>}
                        <tr><td className="pr-4 py-0.5 pt-3">Date :</td><td className="py-0.5 pt-3">{formatBookingDate(selectedBooking)}</td></tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
            <div className="px-4 py-2" style={{ backgroundColor: "#1e6e99" }}>
              <span className="text-white text-xs">&nbsp;</span>
            </div>
          </DialogContent>
        </Dialog>

        {/* View Payment Dialog */}
        <Dialog open={showViewPaymentDialog} onOpenChange={setShowViewPaymentDialog}>
          <DialogContent className="max-w-2xl p-0 overflow-hidden">
            <div className="bg-[#1e6e99] text-white px-4 py-2 text-sm font-medium">
              View Payment
            </div>
            <div className="p-4 space-y-4">
              {/* Summary Header */}
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr style={{ backgroundColor: "#D4A59A" }}>
                    <th className="border border-border px-3 py-1.5"></th>
                    <th className="border border-border px-3 py-1.5 text-center font-medium">Total Payment</th>
                    <th className="border border-border px-3 py-1.5 text-center font-medium">Total Received Payment</th>
                    <th className="border border-border px-3 py-1.5 text-center font-medium">Total Due Payment</th>
                    <th className="border border-border px-3 py-1.5 text-center font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ backgroundColor: "#F5E6E0" }}>
                    <td className="border border-border px-3 py-1.5 font-medium">Booking</td>
                    <td className="border border-border px-3 py-1.5 text-center">Rs. {selectedBooking?.total_amount?.toLocaleString('en-IN') || 0}/-</td>
                    <td className="border border-border px-3 py-1.5 text-center">Rs. {selectedBooking?.paid_amount?.toLocaleString('en-IN') || 0}/-</td>
                    <td className="border border-border px-3 py-1.5 text-center">Rs. {paymentBalance(selectedBooking?.total_amount, selectedBooking?.paid_amount).toLocaleString('en-IN')}/-</td>
                    <td className="border border-border px-3 py-1.5 text-center">
                      <Button
                        variant="link"
                        className="h-auto p-0 text-xs text-primary underline"
                        onClick={() => {
                          setShowViewPaymentDialog(false);
                          handleViewDetails(selectedBooking);
                        }}
                      >
                        View Details
                      </Button>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Payment History Section */}
              <div>
                <div className="text-sm font-medium mb-2">Booking</div>
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr style={{ backgroundColor: "#D4A59A" }}>
                      <th className="border border-border px-2 py-1.5 text-center font-medium">S.No.</th>
                      <th className="border border-border px-2 py-1.5 text-center font-medium">Payment</th>
                      <th className="border border-border px-2 py-1.5 text-center font-medium">Date</th>
                      <th className="border border-border px-2 py-1.5 text-center font-medium">Mode</th>
                      <th className="border border-border px-2 py-1.5 text-center font-medium">Payment Detail</th>
                      <th className="border border-border px-2 py-1.5 text-center font-medium">Place</th>
                      <th className="border border-border px-2 py-1.5 text-center font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bookingPayments.length === 0 ? (
                      <tr style={{ backgroundColor: "#F5E6E0" }}>
                        <td colSpan={7} className="border border-border px-3 py-4 text-center text-muted-foreground">
                          No payments found
                        </td>
                      </tr>
                    ) : (
                      bookingPayments.map((payment, idx) => (
                        <tr key={payment.id} style={{ backgroundColor: "#F5E6E0" }}>
                          <td className="border border-border px-2 py-1.5 text-center">{idx + 1}</td>
                          <td className="border border-border px-2 py-1.5 text-center">Rs. {payment.amount?.toLocaleString('en-IN') || 0}/-</td>
                          <td className="border border-border px-2 py-1.5 text-center">
                            {payment.payment_date ? new Date(payment.payment_date).toLocaleDateString('en-GB') : "-"}
                          </td>
                          <td className="border border-border px-2 py-1.5">
                            <div>{paymentModeLabel(payment.payment_mode)}</div>
                            {payment.reference_number && (
                              <div className="text-xs text-muted-foreground">Code={payment.reference_number}</div>
                            )}
                          </td>
                          <td className="border border-border px-2 py-1.5">{payment.notes || "-"}</td>
                          <td className="border border-border px-2 py-1.5 text-center">{payment.cities?.name || "-"}</td>
                          <td className="border border-border px-2 py-1.5">
                            <div className="flex flex-col items-center gap-0.5">
                              <span className="capitalize">{payment.approval_status || "Pending"}</span>
                              {isAdmin() && (
                              <div className="flex gap-1">
                                <button
                                  onClick={() => handleEditPaymentClick(payment)}
                                  className="text-[#dc2626] hover:text-[#dc2626]/80 underline text-xs"
                                >
                                  Edit
                                </button>
                                <span className="text-gray-400">|</span>
                                <button
                                  onClick={() => handleDeletePayment(payment.id)}
                                  className="text-[#dc2626] hover:text-[#dc2626]/80 underline text-xs"
                                >
                                  Delete
                                </button>
                              </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="bg-[#1e6e99] h-3"></div>
          </DialogContent>
        </Dialog>

        {/* View Payment Dialog - Shows service-wise payment breakdown with edit/delete */}
        {isAdminRoute ? (
          <AdminViewPaymentDialog
            open={showAdminViewPaymentDialog}
            onOpenChange={setShowAdminViewPaymentDialog}
            bookingId={selectedAdminBookingId}
            onPaymentUpdated={fetchBookings}
          />
        ) : (
          <UserViewPaymentDialog
            open={showAdminViewPaymentDialog}
            onOpenChange={setShowAdminViewPaymentDialog}
            bookingId={selectedAdminBookingId}
            onPaymentUpdated={fetchBookings}
          />
        )}

        {/* Add Payment Dialog */}
        <Dialog open={showPaymentDialog} onOpenChange={setShowPaymentDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add Payment</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Booking Number</Label>
                <Input value={selectedBooking?.booking_number || ""} disabled />
              </div>
              <div className="space-y-2">
                <Label>Customer Name</Label>
                <Input value={selectedBooking?.customer_name || ""} disabled />
              </div>
              {(() => {
                const moduleLabels: Record<string, string> = {
                  booking: "Hotel Booking",
                  safari: "Safari",
                  delhi_manali: "D-M Volvo",
                  manali_delhi: "M-D Volvo",
                  another_hotel: "Another Hotel",
                  vehicle: "Vehicle",
                  visa: "Visa",
                  cruise: "Cruise",
                };
                const key = paymentModuleTotals[paymentType] ? paymentType : "booking";
                const mt = paymentModuleTotals[key] || {
                  total: Number(selectedBooking?.own_total_amount ?? selectedBooking?.total_amount ?? 0),
                  paid: Number(selectedBooking?.own_paid_amount ?? selectedBooking?.paid_amount ?? 0),
                  due: paymentBalance(selectedBooking?.own_total_amount ?? selectedBooking?.total_amount, selectedBooking?.own_paid_amount ?? selectedBooking?.paid_amount),
                };
                const suffix = moduleLabels[key] ? ` (${moduleLabels[key]})` : "";
                return (
                  <>
                    <div className="space-y-2">
                      <Label>Total Amount{suffix}</Label>
                      <Input value={`Rs. ${mt.total.toLocaleString("en-IN")}/-`} disabled />
                    </div>
                    <div className="space-y-2">
                      <Label>Received Amount{suffix}</Label>
                      <Input value={`Rs. ${mt.paid.toLocaleString("en-IN")}/-`} disabled />
                    </div>
                    <div className="space-y-2">
                      <Label>Due Amount{suffix}</Label>
                      <Input value={`Rs. ${mt.due.toLocaleString("en-IN")}/-`} disabled className="text-destructive font-semibold" />
                    </div>
                  </>
                );
              })()}

              <div className="space-y-2">
                <Label>Payment Amount <span className="text-destructive">*</span></Label>
                <Input 
                  type="number"
                  placeholder="Enter amount"
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>Payment Mode <span className="text-destructive">*</span></Label>
                <Select value={paymentMode} onValueChange={setPaymentMode}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select payment mode" />
                  </SelectTrigger>
                  <SelectContent className="bg-white z-50">
                    <PaymentModeOptions />
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Reference Number</Label>
                <Input 
                  placeholder="Transaction/Cheque number"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>Place (City)</Label>
                <Select value={paymentCityId} onValueChange={setPaymentCityId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select city where payment was collected" />
                  </SelectTrigger>
                  <SelectContent className="bg-white z-50">
                    {cities.map((city) => (
                      <SelectItem key={city.id} value={city.id}>{city.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Payment Type</Label>
                <Select value={paymentType} onValueChange={setPaymentType}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select payment type" />
                  </SelectTrigger>
                  <SelectContent className="bg-white z-50">
                    <SelectItem value="booking">Booking Advance Payment</SelectItem>
                    <SelectItem value="safari">Safari Payment</SelectItem>
                    <SelectItem value="delhi_manali">D-M Volvo Payment</SelectItem>
                    <SelectItem value="manali_delhi">M-D Volvo Payment</SelectItem>
                    <SelectItem value="another_hotel">Another Hotel Payment</SelectItem>
                    <SelectItem value="vehicle">Vehicle Payment</SelectItem>
                    <SelectItem value="final">Final Payment</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {paymentType === "other" && (
                <div className="space-y-2">
                  <Label>Please specify <span className="text-red-500">*</span></Label>
                  <Input
                    value={paymentOtherNote}
                    onChange={(e) => setPaymentOtherNote(e.target.value)}
                    placeholder="Enter payment description"
                    maxLength={200}
                  />
                </div>
              )}
              <div className="flex gap-2 justify-end">
                <Button variant="outline" onClick={() => setShowPaymentDialog(false)} disabled={isSubmittingPayment}>Cancel</Button>
                <Button onClick={submitPayment} disabled={isSubmittingPayment}>
                  {isSubmittingPayment ? "Adding..." : "Add Payment"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Edit Payment Dialog */}
        <Dialog open={showEditPaymentDialog && isAdmin()} onOpenChange={setShowEditPaymentDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Edit Payment</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Amount *</Label>
                <Input 
                  type="number"
                  placeholder="Enter amount"
                  value={editPaymentAmount}
                  onChange={(e) => setEditPaymentAmount(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>Payment Mode *</Label>
                <Select value={editPaymentMode} onValueChange={setEditPaymentMode}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select mode" />
                  </SelectTrigger>
                  <SelectContent className="bg-white z-50">
                    <PaymentModeOptions />
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Reference Number</Label>
                <Input 
                  placeholder="Transaction/Cheque number"
                  value={editPaymentReference}
                  onChange={(e) => setEditPaymentReference(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>Place</Label>
                <Select value={editPaymentCityId} onValueChange={setEditPaymentCityId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select place" />
                  </SelectTrigger>
                  <SelectContent className="bg-white z-50">
                    {cities.map((city) => (
                      <SelectItem key={city.id} value={city.id}>{city.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex gap-2 justify-end">
                <Button variant="outline" onClick={() => setShowEditPaymentDialog(false)}>Cancel</Button>
                <Button onClick={handleEditPaymentSave}>Save Changes</Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Cancel Booking Dialog */}
        <AlertDialog open={!!recentBooking} onOpenChange={(open) => { if (!open) setRecentBooking(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Possible duplicate booking</AlertDialogTitle>
              <AlertDialogDescription>
                You recently created {recentBooking?.booking_number} for the same guest and dates.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Go back</AlertDialogCancel>
              <AlertDialogAction onClick={() => void saveBooking(true)}>Create separate booking</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={showCancelDialog} onOpenChange={open => { if (!isCancellingBooking) setShowCancelDialog(open); }}>
          <AlertDialogContent className="max-w-md">
            <AlertDialogHeader className="bg-primary text-primary-foreground px-4 py-2 -m-6 mb-4 rounded-t-lg">
              <AlertDialogTitle className="text-base font-semibold">Cancel Booking</AlertDialogTitle>
            </AlertDialogHeader>
            <p className="text-sm mb-3">This cancels the entire booking and all attached services. Refunds are processed separately.</p>
            <div className="bg-destructive/10 border border-destructive/30 rounded p-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Label className="w-36 text-right text-xs">Customer Name :</Label>
                  <Input 
                    value={selectedBooking?.customer_name || ""}
                    disabled
                    className="flex-1 bg-background"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Label className="w-36 text-right text-xs">Booking Price :</Label>
                  <Input 
                    type="number"
                    value={cancellationBookingPrice}
                    onChange={(e) => setCancellationBookingPrice(e.target.value)}
                    className="flex-1 bg-background"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Label className="w-36 text-right text-xs">Cancellation Charge :</Label>
                  <Input 
                    type="number"
                    value={cancellationCharge}
                    onChange={(e) => setCancellationCharge(e.target.value)}
                    className="flex-1"
                    placeholder="0"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Label className="w-36 text-right text-xs">Payment Mode :</Label>
                  <Select value={cancellationPaymentMode} onValueChange={setCancellationPaymentMode}>
                    <SelectTrigger className="flex-1">
                      <SelectValue placeholder="Select mode" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="card">Card</SelectItem>
                      <SelectItem value="upi">UPI</SelectItem>
                      <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                      <SelectItem value="cheque">Cheque</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2">
                  <Label className="w-36 text-right text-xs">Cheque No :</Label>
                  <Input 
                    value={cancellationChequeNo}
                    onChange={(e) => setCancellationChequeNo(e.target.value)}
                    className="flex-1"
                    disabled={cancellationPaymentMode !== "cheque"}
                  />
                </div>
              </div>
            </div>
            <AlertDialogFooter className="mt-4">
              <Button 
                variant="outline" 
                onClick={() => setShowCancelDialog(false)}
                disabled={isCancellingBooking}
                className="border-2"
              >
                Reset
              </Button>
              <Button onClick={submitCancellation} disabled={isCancellingBooking} className="bg-primary hover:bg-primary/90">
                {isCancellingBooking ? "Cancelling…" : "Confirm cancellation"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </main>
      </div>

      {/* Print Receipt - Hidden on screen, visible when printing */}
      {printBookingId && <BookingReceipt bookingId={printBookingId} />}

      {/* Booking Confirmation Voucher */}
      {voucherBookingId && (
        <BookingConfirmationVoucher bookingId={voucherBookingId} onClose={() => setVoucherBookingId(null)} />
      )}
    </div>
  );
}
