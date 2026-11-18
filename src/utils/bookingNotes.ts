// Keep form fields separate from the metadata stored in legacy notes columns.
export function parseHotelNotes(notes: string | null | undefined) {
  const parts = (notes || "").split("|").map(p => p.trim()).filter(Boolean);
  const rooms = [...new Set(parts.filter(p => /^Room No\s*:/i.test(p))
    .map(p => p.replace(/^Room No\s*:\s*/i, "").trim()).filter(Boolean))];
  const packageNote = parts.filter(p => !/^Room No\s*:/i.test(p)).join(" | ");
  const selected = /^Package\s*:/i.test(packageNote);
  return { roomNumber: rooms.join(", "), packageType: selected ? "select" : packageNote ? "custom" : "select",
    selectedPackage: selected ? packageNote.replace(/^Package\s*:\s*/i, "") : "",
    customPackage: selected ? "" : packageNote,
    packageText: packageNote.replace(/^Package\s*:\s*/i, "") };
}

export function serializeHotelNotes(packageType: string, selectedPackage: string, customPackage: string, roomNumber: string) {
  const note = packageType === "select" ? (selectedPackage ? `Package: ${selectedPackage}` : "") : customPackage;
  const clean = parseHotelNotes(note);
  // Older edit forms copied every trailing Room No tag into this field.
  const room = parseHotelNotes(`Room No: ${roomNumber}`).roomNumber;
  return [clean.packageText ? (packageType === "select" ? `Package: ${clean.packageText}` : clean.packageText) : "",
    room ? `Room No: ${room}` : ""].filter(Boolean).join(" | ") || null;
}

type VolvoRow = { notes?: string | null; transporter_id?: string | null; booking_date?: string | null;
  ticket_number?: string | null; seat_numbers?: string | null };

export function parseVolvoDetails(row: VolvoRow | null | undefined) {
  const notes = row?.notes || "";
  const text = notes.replace(/\[(?:Transporter ID|Booking Date):[^\]]*\]/gi, "").trim();
  return {
    transporterId: row?.transporter_id || notes.match(/\[Transporter ID:\s*([^\]]+)\]/i)?.[1]?.trim() || "",
    bookingDate: row?.booking_date || notes.match(/\[Booking Date:\s*([^\]]+)\]/i)?.[1]?.trim() || "",
    ticketNumber: row?.ticket_number || text.match(/Ticket No:\s*([\s\S]*?)(?=,\s*Seat No:|$)/i)?.[1]?.trim() || "",
    seatNumbers: row?.seat_numbers || text.match(/Seat No:\s*([\s\S]*)/i)?.[1]?.trim() || "",
  };
}

// volvo_bookings has no transporter column in the repository schema. Store its
// identity in notes, as safari_bookings already does, without changing live data.
export function serializeVolvoDetails(ticket: string, seats: string, transporterId: string, bookingDate: string) {
  return [`Ticket No: ${ticket.trim()}, Seat No: ${seats.trim()}`,
    transporterId ? `[Transporter ID: ${transporterId}]` : "",
    bookingDate ? `[Booking Date: ${bookingDate}]` : ""].filter(Boolean).join(" ");
}

export function withVolvoDetails<T extends VolvoRow>(row: T) {
  const details = parseVolvoDetails(row);
  return { ...row, transporter_id: details.transporterId, booking_date: details.bookingDate,
    ticket_number: details.ticketNumber, seat_numbers: details.seatNumbers };
}
