import { Header } from "@/components/layout/Header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useState, useEffect, useRef } from "react";
import React from "react";
import { supabase } from "@/integrations/supabase/client";
import { retryRead } from "@/integrations/supabase/retryRead";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { usePaymentDialog } from "@/hooks/usePaymentDialog";
import { PaymentDialogs } from "@/components/payment/PaymentDialogs";
import { PartsDatePicker } from "@/components/ui/PartsDatePicker";
import { LegacyPanelHeader } from "@/components/legacy/LegacyPanelHeader";
import {
  legacyFilterContainerStyle,
  legacyFilterLabelClass,
  legacyFilterInputClass,
  legacySearchButtonStyle,
} from "@/components/legacy/legacyFilterStyles";
import { isOwnHotelPayment } from "@/utils/paymentCategories";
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

export default function BookingDue() {
  const navigate = useNavigate();
  const [bookings, setBookings] = useState<any[]>([]);
  const [loadStatus, setLoadStatus] = useState<"loading" | "ready" | "error">("loading");
  const bookingRequest = useRef(0);
  const [agents, setAgents] = useState<any[]>([]);
  const [ownHotels, setOwnHotels] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [filterRooms, setFilterRooms] = useState<any[]>([]);
  
  // Dialog states
  const [showViewDetailDialog, setShowViewDetailDialog] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState<any>(null);
  const [viewDetailOwnHotelInfo, setViewDetailOwnHotelInfo] = useState<any[]>([]);
  const [viewDetailAnotherHotelInfo, setViewDetailAnotherHotelInfo] = useState<any[]>([]);
  const [viewDetailSafariInfo, setViewDetailSafariInfo] = useState<any[]>([]);
  const [viewDetailVehicleInfo, setViewDetailVehicleInfo] = useState<any[]>([]);
  const [viewDetailVolvoDMInfo, setViewDetailVolvoDMInfo] = useState<any[]>([]);
  const [viewDetailVolvoMDInfo, setViewDetailVolvoMDInfo] = useState<any[]>([]);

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
    hotel: "",
    room: "",
    package: "",
    customer: "",
    contactNo: "",
    email: "",
    reference: "",
    user: "",
    chequeNo: "",
    searchWithDate: false
  });

  const paymentDialog = usePaymentDialog(() => fetchBookingsWithDue());

  const months = Array.from({ length: 12 }, (_, i) => String(i + 1));
  const days = Array.from({ length: 31 }, (_, i) => String(i + 1));

  useEffect(() => {
    fetchBookingsWithDue();
    fetchAgents();
    fetchOwnHotels();
    fetchUsers();
  }, []);

  const fetchAgents = async () => {
    const { data } = await supabase.from("agents").select("*").order("name");
    setAgents(data || []);
  };

  const fetchUsers = async () => {
    const { data } = await supabase.from("profiles").select("id, username, first_name, last_name").order("username");
    setUsers(data || []);
  };

  const fetchOwnHotels = async () => {
    const { data } = await supabase.from("own_hotels").select("*").order("name");
    setOwnHotels(data || []);
  };

  const fetchFilterRoomsForHotel = async (hotelId: string) => {
    if (!hotelId) {
      setFilterRooms([]);
      return;
    }
    const { data } = await supabase.from("rooms").select("*").eq("hotel_id", hotelId).order("room_number");
    setFilterRooms(data || []);
  };

  const fetchBookingsWithDue = async () => {
    const request = ++bookingRequest.current;
    setLoadStatus("loading");

    try {
      const pageSize = 200;
      const fetchPage = (offset: number) => retryRead(() => supabase
        .from("bookings")
        .select(`*, agents(name),
          hotel_bookings!inner(own_hotel_id, room_type, notes, number_of_rooms, total_amount, check_in_date, check_out_date, own_hotels(name)),
          payments(amount, payment_type)`)
        .neq("status", "cancelled")
        .not("hotel_bookings.own_hotel_id", "is", null)
        .order("id")
        .range(offset, offset + pageSize - 1));
      const bookingsWithDetails: NonNullable<Awaited<ReturnType<typeof fetchPage>>["data"]> = [];

      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await fetchPage(offset);
        if (request !== bookingRequest.current) return;
        if (error) throw error;
        bookingsWithDetails.push(...data);
        if (data.length < pageSize) break;
      }

      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const openBookings = bookingsWithDetails.flatMap(({ hotel_bookings, payments, ...booking }) => {
        const [firstHotel, ...remainingHotels] = hotel_bookings;
        if (!firstHotel) return [];

        // Parent booking totals include other services. Use only own-hotel amounts here.
        const total = hotel_bookings.reduce((sum, hotel) => sum + (Number(hotel.total_amount) || 0), 0);
        const paid = payments.reduce((sum, payment) =>
          sum + (isOwnHotelPayment(payment.payment_type) ? Number(payment.amount) || 0 : 0), 0);
        const due = total - paid;
        if (due <= 0) return [];

        let checkIn = firstHotel.check_in_date;
        let checkOut = firstHotel.check_out_date;
        for (const hotel of remainingHotels) {
          if (hotel.check_in_date && (!checkIn || hotel.check_in_date < checkIn)) checkIn = hotel.check_in_date;
          if (hotel.check_out_date && (!checkOut || hotel.check_out_date > checkOut)) checkOut = hotel.check_out_date;
        }

        const roomType = firstHotel.room_type;
        return [{
          ...booking,
          total_amount: total,
          paid_amount: paid,
          due_amount: due,
          check_in_date: checkIn || booking.check_in_date,
          check_out_date: checkOut || booking.check_out_date,
          hotel_info: {
            hotel_id: firstHotel.own_hotel_id,
            hotel_name: firstHotel.own_hotels?.name || null,
            room_id: roomType && uuidRegex.test(roomType) ? roomType : null,
            room_type: roomType,
            number_of_rooms: hotel_bookings.reduce((sum, hotel) => sum + (Number(hotel.number_of_rooms) || 0), 0),
            notes: firstHotel.notes,
          },
        }];
      });

      const roomIds = [...new Set(openBookings.flatMap(({ hotel_info }) => hotel_info.room_id ? [hotel_info.room_id] : []))];
      const roomNames = new Map<string, string>();
      for (let offset = 0; offset < roomIds.length; offset += 100) {
        const { data } = await retryRead(() => supabase
          .from("rooms")
          .select("id, room_type, room_number")
          .in("id", roomIds.slice(offset, offset + 100)));
        if (request !== bookingRequest.current) return;
        for (const room of data ?? []) {
          roomNames.set(room.id, room.room_type || room.room_number);
        }
      }
      for (const { hotel_info } of openBookings) {
        if (hotel_info.room_id) {
          hotel_info.room_type = roomNames.get(hotel_info.room_id) || hotel_info.room_type;
        }
      }

      openBookings.sort((a, b) => {
        const aBookingFrom = toYMD(a.check_in_date) || "9999-12-31";
        const bBookingFrom = toYMD(b.check_in_date) || "9999-12-31";
        return aBookingFrom.localeCompare(bBookingFrom);
      });
      setBookings(openBookings);
      setLoadStatus("ready");
    } catch (error) {
      if (request !== bookingRequest.current) return;
      console.error("Failed to load bookings with due amount", error);
      setLoadStatus("error");
    }
  };

  const filteredBookings = bookings.filter(booking => {
    // Type filter
    const matchesType = !filters.type || booking.booking_type === filters.type;
    
    // Agent filter
    const matchesAgent = !filters.agentName || booking.agent_id === filters.agentName;
    
    // Customer filter
    const matchesCustomer = !filters.customer || 
      booking.customer_name?.toLowerCase().includes(filters.customer.toLowerCase());

    // Contact No filter
    const matchesContact = !filters.contactNo ||
      booking.contact_no?.toLowerCase().includes(filters.contactNo.toLowerCase());

    // Email filter
    const matchesEmail = !filters.email ||
      booking.email?.toLowerCase().includes(filters.email.toLowerCase());

    // Reference filter
    const matchesReference = !filters.reference || 
      booking.reference?.toLowerCase().includes(filters.reference.toLowerCase());
    
    // Cheque No filter
    const matchesCheque = !filters.chequeNo || 
      booking.cheque_no?.toLowerCase().includes(filters.chequeNo.toLowerCase());
    
    // Hotel filter
    const matchesHotel = !filters.hotel || booking.hotel_info?.hotel_id === filters.hotel;
    
    // Room filter
    const matchesRoom = !filters.room || booking.hotel_info?.room_id === filters.room;

    // User filter
    const matchesUser = !filters.user || booking.created_by === filters.user;
    
    // Date filter
    let matchesDate = true;
    if (filters.searchWithDate) {
      const fromStr = `${filters.fromYear || defY}-${String(filters.fromMonth || defM).padStart(2, '0')}-${String(filters.fromDay || defD).padStart(2, '0')}`;
      const toStr = `${filters.toYear || defY}-${String(filters.toMonth || defM).padStart(2, '0')}-${String(filters.toDay || defD).padStart(2, '0')}`;
      const bookingDate = toYMD(booking.check_in_date) || toYMD(booking.created_at);
      if (!bookingDate || bookingDate < fromStr || bookingDate > toStr) {
        matchesDate = false;
      }
    }
    
    return matchesType && matchesAgent && matchesCustomer && matchesContact && matchesEmail &&
           matchesReference && matchesCheque && matchesDate && matchesHotel && matchesRoom && matchesUser;
  });

  const totalDue = filteredBookings.reduce((sum, booking) => sum + (booking.due_amount || 0), 0);
  const totalAmount = filteredBookings.reduce((sum, booking) => sum + (booking.total_amount || 0), 0);
  const totalPaid = filteredBookings.reduce((sum, booking) => sum + (booking.paid_amount || 0), 0);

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
    const [hotelRes, safariRes, vehicleRes, volvoDMRes, volvoMDRes] = await Promise.all([
      supabase.from("hotel_bookings").select("*, own_hotels(name), another_hotels(name, cities(name))").eq("booking_id", booking.id),
      supabase.from("safari_bookings").select("*").eq("booking_id", booking.id),
      supabase.from("vehicle_bookings").select("*").eq("booking_id", booking.id),
      supabase.from("volvo_bookings").select("*").eq("booking_id", booking.id).eq("route", "delhi_manali"),
      supabase.from("volvo_bookings").select("*").eq("booking_id", booking.id).eq("route", "manali_delhi")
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
        createdAt: booking.created_at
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
        createdAt: booking.created_at
      })));
    }

    if (safariRes.data) {
      setViewDetailSafariInfo(safariRes.data.map((sb: any) => ({
        transporter: sb.transporters?.name || "-",
        safariDate: sb.safari_date,
        numberOfPersons: sb.number_of_persons || 0,
        ratePerPerson: sb.rate_per_person || 0,
        totalAmount: sb.total_amount || 0,
        createdAt: booking.created_at
      })));
    }

    if (vehicleRes.data) {
      setViewDetailVehicleInfo(vehicleRes.data.map((vb: any) => ({
        vehicleType: vb.vehicle_type || "-",
        transporter: vb.transporters?.name || "-",
        pickupDate: vb.pickup_date,
        rate: vb.rate || 0,
        totalAmount: vb.total_amount || 0,
        createdAt: booking.created_at
      })));
    }

    if (volvoDMRes.data) {
      setViewDetailVolvoDMInfo(volvoDMRes.data.map((vb: any) => ({
        numberOfSeats: vb.number_of_seats || 0,
        ticketNumber: vb.ticket_number || "-",
        seatNumbers: vb.seat_numbers || "-",
        transporter: vb.transporters?.name || "-",
        travelDate: vb.travel_date,
        ratePerSeat: vb.rate_per_seat || 0,
        totalAmount: vb.total_amount || 0,
        createdAt: booking.created_at
      })));
    }

    if (volvoMDRes.data) {
      setViewDetailVolvoMDInfo(volvoMDRes.data.map((vb: any) => ({
        numberOfSeats: vb.number_of_seats || 0,
        ticketNumber: vb.ticket_number || "-",
        seatNumbers: vb.seat_numbers || "-",
        transporter: vb.transporters?.name || "-",
        travelDate: vb.travel_date,
        ratePerSeat: vb.rate_per_seat || 0,
        totalAmount: vb.total_amount || 0,
        createdAt: booking.created_at
      })));
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Header title="Due Amount Booking" />
      <main className="p-4">
        <LegacyPanelHeader
          title="Due Amount Booking"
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
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-3 py-2 border-b border-[#666]/30">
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

          {/* Row 2: Type, Agent, Reference, User */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-3 py-2 border-b border-[#666]/30">
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>Type :</span>
              <select
                value={filters.type}
                onChange={(e) => setFilters({...filters, type: e.target.value})}
                className={legacyFilterInputClass}
              >
                <option value="">--Select--</option>
                <option value="agent">Agent</option>
                <option value="direct">Direct</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>Agent Name :</span>
              <select
                value={filters.agentName}
                onChange={(e) => setFilters({...filters, agentName: e.target.value})}
                className={`${legacyFilterInputClass} min-w-[120px]`}
              >
                <option value="">--Select--</option>
                {agents.map(agent => (<option key={agent.id} value={agent.id}>{agent.name}</option>))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>Reference :</span>
              <input
                value={filters.reference}
                onChange={(e) => setFilters({...filters, reference: e.target.value})}
                className={`${legacyFilterInputClass} w-24`}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>User :</span>
              <select
                value={filters.user}
                onChange={(e) => setFilters({...filters, user: e.target.value})}
                className={legacyFilterInputClass}
              >
                <option value="">--Select--</option>
                {users.map(user => (
                  <option key={user.id} value={user.id}>
                    {user.username || `${user.first_name || ''} ${user.last_name || ''}`.trim() || 'Unknown'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 3: Hotel, Room, Package, Customer, Cheque */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-3 py-2">
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>Hotel :</span>
              <select
                value={filters.hotel}
                onChange={(e) => {
                  setFilters({...filters, hotel: e.target.value, room: ""});
                  fetchFilterRoomsForHotel(e.target.value);
                }}
                className={`${legacyFilterInputClass} min-w-[120px]`}
              >
                <option value="">--Select--</option>
                {ownHotels.map(hotel => (<option key={hotel.id} value={hotel.id}>{hotel.name}</option>))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>Room :</span>
              <select
                value={filters.room}
                onChange={(e) => setFilters({...filters, room: e.target.value})}
                disabled={!filters.hotel}
                className={`${legacyFilterInputClass} min-w-[100px] disabled:bg-muted`}
              >
                <option value="">{filters.hotel ? "--Select--" : "Select hotel"}</option>
                {filterRooms.map(room => (<option key={room.id} value={room.id}>{room.room_type || room.room_number}</option>))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>Package :</span>
              <select
                value={filters.package}
                onChange={(e) => setFilters({...filters, package: e.target.value})}
                className={`${legacyFilterInputClass} min-w-[120px]`}
              >
                <option value="">--Select--</option>
                <option value="all">All Packages</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>Customer :</span>
              <input
                value={filters.customer}
                onChange={(e) => setFilters({...filters, customer: e.target.value})}
                className={`${legacyFilterInputClass} w-28`}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>Contact No :</span>
              <input
                value={filters.contactNo}
                onChange={(e) => setFilters({...filters, contactNo: e.target.value})}
                className={`${legacyFilterInputClass} w-28`}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>Email :</span>
              <input
                value={filters.email}
                onChange={(e) => setFilters({...filters, email: e.target.value})}
                className={`${legacyFilterInputClass} w-32`}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className={legacyFilterLabelClass}>Cheque No. :</span>
              <input
                value={filters.chequeNo}
                onChange={(e) => setFilters({...filters, chequeNo: e.target.value})}
                className={`${legacyFilterInputClass} w-24`}
              />
            </div>
          </div>

          <div className="flex justify-end px-3 pb-2">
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
                    <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">Package Details</th>
                    <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">Booking Price</th>
                    <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">Date</th>
                    <th className="border border-[#c99] px-3 py-2 text-left text-xs font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loadStatus !== "ready" || filteredBookings.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="border border-[#c99] px-4 py-8 text-center text-muted-foreground">
                        {loadStatus === "loading" && "Loading bookings with due amount…"}
                        {loadStatus === "ready" && "No bookings with due amount found"}
                        {loadStatus === "error" && (
                          <>
                            Couldn’t load bookings with due amount.{" "}
                            <button type="button" className="underline" onClick={fetchBookingsWithDue}>Try again</button>
                          </>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredBookings.map((booking, index) => (
                      <tr key={booking.id} style={{ backgroundColor: "#F5E6E0" }}>
                        <td className="border border-[#c99] px-3 py-2 text-xs align-top">{index + 1}</td>
                        <td className="border border-[#c99] px-3 py-2 text-xs align-top">
                          <div className="capitalize">{booking.booking_type}</div>
                          <div className="text-muted-foreground">
                            {booking.agents?.name || "Direct"}
                          </div>
                        </td>
                        <td className="border border-[#c99] px-3 py-2 text-xs align-top">
                          {(() => {
                            const creator = users.find((u) => u.id === booking.created_by);
                            return creator?.username || `${creator?.first_name || ""} ${creator?.last_name || ""}`.trim() || "-";
                          })()}
                        </td>
                        <td className="border border-[#c99] px-3 py-2 text-xs align-top">
                          <div className="font-medium">{booking.customer_name || "-"}</div>
                          <div className="text-muted-foreground">Contact No.: {booking.contact_no || "-"}</div>
                        </td>
                        <td className="border border-[#c99] px-3 py-2 text-xs align-top">
                          <div className="space-y-0.5">
                            {booking.hotel_info && (
                              <>
                                <div><strong>Hotel :</strong> {booking.hotel_info.hotel_name || "-"}</div>
                                <div><strong>Room :</strong> {booking.hotel_info.room_type || "-"}</div>
                                {booking.hotel_info.number_of_rooms && <div>{booking.hotel_info.number_of_rooms} rooms {booking.hotel_info.notes || ""}</div>}
                              </>
                            )}
                            {!booking.hotel_info && booking.include_booking && <div>✓ Hotel Booking</div>}
                            {booking.include_delhi_manali && <div>✓ Delhi-Manali</div>}
                            {booking.include_manali_delhi && <div>✓ Manali-Delhi</div>}
                            {booking.include_safari && <div>✓ Safari</div>}
                            {booking.include_another_hotel && <div>✓ Another Hotel</div>}
                            {booking.include_additional_vehicle && <div>✓ Add. Vehicle</div>}
                          </div>
                        </td>
                        <td className="border border-[#c99] px-3 py-2 text-xs align-top">
                          <div className="space-y-0.5">
                            <div><strong>Booking Price:</strong> Rs. {booking.total_amount?.toLocaleString("en-IN") || 0}/-</div>
                            <div><strong>Total Received Payment:</strong> Rs. {booking.paid_amount?.toLocaleString("en-IN") || 0}/-</div>
                            <div className="text-destructive"><strong>Due Payment:</strong> Rs. {booking.due_amount?.toLocaleString("en-IN") || 0}/-</div>
                          </div>
                        </td>
                        <td className="border border-[#c99] px-3 py-2 text-xs align-top">
                          <div className="space-y-0.5">
                            <div><strong>Date:</strong> {booking.created_at ? new Date(booking.created_at).toLocaleDateString("en-GB") : "-"}</div>
                            <div><strong>Booking From:</strong> {booking.check_in_date ? new Date(booking.check_in_date).toLocaleDateString("en-GB") : "-"}</div>
                            <div><strong>Booking to:</strong> {booking.check_out_date ? new Date(booking.check_out_date).toLocaleDateString("en-GB") : "-"}</div>
                          </div>
                        </td>
                        <td className="border border-[#c99] px-3 py-2 align-top">
                          <div className="flex flex-col gap-0.5">
                            <Button 
                              size="sm" 
                              variant="link" 
                              className="h-auto p-0 text-[11px] text-primary justify-start"
                              onClick={() => handleViewDetails(booking)}
                            >
                              View Details
                            </Button>
                            <Button 
                              size="sm" 
                              variant="link" 
                              className="h-auto p-0 text-[11px] text-primary justify-start"
                              onClick={() => window.print()}
                            >
                              Print Booking
                            </Button>
                            <Button 
                              size="sm" 
                              variant="link" 
                              className="h-auto p-0 text-[11px] text-primary justify-start"
                              onClick={() => navigate(`/bookings?edit=${booking.id}`)}
                            >
                              Edit Booking
                            </Button>
                            <Button 
                              size="sm" 
                              variant="link" 
                              className="h-auto p-0 text-[11px] text-primary justify-start"
                              onClick={() => paymentDialog.handleAddPayment(booking)}
                            >
                              Add Payment
                            </Button>
                            <Button 
                              size="sm" 
                              variant="link" 
                              className="h-auto p-0 text-[11px] text-primary justify-start"
                              onClick={() => paymentDialog.handleViewPayment(booking)}
                            >
                              View Payment
                            </Button>
                            <Button 
                              size="sm" 
                              variant="link" 
                              className="h-auto p-0 text-[11px] text-primary justify-start"
                              onClick={() => navigate(`/refunds?booking_id=${booking.id}`)}
                            >
                              Refund Payment
                            </Button>
                            <Button 
                              size="sm" 
                              variant="link" 
                              className="h-auto p-0 text-[11px] text-primary justify-start"
                              onClick={() => navigate(`/refunds?booking_id=${booking.id}&view=true`)}
                            >
                              View Refund Payment
                            </Button>
                            <Button 
                              size="sm" 
                              variant="link" 
                              className="h-auto p-0 text-[11px] text-primary justify-start"
                              onClick={() => toast.info("Cancel booking feature coming soon")}
                            >
                              Cancel
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {loadStatus === "ready" && (
              <div className="flex justify-end gap-6 p-4 border-t" style={{ backgroundColor: "#FDE1E1", borderColor: "#FFC1C1" }}>
                <div className="text-xs">
                  <span className="font-semibold">Total Booking Price:</span> ₹{totalAmount.toLocaleString("en-IN")}
                </div>
                <div className="text-xs">
                  <span className="font-semibold">Total Received Payment:</span> ₹{totalPaid.toLocaleString("en-IN")}
                </div>
                <div className="text-xs text-destructive">
                  <span className="font-semibold">Total Due Payment:</span> ₹{totalDue.toLocaleString("en-IN")}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* View Details Dialog */}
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
                        <tr><td className="pr-4 py-0.5">Reference :</td><td className="py-0.5">{selectedBooking.reference || selectedBooking.notes || "-"}</td></tr>
                        <tr><td className="pr-4 py-0.5">Email-Id :</td><td className="py-0.5">{selectedBooking.email || "-"}</td></tr>
                        <tr><td className="pr-4 py-0.5">Customer Name :</td><td className="py-0.5">{selectedBooking.customer_name || "-"}</td></tr>
                        <tr><td className="pr-4 py-0.5">Contact No :</td><td className="py-0.5">{selectedBooking.contact_no || "-"}</td></tr>
                        <tr><td className="pr-4 py-0.5">No. of People :</td><td className="py-0.5">{selectedBooking.adults || 0} Adult {selectedBooking.children || 0} Children</td></tr>
                        <tr><td className="pr-4 py-0.5">Booking From :</td><td className="py-0.5">{selectedBooking.check_in_date ? new Date(selectedBooking.check_in_date).toLocaleDateString("en-GB") : "-"}</td></tr>
                        <tr><td className="pr-4 py-0.5">Booking To :</td><td className="py-0.5">{selectedBooking.check_out_date ? new Date(selectedBooking.check_out_date).toLocaleDateString("en-GB") : "-"}</td></tr>
                        
                        {/* Safari Section */}
                        {viewDetailSafariInfo.length > 0 && viewDetailSafariInfo.map((safari, idx) => (
                          <React.Fragment key={`safari-${idx}`}>
                            <tr><td colSpan={2} className="font-bold pt-3 pb-1">Safari :</td></tr>
                            <tr><td className="pr-4 py-0.5">Transporter :</td><td className="py-0.5">{safari.transporter}</td></tr>
                            <tr><td className="pr-4 py-0.5">Safari Booking Date :</td><td className="py-0.5">{safari.createdAt ? new Date(safari.createdAt).toLocaleDateString("en-GB") : "-"}</td></tr>
                            <tr><td className="pr-4 py-0.5">Safari Date :</td><td className="py-0.5">{safari.safariDate ? new Date(safari.safariDate).toLocaleDateString("en-GB") : "-"}</td></tr>
                            <tr><td className="pr-4 py-0.5">No of Safari :</td><td className="py-0.5">{safari.numberOfPersons}</td></tr>
                            <tr><td className="pr-4 py-0.5">Safari Booking Price :</td><td className="py-0.5">Rs. {(safari.ratePerPerson || 0).toLocaleString('en-IN')}/-</td></tr>
                            <tr><td className="pr-4 py-0.5">Safari Selling Price :</td><td className="py-0.5">Rs. {(safari.totalAmount || 0).toLocaleString('en-IN')}/-</td></tr>
                          </React.Fragment>
                        ))}
                        
                        {/* Delhi-Manali Volvo Section */}
                        {viewDetailVolvoDMInfo.length > 0 && viewDetailVolvoDMInfo.map((volvo, idx) => (
                          <React.Fragment key={`dm-${idx}`}>
                            <tr><td colSpan={2} className="font-bold pt-3 pb-1">Delhi - Manali :</td></tr>
                            <tr><td className="pr-4 py-0.5">No. of Tickets :</td><td className="py-0.5">{volvo.numberOfSeats}</td></tr>
                            <tr><td className="pr-4 py-0.5">Ticket No. :</td><td className="py-0.5">{volvo.ticketNumber}</td></tr>
                            <tr><td className="pr-4 py-0.5">Seat No. :</td><td className="py-0.5">{volvo.seatNumbers}</td></tr>
                            <tr><td className="pr-4 py-0.5">Transporter :</td><td className="py-0.5">{volvo.transporter}</td></tr>
                            <tr><td className="pr-4 py-0.5">Volvo Booking Date :</td><td className="py-0.5">{volvo.createdAt ? new Date(volvo.createdAt).toLocaleDateString("en-GB") : "-"}</td></tr>
                            <tr><td className="pr-4 py-0.5">Volvo Journey Date :</td><td className="py-0.5">{volvo.travelDate ? new Date(volvo.travelDate).toLocaleDateString("en-GB") : "-"}</td></tr>
                            <tr><td className="pr-4 py-0.5">Volvo Booking Price :</td><td className="py-0.5">Rs. {(volvo.ratePerSeat || 0).toLocaleString('en-IN')}/-</td></tr>
                            <tr><td className="pr-4 py-0.5">Volvo Selling Price :</td><td className="py-0.5">Rs. {(volvo.totalAmount || 0).toLocaleString('en-IN')}/-</td></tr>
                          </React.Fragment>
                        ))}
                        
                        {/* Manali-Delhi Volvo Section */}
                        {viewDetailVolvoMDInfo.length > 0 && viewDetailVolvoMDInfo.map((volvo, idx) => (
                          <React.Fragment key={`md-${idx}`}>
                            <tr><td colSpan={2} className="font-bold pt-3 pb-1">Manali - Delhi :</td></tr>
                            <tr><td className="pr-4 py-0.5">No. of Tickets :</td><td className="py-0.5">{volvo.numberOfSeats}</td></tr>
                            <tr><td className="pr-4 py-0.5">Ticket No. :</td><td className="py-0.5">{volvo.ticketNumber}</td></tr>
                            <tr><td className="pr-4 py-0.5">Seat No. :</td><td className="py-0.5">{volvo.seatNumbers}</td></tr>
                            <tr><td className="pr-4 py-0.5">Transporter :</td><td className="py-0.5">{volvo.transporter}</td></tr>
                            <tr><td className="pr-4 py-0.5">Volvo Booking Date :</td><td className="py-0.5">{volvo.createdAt ? new Date(volvo.createdAt).toLocaleDateString("en-GB") : "-"}</td></tr>
                            <tr><td className="pr-4 py-0.5">Volvo Journey Date :</td><td className="py-0.5">{volvo.travelDate ? new Date(volvo.travelDate).toLocaleDateString("en-GB") : "-"}</td></tr>
                            <tr><td className="pr-4 py-0.5">Volvo Booking Price :</td><td className="py-0.5">Rs. {(volvo.ratePerSeat || 0).toLocaleString('en-IN')}/-</td></tr>
                            <tr><td className="pr-4 py-0.5">Volvo Selling Price :</td><td className="py-0.5">Rs. {(volvo.totalAmount || 0).toLocaleString('en-IN')}/-</td></tr>
                          </React.Fragment>
                        ))}
                        
                        {/* Another Vehicle Section */}
                        {viewDetailVehicleInfo.length > 0 && viewDetailVehicleInfo.map((vehicle, idx) => (
                          <React.Fragment key={`vehicle-${idx}`}>
                            <tr><td colSpan={2} className="font-bold pt-3 pb-1">Another Vehicle :</td></tr>
                            <tr><td className="pr-4 py-0.5">Vehicle Details :</td><td className="py-0.5">{vehicle.vehicleType}</td></tr>
                            <tr><td className="pr-4 py-0.5">Vehicle Selling Price :</td><td className="py-0.5">Rs. {(vehicle.totalAmount || 0).toLocaleString('en-IN')}/-</td></tr>
                            <tr><td className="pr-4 py-0.5">Vehicle Booking Price :</td><td className="py-0.5">Rs. {(vehicle.rate || 0).toLocaleString('en-IN')}/-</td></tr>
                            <tr><td className="pr-4 py-0.5">Transporter :</td><td className="py-0.5">{vehicle.transporter}</td></tr>
                            <tr><td className="pr-4 py-0.5">Vehicle Booking Date :</td><td className="py-0.5">{vehicle.createdAt ? new Date(vehicle.createdAt).toLocaleDateString("en-GB") : "-"}</td></tr>
                            <tr><td className="pr-4 py-0.5">Vehicle Journey Date :</td><td className="py-0.5">{vehicle.pickupDate ? new Date(vehicle.pickupDate).toLocaleDateString("en-GB") : "-"}</td></tr>
                          </React.Fragment>
                        ))}
                        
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
                          </React.Fragment>
                        ))}
                        
                        {/* Another Hotel Section */}
                        {viewDetailAnotherHotelInfo.length > 0 && viewDetailAnotherHotelInfo.map((hotel, idx) => (
                          <React.Fragment key={`another-hotel-${idx}`}>
                            <tr><td colSpan={2} className="font-bold pt-3 pb-1">Another Hotel :</td></tr>
                            <tr><td className="pr-4 py-0.5">Another Hotel Name :</td><td className="py-0.5">{hotel.hotelName}</td></tr>
                            <tr><td className="pr-4 py-0.5">Number of Rooms :</td><td className="py-0.5">{hotel.numberOfRooms}</td></tr>
                            <tr><td className="pr-4 py-0.5">Room Type :</td><td className="py-0.5">{hotel.roomName}</td></tr>
                            <tr><td className="pr-4 py-0.5">Hotel Booking Date :</td><td className="py-0.5">{hotel.createdAt ? new Date(hotel.createdAt).toLocaleDateString("en-GB") : "-"}</td></tr>
                            <tr><td className="pr-4 py-0.5">Hotel Check In :</td><td className="py-0.5">{hotel.checkIn ? new Date(hotel.checkIn).toLocaleDateString("en-GB") : "-"}</td></tr>
                            <tr><td className="pr-4 py-0.5">Hotel Check Out :</td><td className="py-0.5">{hotel.checkOut ? new Date(hotel.checkOut).toLocaleDateString("en-GB") : "-"}</td></tr>
                            <tr><td className="pr-4 py-0.5">Room Booking Price :</td><td className="py-0.5">Rs. {(hotel.roomRate || 0).toLocaleString('en-IN')}/-</td></tr>
                            <tr><td className="pr-4 py-0.5">Room Selling Price :</td><td className="py-0.5">Rs. {(hotel.totalAmount || 0).toLocaleString('en-IN')}/-</td></tr>
                          </React.Fragment>
                        ))}
                        
                        <tr><td className="pr-4 py-0.5 pt-3">Date :</td><td className="py-0.5 pt-3">{selectedBooking.created_at ? new Date(selectedBooking.created_at).toLocaleDateString("en-GB") : "-"}</td></tr>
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

        <PaymentDialogs
          showViewPaymentDialog={paymentDialog.showViewPaymentDialog}
          setShowViewPaymentDialog={paymentDialog.setShowViewPaymentDialog}
          showPaymentDialog={paymentDialog.showPaymentDialog}
          setShowPaymentDialog={paymentDialog.setShowPaymentDialog}
          selectedBooking={paymentDialog.selectedBooking} paymentTypeOptions={paymentDialog.paymentTypeOptions}
          bookingPayments={paymentDialog.bookingPayments}
          paymentAmount={paymentDialog.paymentAmount}
          setPaymentAmount={paymentDialog.setPaymentAmount}
          paymentMode={paymentDialog.paymentMode}
          setPaymentMode={paymentDialog.setPaymentMode}
          paymentReference={paymentDialog.paymentReference}
          setPaymentReference={paymentDialog.setPaymentReference}
        paymentCityId={paymentDialog.paymentCityId}
        setPaymentCityId={paymentDialog.setPaymentCityId}
        cities={paymentDialog.cities}
          isSubmittingPayment={paymentDialog.isSubmittingPayment}
          onSubmitPayment={paymentDialog.submitPayment}
        />
      </main>
    </div>
  );
}
