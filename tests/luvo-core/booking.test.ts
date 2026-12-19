import { describe, expect, it } from "vitest";
import { runReliable } from "@/luvo-core";
import { bookingTask, decide, decisionKey, postcodeIn, replyText } from "@/luvo-core/booking/task";
import { datesIn } from "@/luvo-core/dates";
import { BOOKING_SAMPLES } from "@/luvo-core/booking/samples";

const sample = (name: string) => BOOKING_SAMPLES.find((s) => s.name === name)!;
const run = async (name: string, read: unknown) => {
  const s = sample(name);
  const r = await runReliable(bookingTask, async () => read, s.input);
  if (!r.ok) throw new Error(r.reason);
  return { r, key: decisionKey(decide(r.spec, s.input, r.missing)) };
};

describe("booking: reading what the message states", () => {
  it("reads Dutch dates, weekdays and postcodes", () => {
    expect(datesIn("van 14 januari tot 21 januari", "2026-12-19")).toEqual(["2027-01-14", "2027-01-21"]);
    expect(datesIn("8-2 tot 15-2", "2026-12-19")).toEqual(["2027-02-08", "2027-02-15"]);
    expect(datesIn("morgen, terug op 28 december", "2026-12-19")).toEqual(["2026-12-20", "2026-12-28"]);
    expect(datesIn("zaterdag 27 december", "2026-12-19")).toEqual(["2026-12-27"]);
    expect(datesIn("vrijdag", "2026-12-19")).toEqual(["2026-12-25"]);
    expect(postcodeIn("postcode 1012ab")).toBe("1012 AB");
  });
});

describe("booking: every sample is decided right from a correct reading", () => {
  it.each(BOOKING_SAMPLES.map((s) => [s.name]))("%s", async (name) => {
    // A reading that only has what align and missing need; align fills the plainly written dates and postcode.
    const perfect: Record<string, unknown> = {
      "fully-booked": { name: "Sanne", departDate: "2027-01-03", returnDate: "2027-01-10", postcode: "1052 KT", suitcases: 1, size: "cabin" },
      plain: { name: null, departDate: "2027-01-14", returnDate: "2027-01-21", postcode: "1075 AA", suitcases: 1, size: null },
      "no-postcode": { name: null, departDate: "2026-12-25", returnDate: "2027-01-01", postcode: null, suitcases: 1, size: null },
      "outside-area": { name: null, departDate: "2027-02-08", returnDate: "2027-02-15", postcode: "2011 AB", suitcases: 2, size: null },
      tomorrow: { name: null, departDate: "2026-12-20", returnDate: "2026-12-28", postcode: "1018 VN", suitcases: 1, size: null },
      large: { name: null, departDate: "2027-03-05", returnDate: "2027-03-12", postcode: "1091 GH", suitcases: 1, size: "large" },
      english: { name: "Tom", departDate: "2027-02-01", returnDate: "2027-02-06", postcode: "1017 CT", suitcases: 1, size: "cabin" },
      "just-asking": { name: null, departDate: null, returnDate: null, postcode: null, suitcases: 1, size: null },
      "two-cases": { name: null, departDate: "2027-01-12", returnDate: "2027-01-16", postcode: "1103 AB", suitcases: 2, size: "cabin" },
      "weekday-and-date": { name: null, departDate: "2026-12-27", returnDate: "2027-01-02", postcode: "1056 XY", suitcases: 1, size: null },
      "return-first": { name: null, departDate: "2027-01-24", returnDate: "2027-01-30", postcode: "1012 AB", suitcases: 1, size: null },
    };
    expect((await run(name, perfect[name])).key).toBe(sample(name).expected);
  });
});

describe("booking: luvo-core corrects the model", () => {
  it("swapped dates and a made-up postcode are put right from the message", async () => {
    const { r, key } = await run("return-first", { name: null, departDate: "2027-01-30", returnDate: "2027-01-24", postcode: "1012 AB", suitcases: 1, size: null });
    expect(r.fixes).toContain("departDate");
    expect(key).toBe("accept:2027-01-24..2027-01-30x1");
    const ask = await run("no-postcode", { name: null, departDate: "2026-12-25", returnDate: "2027-01-01", postcode: "1011 AA", suitcases: 1, size: null });
    expect(ask.key).toBe("ask:postcode");
  });
});

it("a postcode after a date is not read as its year", () => {
  expect(datesIn("Terug op 28 december. 1018 VN", "2026-12-19")).toEqual(["2026-12-28"]);
  expect(datesIn("12/1/2027", "2026-12-19")).toEqual(["2027-01-12"]);
});

it("the reply to the customer is written by code", () => {
  expect(replyText({ kind: "accept", from: "2027-01-14", to: "2027-01-21", suitcases: 1, price: 19 }, "Sanne")).toBe(
    "Hoi Sanne, goed nieuws: er is een cabinekoffer vrij van 14 januari t/m 21 januari. Je betaalt €19 voor de hele reis, inclusief bezorgen, ophalen en schoonmaak. Zal ik hem voor je vastzetten?");
  expect(replyText({ kind: "ask", missing: ["departDate", "postcode"] }, null)).toContain("op welke dag je vertrekt en je postcode");
});

import { durationIn } from "@/luvo-core/dates";
describe("booking: durations and one written date", () => {
  it("reads trip lengths", () => {
    expect(durationIn("voor 5 dagen")).toBe(5);
    expect(durationIn("Ik ben een week weg")).toBe(7);
    expect(durationIn("for 3 days please")).toBe(3);
    expect(durationIn("2 koffers graag")).toBeNull();
    expect(datesIn("voor 2-3 dagen", "2026-12-19")).toEqual([]);
  });
  const input = (message: string) => ({ message, today: "2026-12-19", stock: 3, bookings: [], area: { from: 1011, to: 1109 } });
  const read = (o: object) => ({ name: null, departDate: null, returnDate: null, postcode: null, suitcases: 1, size: null, ...o });
  it("one date and a duration give both dates, also when the model got the year wrong", async () => {
    const r = await runReliable(bookingTask, async () => read({ departDate: "2026-02-15", returnDate: "2026-02-20", postcode: "1099 XL" }), input("koffer voor 5 dagen, van maandag 15 februari. Postcode 1099 XL"));
    expect(r.ok && [r.spec.departDate, r.spec.returnDate]).toEqual(["2027-02-15", "2027-02-20"]);
  });
  it("one date and no duration: the return is asked, not guessed", async () => {
    const r = await runReliable(bookingTask, async () => read({ departDate: "2026-12-23", returnDate: "2026-12-30" }), input("2 koffers voor mijn reis van 23 december. Hoe lang kan ik die houden?"));
    expect(r.ok && r.missing).toEqual(["returnDate", "postcode"]);
  });
  it("one date that is the return keeps it as the return", async () => {
    const r = await runReliable(bookingTask, async () => read({ departDate: "2027-01-24", returnDate: "2027-01-30", postcode: "1012 AB" }), input("ik vertrek volgende week, ik ben terug op 30 januari. 1012 AB"));
    expect(r.ok && [r.spec.departDate, r.spec.returnDate]).toEqual(["2027-01-24", "2027-01-30"]);
  });
});
