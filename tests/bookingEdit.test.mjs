import test from "node:test";
import assert from "node:assert/strict";
import { parseHotelNotes, serializeHotelNotes, parseVolvoDetails, serializeVolvoDetails, withVolvoDetails } from "../src/utils/bookingNotes.ts";
import { serviceConfirmationText, guestConfirmationText, whatsappPhone } from "../src/utils/guestConfirmation.ts";
import { findSavedVolvoLegs, getSavedSafariJourneyDate, missingBookingServiceDate } from "../src/utils/bookingServiceDates.ts";

test("repeated edits clean the reported Room No duplication without growing either field", () => {
  let notes = "AP + extra bed | | Room No: Sdlx | Room No: Sdlx | Room No: Sdlx";
  for (let edit = 0; edit < 100; edit++) {
    const form = parseHotelNotes(notes);
    assert.equal(form.roomNumber, "Sdlx");
    assert.equal(form.customPackage, "AP + extra bed");
    notes = serializeHotelNotes(form.packageType, form.selectedPackage, form.customPackage, form.roomNumber);
    assert.equal(notes, "AP + extra bed | Room No: Sdlx");
  }
});

test("selected packages, multiple rooms, and clearing fields round trip", () => {
  assert.deepEqual(parseHotelNotes("Package: MAP | Room No: 101, 102"), {
    packageType: "select", selectedPackage: "MAP", customPackage: "", packageText: "MAP", roomNumber: "101, 102",
  });
  assert.equal(serializeHotelNotes("select", "MAP", "", "Sdlx | | Room No: Sdlx"), "Package: MAP | Room No: Sdlx");
  assert.equal(serializeHotelNotes("custom", "", "Welcome\nDinner | sightseeing", ""), "Welcome\nDinner | sightseeing");
  assert.equal(serializeHotelNotes("select", "", "", ""), null);
});

test("both Volvo directions retain transporter, date, comma-separated tickets and seats through edits", () => {
  for (const route of ["delhi_manali", "manali_delhi"]) {
    let row = { route, notes: serializeVolvoDetails("3, 4", "21,22,23", "transporter-1", "2026-11-18") };
    for (let edit = 0; edit < 100; edit++) {
      const form = parseVolvoDetails(row);
      assert.deepEqual(form, { transporterId: "transporter-1", bookingDate: "2026-11-18", ticketNumber: "3, 4", seatNumbers: "21,22,23" });
      row = { route, notes: serializeVolvoDetails(form.ticketNumber, form.seatNumbers, form.transporterId, form.bookingDate) };
    }
    assert.equal(withVolvoDetails(row).transporter_id, "transporter-1");
  }
});

test("legacy Volvo notes and optional structured fields remain readable", () => {
  assert.equal(parseVolvoDetails({ notes: "Ticket No: 3, Seat No: 21,22,23" }).seatNumbers, "21,22,23");
  assert.equal(parseVolvoDetails({ transporter_id: "saved-id", notes: "Ticket No: 3, Seat No: 21" }).transporterId, "saved-id");
  assert.equal(parseVolvoDetails(null).transporterId, "");
  assert.equal(parseVolvoDetails({ notes: serializeVolvoDetails("3", "21", "", "") }).transporterId, "");
});

test("editing loads actual Volvo legs, including legacy route labels", () => {
  assert.deepEqual(findSavedVolvoLegs([]), { delhiManali: undefined, manaliDelhi: undefined });
  const outbound = { route: "Delhi to Manali", travel_date: "2026-12-28" };
  const inbound = { route: "manali_delhi", travel_date: "2026-12-30" };
  assert.deepEqual(findSavedVolvoLegs([inbound, outbound]), { delhiManali: outbound, manaliDelhi: inbound });
});

test("booking saves require a date only for an enabled date-dependent service", () => {
  const hotelOnly = {
    include_delhi_manali: false, dm_journey_date: "",
    include_manali_delhi: false, md_journey_date: "",
    include_safari: false, safari_journey_date: "",
    include_visa: false, visa_journey_date: "",
    include_cruise: false, cruise_journey_date: "",
  };
  assert.equal(missingBookingServiceDate(hotelOnly), undefined);
  for (const [flag, date, label] of [
    ["include_delhi_manali", "dm_journey_date", "Delhi–Manali journey date"],
    ["include_manali_delhi", "md_journey_date", "Manali–Delhi journey date"],
    ["include_safari", "safari_journey_date", "safari journey date"],
    ["include_visa", "visa_journey_date", "visa date"],
    ["include_cruise", "cruise_journey_date", "cruise date"],
  ]) {
    assert.equal(missingBookingServiceDate({ ...hotelOnly, [flag]: true }), label);
    assert.equal(missingBookingServiceDate({ ...hotelOnly, [flag]: true, [date]: "2026-12-28" }), undefined);
  }
  assert.equal(missingBookingServiceDate({ ...hotelOnly, include_safari: true }, true), undefined);
  assert.equal(missingBookingServiceDate({ ...hotelOnly, include_safari: true, include_visa: true }, true), "visa date");
});

test("Safari edits reuse the saved journey date or leave it blank when unknown", () => {
  assert.equal(getSavedSafariJourneyDate("2027-01-03", "02/01/2027"), "2027-01-03");
  assert.equal(getSavedSafariJourneyDate(null, " 02/01/2027 "), "2027-01-02");
  assert.equal(getSavedSafariJourneyDate(null, "31/02/2027"), "");
  assert.equal(getSavedSafariJourneyDate(null, null), "");
});

test("guest confirmation contains both Volvo legs, sightseeing and safari without costs or metadata", () => {
  const text = serviceConfirmationText([
    { route: "delhi_manali", travel_date: "2026-11-15", number_of_seats: 3, rate_per_seat: 1600, notes: serializeVolvoDetails("3", "21,22,23", "t1", "2026-11-18") },
    { route: "manali_delhi", travel_date: "2026-11-18", number_of_seats: 3, notes: "Ticket No: 4, Seat No: 24,25,26" },
  ], [{ vehicle_type: "other", transporter_id: "t1", pickup_date: "2026-11-18", notes: "Manali local sightseeing\nPickup at 9 am", rate: 12500 }],
  [{ safari_date: "2026-11-19", number_of_persons: 1, safari_name: "Safari", notes: "Morning zone\n[Transporter ID: t1]" }], [{ id: "t1", name: "Saved Transporter" }]);
  for (const expected of ["Delhi - Manali", "Manali - Delhi", "15/11/2026", "21,22,23", "24,25,26", "Saved Transporter", "Manali local sightseeing", "Pickup at 9 am", "Morning zone"])
    assert.ok(text.includes(expected), expected);
  assert.doesNotMatch(text, /Transporter ID|Booking Date|1600|12500/);
  const fields = { guestName: "Guest", contactNo: "9876543210", bookingNumber: "BK-test", companyName: "Mukut", contact: "123", serviceDetails: text };
  const shared = guestConfirmationText(fields, false, { total_amount: 1800, paid_amount: 2000 });
  assert.ok(shared.includes(text));
  assert.ok(shared.includes("Due: Rs. -200"));
  assert.doesNotMatch(shared, /Check In|Hotel:|Meal Plan/);
});

test("WhatsApp numbers add India prefix once and preserve international numbers", () => {
  assert.equal(whatsappPhone("98765 43210"), "919876543210");
  assert.equal(whatsappPhone("+91 9876543210"), "919876543210");
  assert.equal(whatsappPhone("001 415 555 1234"), "14155551234");
  assert.equal(whatsappPhone(""), "");
});

test("sightseeing confirmation uses the saved journey date, not the booking date", () => {
  const text = serviceConfirmationText([], [{ pickup_date: "2026-11-13", dropoff_date: "2026-11-16", notes: "Alto for Sightseeing" }], [], []);
  assert.ok(text.includes("Journey Date: 16/11/2026"));
  assert.doesNotMatch(text, /13\/11\/2026|Return Date/);
  const undated = serviceConfirmationText([], [{ pickup_date: "2026-11-13" }], [], []);
  assert.ok(undated.includes("Journey Date: -"));
  assert.doesNotMatch(undated, /13\/11\/2026/);
});
