/**
 * Third luvo-core task, for Luvo Rental: a customer's message (app, mail, form) becomes a checked booking request.
 *
 * The model only reads the message. Code reads the dates it can read itself, checks the address area, the dates and
 * the stock, and lists what is still missing, so the answer to the customer never rests on a guess.
 */
import { z } from "zod";
import { addDays, datesAt, durationIn, weekday } from "../dates";
import type { Problem, ReliableTask } from "../reliable";

export interface Booking { from: string; to: string }
export interface BookingInput {
  message: string;
  /** YYYY-MM-DD; the day the message came in. */
  today: string;
  /** How many cabin suitcases there are in total. */
  stock: number;
  bookings: Booking[];
  /** Postcode numbers delivered to, inclusive, e.g. Amsterdam 1011–1109. */
  area: { from: number; to: number };
}

export const RequestSchema = z.object({
  name: z.string().max(80).nullable(),
  departDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u).nullable(),
  returnDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u).nullable(),
  postcode: z.string().max(10).nullable(),
  suitcases: z.number().int().min(1).max(20).default(1),
  size: z.enum(["cabin", "medium", "large"]).nullable(),
});
export type BookingRequest = z.infer<typeof RequestSchema>;

export const readPrompt = (today: string) => `You read a customer's message to a suitcase rental and copy what it says into JSON.
Today is ${today} (${weekday(today)}). Copy, never guess:
- name: the customer's first name if they give it, else null.
- departDate / returnDate: YYYY-MM-DD. Work out "next Friday" or "for a week" from today. null if not said.
- postcode: the Dutch postcode if given (e.g. 1017 AB), else null.
- suitcases: how many suitcases (default 1).
- size: cabin (hand luggage, 55 cm), medium or large, or null if not said.
Return only the JSON.`;

export function postcodeIn(text: string): string | null {
  const m = /\b([1-9]\d{3})\s?([a-z]{2})\b/iu.exec(text);
  return m ? `${m[1]} ${m[2]!.toUpperCase()}` : null;
}

export const bookingTask: ReliableTask<BookingRequest, BookingInput> = {
  parse(raw) {
    const r = RequestSchema.safeParse(raw);
    return r.success ? { ok: true, spec: r.data } : { ok: false, problems: r.error.issues.slice(0, 8).map((i) => ({ code: "structure", message: `${i.path.join(".")}: ${i.message}` })) };
  },
  // What the message states plainly wins over the model's reading.
  align(spec, input) {
    const fixes: string[] = [];
    const s = { ...spec };
    const pc = postcodeIn(input.message);
    if (pc && s.postcode?.replace(/\s/gu, "").toUpperCase() !== pc.replace(" ", "")) { s.postcode = pc; fixes.push("postcode"); }
    if (!pc && s.postcode) { s.postcode = null; fixes.push("postcode:not_in_message"); }
    const at = datesAt(input.message, input.today);
    const dates = at.map((d) => d.date);
    const days = durationIn(input.message);
    const set = (k: "departDate" | "returnDate", v: string | null, why: string = k) => { if (s[k] !== v) { s[k] = v; fixes.push(why); } };
    if (dates.length >= 2) {
      // Earliest is departure, latest is return, whatever order the message names them in.
      const sorted = [...dates].sort();
      set("departDate", sorted[0]!);
      if (sorted[sorted.length - 1]! > sorted[0]!) set("returnDate", sorted[sorted.length - 1]!);
    } else if (dates.length === 1 && /(terug|back|return|retour|t\/m|tot)\W*(\w+\W+){0,3}$/iu.test(input.message.slice(0, at[0]!.at))) {
      // The one written date is the return ("terug op 30 januari"): keep the model's departure, if it is earlier.
      set("returnDate", dates[0]!);
      if (s.departDate && s.departDate >= dates[0]!) set("departDate", days ? addDays(dates[0]!, -days) : null, "departDate:not_in_message");
    } else if (dates.length === 1) {
      set("departDate", dates[0]!);
      // One written date: the return follows from a written duration, or it is not known yet.
      set("returnDate", days ? addDays(dates[0]!, days) : null, days ? "returnDate:duration" : "returnDate:not_in_message");
    } else if (days && s.departDate) {
      set("returnDate", addDays(s.departDate, days), "returnDate:duration");
    }
    return { spec: s, fixes };
  },
  checks: [
    (s): Problem[] => (s.departDate && s.returnDate && s.returnDate < s.departDate
      ? [{ code: "return_before_depart", message: `returnDate ${s.returnDate} is before departDate ${s.departDate}. Read both dates again.` }]
      : []),
  ],
  missing(s) {
    const m: string[] = [];
    if (!s.departDate) m.push("departDate");
    if (!s.returnDate) m.push("returnDate");
    if (!s.postcode) m.push("postcode");
    return m;
  },
};

export type Decision =
  | { kind: "ask"; missing: string[] }
  | { kind: "decline"; reason: "outside_area" | "in_past" | "fully_booked" | "size_on_request" }
  | { kind: "accept"; from: string; to: string; suitcases: number; price: number };

/** Code decides, from the checked request: never the model. */
export function decide(r: BookingRequest, input: BookingInput, missing: string[], pricePerTrip = 19): Decision {
  if (r.postcode) {
    const n = Number(r.postcode.slice(0, 4));
    if (n < input.area.from || n > input.area.to) return { kind: "decline", reason: "outside_area" };
  }
  if (r.departDate && r.departDate <= input.today) return { kind: "decline", reason: "in_past" };
  if (missing.length) return { kind: "ask", missing };
  if (r.size && r.size !== "cabin") return { kind: "decline", reason: "size_on_request" };
  const from = r.departDate!, to = r.returnDate!;
  const overlapping = input.bookings.filter((b) => b.from <= to && b.to >= from).length;
  if (overlapping + r.suitcases > input.stock) return { kind: "decline", reason: "fully_booked" };
  return { kind: "accept", from, to, suitcases: r.suitcases, price: pricePerTrip * r.suitcases };
}

export const decisionKey = (d: Decision): string =>
  d.kind === "ask" ? `ask:${[...d.missing].sort().join(",")}` : d.kind === "decline" ? `decline:${d.reason}` : `accept:${d.from}..${d.to}x${d.suitcases}`;

const nlDate = (iso: string) => {
  const months = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
  return `${Number(iso.slice(8, 10))} ${months[Number(iso.slice(5, 7)) - 1]}`;
};
const ASK: Record<string, string> = { departDate: "op welke dag je vertrekt", returnDate: "wanneer je terug bent", postcode: "je postcode" };

/** The answer to the customer, written by code from the decision: nothing in it comes from the model's own words. */
export function replyText(d: Decision, name: string | null): string {
  const hi = name ? `Hoi ${name}` : "Hoi";
  switch (d.kind) {
    case "accept":
      return `${hi}, goed nieuws: er ${d.suitcases === 1 ? "is een cabinekoffer" : `zijn ${d.suitcases} cabinekoffers`} vrij van ${nlDate(d.from)} t/m ${nlDate(d.to)}. Je betaalt €${d.price} voor de hele reis, inclusief bezorgen, ophalen en schoonmaak. Zal ik ${d.suitcases === 1 ? "hem" : "ze"} voor je vastzetten?`;
    case "ask": {
      const items = d.missing.map((m) => ASK[m] ?? m);
      const list = items.length > 1 ? `${items.slice(0, -1).join(", ")} en ${items[items.length - 1]}` : items[0];
      return `${hi}, leuk dat je een koffer wilt huren! Kun je me nog laten weten ${list}? Dan kijk ik meteen of er een vrij is.`;
    }
    case "decline":
      return {
        outside_area: `${hi}, dank je voor je bericht! We bezorgen op dit moment alleen in Amsterdam, dus op jouw adres lukt het helaas nog niet.`,
        in_past: `${hi}, dank je voor je bericht! Die datum kunnen we helaas niet meer halen. Past een latere datum?`,
        fully_booked: `${hi}, dank je voor je bericht! In die periode zijn al onze koffers al verhuurd. Past een andere datum?`,
        size_on_request: `${hi}, dank je voor je bericht! Grotere koffers hebben we op aanvraag. Ik zoek het voor je uit en laat het je zo snel mogelijk weten.`,
      }[d.reason];
  }
}

/** The words of the message that the dates and postcode were taken from, for showing next to the decision. */
export function messageEvidence(message: string, today: string): string[] {
  const out = datesAt(message, today).map((d) => d.text.trim());
  const m = /\b([1-9]\d{3})\s?([a-z]{2})\b/iu.exec(message);
  if (m) out.push(m[0]);
  const days = /(\d{1,2}|een|twee|drie|vier|vijf|zes|zeven|acht|negen|tien|elf|twaalf|veertien|a|one|two|three|four|five|six|seven|eight|nine|ten)\s*(dagen|dag|days|day|nachten|nacht|nights|night|weken|week|weeks)\b/iu.exec(message);
  if (days) out.push(days[0]);
  return out;
}
