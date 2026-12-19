/**
 * Second luvo-core task (not a game): check a supplier's order confirmation against the purchase order.
 *
 * The model only READS the confirmation (free text, any layout) into lines. luvo-core then makes sure every value it
 * read is really in the text (grounding), repairs what is not, and the comparison with the purchase order is done by
 * code, so a difference is never invented by the model.
 */
import { z } from "zod";
import { addDays, datesIn } from "../dates";
import { isGroundedNumber, isGroundedTerm, numbersIn, sourceLine } from "../grounding";
import type { Problem, ReliableTask } from "../reliable";

export interface PurchaseOrderLine { sku: string; description: string; qty: number; unitPrice: number }
export interface PurchaseOrder { number: string; currency: string; requestedDate: string; lines: PurchaseOrderLine[] }
export interface OrderCheckInput { order: PurchaseOrder; confirmationText: string }

export const ConfirmationSchema = z.object({
  orderNumber: z.string().max(60).nullable(),
  deliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u).nullable(),
  lines: z.array(z.object({
    sku: z.string().max(60).nullable(),
    description: z.string().max(200),
    qty: z.number().nonnegative(),
    unitPrice: z.number().nonnegative().nullable(),
    // How many pieces unitPrice is for: 1, or 100 / 1000 when the text says "per 100" / "per 1000".
    priceUnit: z.number().int().positive().default(1),
  })).max(100),
  total: z.number().nonnegative().nullable(),
});
export type Confirmation = z.infer<typeof ConfirmationSchema>;

export const READ_PROMPT = `You read a supplier's order confirmation and copy what it says into JSON. Copy, never calculate or guess:
- orderNumber: the customer's order number the confirmation refers to, or null.
- deliveryDate: the confirmed delivery date as YYYY-MM-DD, or null if none is written.
- lines: one per confirmed product line: sku (article code as written, or null), description, qty (confirmed quantity),
  unitPrice (the price as written, or null), priceUnit (1, or 100 / 1000 when that price is "per 100" or "per 1000").
  Leave out shipping and totals.
- total: the order total as written (without VAT if both are given), or null.
Return only the JSON.`;

/** Every number and code the model read must be in the confirmation. */
export function groundingProblems(c: Confirmation, input: OrderCheckInput): Problem[] {
  const text = input.confirmationText;
  const nums = numbersIn(text);
  const problems: Problem[] = [];
  c.lines.forEach((l, i) => {
    if (!isGroundedNumber(l.qty, text, nums)) problems.push({ code: "ungrounded_qty", message: `lines[${i}].qty ${l.qty} is not written in the confirmation. Copy the quantity exactly as written.` });
    if (l.unitPrice !== null && !isGroundedNumber(l.unitPrice, text, nums)) problems.push({ code: "ungrounded_price", message: `lines[${i}].unitPrice ${l.unitPrice} is not written in the confirmation. Copy the unit price as written, or null.` });
    if (l.priceUnit !== 1 && !isGroundedNumber(l.priceUnit, text, nums)) problems.push({ code: "ungrounded_price_unit", message: `lines[${i}].priceUnit ${l.priceUnit} is not written in the confirmation. Use 1 unless the price is "per 100" or "per 1000".` });
    if (l.sku !== null && !isGroundedTerm(l.sku, text)) problems.push({ code: "ungrounded_sku", message: `lines[${i}].sku "${l.sku}" is not in the confirmation. Copy the article code as written, or null.` });
  });
  if (c.total !== null && !isGroundedNumber(c.total, text, nums)) problems.push({ code: "ungrounded_total", message: `total ${c.total} is not written in the confirmation. Copy it as written, or null.` });
  if (c.lines.length === 0 && /\d/u.test(text)) problems.push({ code: "no_lines", message: "No product lines were read, but the confirmation lists products." });
  return problems;
}

/**
 * "per 100" / "per 1000" written on the same line as this line's sku (or description): that is the price unit.
 * null when the text does not say, so the model's value stands.
 */
function statedPriceUnit(text: string, l: Confirmation["lines"][number]): number | null {
  const key = (l.sku ?? l.description).toLowerCase();
  if (!key) return null;
  const line = text.toLowerCase().split(/\r?\n/u).find((t) => t.includes(key));
  if (!line) return null;
  const m = /(?:per|\/)\s*(1[.,]?000|100)\b/u.exec(line);
  return m ? Number(m[1]!.replace(/[.,]/gu, "")) : 1;
}

/** The one date on the confirmation's delivery line(s), or null when there is none or more than one. */
export function deliveryDateIn(text: string, requestedDate: string): string | null {
  const lines = text.split(/\r?\n/u).filter((l) => /lever|deliver|ship|verzend|bezorg/iu.test(l));
  // Year-less dates are read as the first such date from two months before the requested date.
  const dates = new Set(lines.flatMap((l) => datesIn(l.replace(/^.*?(lever|deliver|ship|verzend|bezorg)/iu, "$1"), addDays(requestedDate, -60))));
  return dates.size === 1 ? [...dates][0]! : null;
}

const MONTHS = [["jan"], ["feb"], ["mrt", "maart", "mar"], ["apr"], ["mei", "may"], ["jun"], ["jul"], ["aug"], ["sep"], ["okt", "oct"], ["nov"], ["dec"]];

export const orderCheckTask: ReliableTask<Confirmation, OrderCheckInput> = {
  parse(raw) {
    const r = ConfirmationSchema.safeParse(raw);
    return r.success ? { ok: true, spec: r.data } : { ok: false, problems: r.error.issues.slice(0, 8).map((i) => ({ code: "structure", message: `${i.path.join(".")}: ${i.message}` })) };
  },
  // A date the text writes as DD-MM-YYYY is easy to swap; keep the model's date only when its day, month and year
  // are all in the text.
  align(raw, input) {
    const fixes: string[] = [];
    const c = { ...raw, lines: raw.lines.map((l, i) => {
      const unit = statedPriceUnit(input.confirmationText, l);
      if (unit === null || unit === l.priceUnit) return l;
      fixes.push(`lines[${i}].priceUnit:${unit}`);
      return { ...l, priceUnit: unit };
    }) };
    // A delivery date written on a "levering / delivery / ship" line wins over the model's reading.
    const written = deliveryDateIn(input.confirmationText, input.order.requestedDate);
    if (written && written !== c.deliveryDate) { fixes.push(c.deliveryDate ? "deliveryDate" : "deliveryDate:read"); return { spec: { ...c, deliveryDate: written }, fixes }; }
    if (!c.deliveryDate) return { spec: c, fixes };
    const [y, m, d] = c.deliveryDate.split("-").map(Number) as [number, number, number];
    const text = input.confirmationText.toLowerCase();
    const nums = numbersIn(text);
    const monthNamed = MONTHS.some((names, i) => i + 1 === m && names.some((n) => new RegExp(`\\b${n}`, "u").test(text)));
    const ok = nums.includes(y) && nums.includes(d) && (nums.includes(m) || monthNamed);
    return ok ? { spec: c, fixes } : { spec: { ...c, deliveryDate: null }, fixes: [...fixes, "deliveryDate:ungrounded"] };
  },
  checks: [groundingProblems],
};

export type Finding =
  | { kind: "price"; sku: string; ordered: number; confirmed: number }
  | { kind: "qty"; sku: string; ordered: number; confirmed: number }
  | { kind: "missing_line"; sku: string }
  | { kind: "extra_line"; description: string }
  | { kind: "late"; requested: string; confirmed: string }
  | { kind: "total_mismatch"; linesSum: number; total: number };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/gu, "");

/** Code, not the model, decides what differs. */
export function compareWithOrder(order: PurchaseOrder, c: Confirmation): Finding[] {
  const findings: Finding[] = [];
  const used = new Set<number>();
  for (const line of order.lines) {
    const i = c.lines.findIndex((l, j) => !used.has(j) && ((l.sku && norm(l.sku) === norm(line.sku)) || norm(l.description).includes(norm(line.description))));
    if (i < 0) { findings.push({ kind: "missing_line", sku: line.sku }); continue; }
    used.add(i);
    const got = c.lines[i]!;
    if (got.qty !== line.qty) findings.push({ kind: "qty", sku: line.sku, ordered: line.qty, confirmed: got.qty });
    const each = got.unitPrice === null ? null : got.unitPrice / got.priceUnit;
    if (each !== null && Math.abs(each - line.unitPrice) >= 0.0005) findings.push({ kind: "price", sku: line.sku, ordered: line.unitPrice, confirmed: each });
  }
  c.lines.forEach((l, j) => { if (!used.has(j)) findings.push({ kind: "extra_line", description: l.description }); });
  if (c.deliveryDate && c.deliveryDate > order.requestedDate) findings.push({ kind: "late", requested: order.requestedDate, confirmed: c.deliveryDate });
  if (c.total !== null && c.lines.every((l) => l.unitPrice !== null)) {
    const sum = Math.round(c.lines.reduce((a, l) => a + (l.qty * (l.unitPrice ?? 0)) / l.priceUnit, 0) * 100) / 100;
    if (Math.abs(sum - c.total) >= 0.01) findings.push({ kind: "total_mismatch", linesSum: sum, total: c.total });
  }
  return findings;
}

/** For each finding, the line of the confirmation it rests on (null for a line that is missing from it). */
export function evidence(f: Finding, c: Confirmation, text: string): string | null {
  switch (f.kind) {
    case "price": case "qty": {
      const l = c.lines.find((x) => x.sku && x.sku.toLowerCase() === f.sku.toLowerCase());
      return sourceLine(text, f.sku, l?.description);
    }
    case "extra_line": {
      const l = c.lines.find((x) => x.description === f.description);
      return sourceLine(text, l?.sku, f.description);
    }
    case "late": return text.split(/\r?\n/u).map((l) => l.trim()).find((l) => /lever|deliver|ship|verzend|bezorg/iu.test(l)) ?? null;
    case "total_mismatch": return sourceLine(text, f.total);
    case "missing_line": return null;
  }
}
