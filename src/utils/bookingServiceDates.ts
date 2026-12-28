type BookingServiceDates = {
  include_delhi_manali: boolean;
  dm_journey_date: string;
  include_manali_delhi: boolean;
  md_journey_date: string;
  include_safari: boolean;
  safari_journey_date: string;
  include_visa: boolean;
  visa_journey_date: string;
  include_cruise: boolean;
  cruise_journey_date: string;
};

export function missingBookingServiceDate(booking: BookingServiceDates): string | undefined {
  const dates = [
    { enabled: booking.include_delhi_manali, date: booking.dm_journey_date, label: "Delhi–Manali journey date" },
    { enabled: booking.include_manali_delhi, date: booking.md_journey_date, label: "Manali–Delhi journey date" },
    { enabled: booking.include_safari, date: booking.safari_journey_date, label: "safari journey date" },
    { enabled: booking.include_visa, date: booking.visa_journey_date, label: "visa date" },
    { enabled: booking.include_cruise, date: booking.cruise_journey_date, label: "cruise date" },
  ];
  return dates.find(({ enabled, date }) => enabled && !date.trim())?.label;
}

export function findSavedVolvoLegs<T extends { route: string }>(rows: T[]) {
  const normalize = (route: string) => route.toLowerCase().replace(/[-_\s]/g, "");
  return {
    delhiManali: rows.find(({ route }) => ["delhimanali", "delhitomanali"].includes(normalize(route))),
    manaliDelhi: rows.find(({ route }) => ["manalidelhi", "manalitodelhi"].includes(normalize(route))),
  };
}
