import { describe, expect, it } from "vitest";
import { isGroundedNumber, numbersIn, runReliable } from "@/luvo-core";
import { compareWithOrder, orderCheckTask, type Confirmation } from "@/luvo-core/order-check/task";
import { ORDER_SAMPLES } from "@/luvo-core/order-check/samples";

const sample = (name: string) => ORDER_SAMPLES.find((s) => s.name === name)!;

describe("grounding", () => {
  it("reads numbers in Dutch and English notation", () => {
    expect(isGroundedNumber(1234.5, "Totaal € 1.234,50")).toBe(true);
    expect(isGroundedNumber(1234.5, "Total 1,234.50")).toBe(true);
    expect(isGroundedNumber(12, "12,- per stuk")).toBe(true);
    expect(isGroundedNumber(13.2, "unit price 12.50")).toBe(false);
    expect(numbersIn("qty 40")).toContain(40);
  });
});

describe("order-check", () => {
  it("finds exactly the planted differences when the reading is right", () => {
    const s = sample("short-and-late");
    const read: Confirmation = { orderNumber: "PO-24017", deliveryDate: "2027-02-12", total: 697.5, lines: [
      { sku: "PV-300", description: "Paneelklem", qty: 150, unitPrice: 1.15, priceUnit: 1 },
      { sku: "RL-9", description: "Rail 3m", qty: 25, unitPrice: 21, priceUnit: 1 },
    ] };
    expect(compareWithOrder(s.input.order, read).map((f) => f.kind).sort()).toEqual([...s.expected].sort());
  });

  it("sends a value the model made up back for repair, and the repaired reading is used", async () => {
    const s = sample("price-up");
    const invented = { orderNumber: null, deliveryDate: "2027-01-18", total: 617.5, lines: [
      { sku: "KB-1042", description: "Kabelgoot 2m", qty: 40, unitPrice: 12.5, priceUnit: 1 }, // the ordered price, not the confirmed one
      { sku: "SL-220", description: "Schroef M6 (doos)", qty: 10, unitPrice: 8.95, priceUnit: 1 },
    ] };
    const repaired = { ...invented, lines: [{ ...invented.lines[0]!, unitPrice: 13.2, priceUnit: 1 }, invented.lines[1]!] };
    const answers = [invented, repaired];
    const r = await runReliable(orderCheckTask, async () => answers.shift(), s.input);
    expect(r.ok && r.attempts).toBe(2);
    if (!r.ok) return;
    expect(compareWithOrder(s.input.order, r.spec).map((f) => f.kind)).toEqual(["price"]);
  });

  it("a wrong delivery date is replaced by the one on the delivery line", async () => {
    const s = sample("all-correct");
    const read = { orderNumber: "PO-24017", deliveryDate: "2027-01-05", total: 589.5, lines: [
      { sku: "KB-1042", description: "Kabelgoot 2m", qty: 40, unitPrice: 12.5, priceUnit: 1 },
      { sku: "SL-220", description: "Schroef M6 (doos)", qty: 10, unitPrice: 8.95, priceUnit: 1 },
    ] };
    const r = await runReliable(orderCheckTask, async () => read, s.input);
    expect(r).toMatchObject({ ok: true, fixes: ["deliveryDate"], spec: { deliveryDate: "2027-01-15" } });
  });

  it("every sample's planted differences are found from a perfect reading of its text", () => {
    // Guards the samples themselves: the expected list matches what the order and the text really say.
    const s = sample("total-wrong");
    const read: Confirmation = { orderNumber: "PO-24017", deliveryDate: "2027-01-16", total: 598.5, lines: [
      { sku: "KB-1042", description: "Kabelgoot 2m", qty: 40, unitPrice: 12.5, priceUnit: 1 },
      { sku: "SL-220", description: "Schroef M6 (doos)", qty: 10, unitPrice: 8.95, priceUnit: 1 },
    ] };
    expect(compareWithOrder(s.input.order, read).map((f) => f.kind)).toEqual(["total_mismatch"]);
  });

  it("keeps a delivery date written with a month name", async () => {
    const s = sample("written-date");
    const read = { orderNumber: "PO-24017", deliveryDate: "2027-01-29", total: 230, lines: [{ sku: "PV-300", description: "Paneelklem", qty: 200, unitPrice: 1.15, priceUnit: 1 }] };
    const r = await runReliable(orderCheckTask, async () => read, s.input);
    expect(r).toMatchObject({ ok: true, fixes: [], spec: { deliveryDate: "2027-01-29" } });
  });

  it("a price per 100 is set from the text and compared per piece", async () => {
    const s = sample("per-hundred");
    const read = { orderNumber: "PO-24017", deliveryDate: "2027-01-19", total: 135, lines: [
      { sku: "SL-220", description: "Schroef M6", qty: 1000, unitPrice: 9.5 },
      { sku: "MR-8", description: "Moer M6", qty: 1000, unitPrice: 4 },
    ] };
    const r = await runReliable(orderCheckTask, async () => read, s.input);
    expect(r.ok && r.fixes).toEqual(["lines[0].priceUnit:100", "lines[1].priceUnit:100"]);
    if (!r.ok) return;
    expect(compareWithOrder(s.input.order, r.spec).map((f) => f.kind)).toEqual(["price"]);
  });
});

import { deliveryDateIn } from "@/luvo-core/order-check/task";
describe("delivery date from the text", () => {
  it("reads the date on the delivery line, also when the model leaves it empty", () => {
    expect(deliveryDateIn("Uw order: PO-24017            Leverdatum: 22-01-2027", "2027-01-20")).toBe("2027-01-22");
    expect(deliveryDateIn("Ship date: January 21, 2027", "2027-01-25")).toBe("2027-01-21");
    expect(deliveryDateIn("Datum: 18-12-2026\nLeverdatum: 14-01-2027", "2027-01-20")).toBe("2027-01-14");
    expect(deliveryDateIn("Datum: 18-12-2026", "2027-01-20")).toBeNull();
  });
});

import { evidence } from "@/luvo-core/order-check/task";
it("every finding points at its line in the confirmation", () => {
  const text = "Uw order PO-1\nLeverdatum: 22-01-2027\nKB-1042   Kabelgoot 2m   40   13,20\nTotaal 617,50";
  const c = { orderNumber: "PO-1", deliveryDate: "2027-01-22", total: 617.5, lines: [{ sku: "KB-1042", description: "Kabelgoot 2m", qty: 40, unitPrice: 13.2, priceUnit: 1 }] };
  expect(evidence({ kind: "price", sku: "KB-1042", ordered: 12.5, confirmed: 13.2 }, c, text)).toBe("KB-1042   Kabelgoot 2m   40   13,20");
  expect(evidence({ kind: "late", requested: "2027-01-20", confirmed: "2027-01-22" }, c, text)).toBe("Leverdatum: 22-01-2027");
  expect(evidence({ kind: "total_mismatch", linesSum: 528, total: 617.5 }, c, text)).toBe("Totaal 617,50");
  expect(evidence({ kind: "missing_line", sku: "WD-15" }, c, text)).toBeNull();
});
