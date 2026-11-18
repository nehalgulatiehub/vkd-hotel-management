import { parseVolvoDetails } from "./bookingNotes.ts";

type Service = { notes?: string | null; [key: string]: unknown };
const date = (value: unknown) => {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : String(value || "-");
};
const cleanNotes = (value: unknown) => String(value || "").replace(/\[Transporter ID:[^\]]*\]/gi, "").trim();

export function serviceConfirmationText(volvos: Service[], vehicles: Service[], safaris: Service[], transporters: { id: string; name: string }[]) {
  const name = (id: unknown) => transporters.find(t => t.id === id)?.name || "-";
  const blocks: string[] = [];
  for (const row of volvos) {
    const details = parseVolvoDetails(row);
    blocks.push([
      `Volvo: ${row.route === "delhi_manali" ? "Delhi - Manali" : "Manali - Delhi"}`,
      `Journey Date: ${date(row.travel_date)}`, `Tickets: ${row.number_of_seats ?? "-"}`,
      `Ticket No: ${details.ticketNumber || "-"}`, `Seat No: ${details.seatNumbers || "-"}`,
      `Transporter: ${name(details.transporterId)}`,
    ].join("\n"));
  }
  for (const row of vehicles) blocks.push([
    "Vehicle / Sightseeing", `Vehicle: ${row.vehicle_type || "-"}`,
    row.vehicle_number ? `Vehicle No: ${row.vehicle_number}` : "",
    // The booking form stores Booking Date in pickup_date and Journey Date
    // in dropoff_date. Do not send the booking date as the guest's travel date.
    `Transporter: ${name(row.transporter_id)}`, `Journey Date: ${date(row.dropoff_date)}`,
    row.from_location ? `From: ${row.from_location}` : "", row.to_location ? `To: ${row.to_location}` : "",
    cleanNotes(row.notes) ? `Details: ${cleanNotes(row.notes)}` : "",
  ].filter(Boolean).join("\n"));
  for (const row of safaris) {
    const transporterId = row.transporter_id || String(row.notes || "").match(/\[Transporter ID:\s*([^\]]+)\]/)?.[1]?.trim();
    const transporterName = name(transporterId);
    blocks.push([
      "Safari", `Journey Date: ${date(row.safari_date)}`, `No. of Safari: ${row.number_of_persons ?? "-"}`,
      `Transporter: ${transporterName === "-" ? row.safari_name || "-" : transporterName}`,
      cleanNotes(row.notes) ? `Details: ${cleanNotes(row.notes)}` : "",
    ].filter(Boolean).join("\n"));
  }
  return blocks.join("\n\n");
}

export function guestConfirmationText(fields: Record<string, string>, hasHotel: boolean, amounts: { total_amount?: number; paid_amount?: number }) {
  const total = Number(amounts.total_amount) || 0, paid = Number(amounts.paid_amount) || 0;
  return ["Booking Confirmation Voucher", `Dear ${fields.guestName || "Guest"},`,
    `Booking No: ${fields.bookingNumber}`, `Guest: ${fields.guestName}`, `Contact No: ${fields.contactNo}`,
    hasHotel ? [`Hotel: ${fields.hotelNames || fields.companyName}`, `Check In: ${fields.checkIn}`,
      `Check Out: ${fields.checkOut}`, `Rooms: ${fields.numberOfRooms}`, `Room Type: ${fields.roomType}`,
      `Persons: ${fields.persons} Adults, ${fields.kids} Kids`, `Meal Plan: ${fields.mealPlan}`].join("\n") : "",
    fields.serviceDetails, `Total Amount: Rs. ${total}\nPaid: Rs. ${paid}\nDue: Rs. ${Math.round((total - paid) * 100) / 100}`,
    `Thank you for choosing ${fields.companyName}!\nContact: ${fields.contact}`].filter(Boolean).join("\n\n");
}

export function whatsappPhone(contact: string) {
  const digits = contact.replace(/\D/g, "").replace(/^00/, "");
  return digits.length === 10 ? `91${digits}` : digits;
}
