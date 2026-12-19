/** Invented customer messages for measuring the booking task (no real customers). Today is Saturday 19 Dec 2026. */
import type { BookingInput } from "./task";

export interface BookingSample { name: string; input: BookingInput; expected: string }

const base = {
  today: "2026-12-19",
  stock: 3,
  bookings: [1, 2, 3].map(() => ({ from: "2027-01-02", to: "2027-01-09" })),
  area: { from: 1011, to: 1109 },
};
const s = (name: string, message: string, expected: string): BookingSample => ({ name, input: { ...base, message }, expected });

export const BOOKING_SAMPLES: BookingSample[] = [
  s("fully-booked", "Hoi! Ik ben Sanne, ik vlieg 3 januari naar Lissabon en ben 10 januari terug. Postcode 1052 KT. Kan ik een cabinekoffer huren?", "decline:fully_booked"),
  s("plain", "Hey, ik wil graag een koffer huren van 14 januari tot 21 januari. Ik woon op 1075 AA.", "accept:2027-01-14..2027-01-21x1"),
  s("no-postcode", "Hallo, kan ik volgende week vrijdag een koffer krijgen? Ik ben een week weg.", "ask:postcode"),
  s("outside-area", "Goedemiddag, wij gaan 8-2 tot 15-2 skiën, 2 koffers graag. Adres 2011 AB Haarlem.", "decline:outside_area"),
  s("tomorrow", "Hoi, morgen vertrek ik al, lukt dat nog? Terug op 28 december. 1018 VN", "accept:2026-12-20..2026-12-28x1"),
  s("large", "Kan ik een grote koffer huren van 5 maart tot 12 maart? Postcode 1091 GH", "decline:size_on_request"),
  s("english", "Hi! I'm Tom, I'd like to rent a carry-on from Feb 1 to Feb 6, I live at 1017 CT.", "accept:2027-02-01..2027-02-06x1"),
  s("just-asking", "Ik wil een koffer huren voor mijn reis naar Bali, hoe werkt het?", "ask:departDate,postcode,returnDate"),
  s("two-cases", "Graag 2 cabinekoffers van 12 januari t/m 16 januari, 1103 AB", "accept:2027-01-12..2027-01-16x2"),
  s("weekday-and-date", "Wij vertrekken zaterdag 27 december en komen 2 januari terug. 1056 XY", "decline:fully_booked"),
  s("return-first", "Hoi ik ben terug op 30 januari, vertrek 24 januari. postcode 1012ab", "accept:2027-01-24..2027-01-30x1"),
];
