/**
 * Held-out test for order-check: this script draws a purchase order and what the supplier confirms (with planted
 * differences), and another local model (HO_WRITER, default qwen2.5:7b) writes the confirmation in its own layout.
 * The right findings come from the drawn facts. Then chat (model compares) vs luvo-core, with OC_MODEL
 * (default ministral-3:3b). HO_SEED draws another set. Local Ollama only.
 *   npm run proof   (uses the saved set in proof/data; delete it, or set HO_SEED, to draw a new one with HO_WRITER)
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { test } from "vitest";
import { z } from "zod";
import { ollamaGenerator, runReliable } from "@/luvo-core";
import { addDays } from "@/luvo-core/dates";
import { ConfirmationSchema, READ_PROMPT, compareWithOrder, orderCheckTask, type Confirmation, type OrderCheckInput, type PurchaseOrder } from "@/luvo-core/order-check/task";

const SEED = Number(process.env.HO_SEED ?? 1);
const FILE = new URL(`data/orders-${SEED}.json`, import.meta.url);
const url = process.env.OLLAMA_URL ?? "http://127.0.0.1:11434";
const WRITER = process.env.HO_WRITER ?? "qwen2.5:7b";
const READER = process.env.OC_MODEL ?? "ministral-3:3b";

let seed = SEED * 7919;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!;
const round2 = (n: number) => Math.round(n * 100) / 100;

const CATALOG: [string, string, number][] = [
  ["KB-1042", "Kabelgoot 2m", 12.5], ["SL-220", "Schroef M6 (doos)", 8.95], ["WD-15", "Wanddoos", 2.4], ["LD-40", "LED-armatuur 40W", 64],
  ["PV-300", "Paneelklem", 1.15], ["RL-9", "Rail 3m", 21], ["EB-2", "Eindkap", 0.6], ["AL-40", "Aardlekschakelaar 40A", 47.5],
  ["DM-250", "Dimmer LED 250W", 38.4], ["BU-16", "Buis 16mm (3m)", 1.95], ["KT-5", "Kabelbinder 200mm (zak)", 2.9], ["SP-5", "LED-spot 5W", 6.75],
];

interface Drawn { en: boolean; order: PurchaseOrder; confirmed: Confirmation; expected: string[]; facts: string[]; mustContain: string[] }

function draw(): Drawn {
  const en = rnd() < 0.3;
  const money = (n: number) => (en ? n.toFixed(2) : n.toFixed(2).replace(".", ","));
  const nLines = 2 + Math.floor(rnd() * 4);
  const items = [...CATALOG].sort(() => rnd() - 0.5).slice(0, nLines + 1);
  const ordered = items.slice(0, nLines).map(([sku, description, price]) => ({ sku, description, qty: pick([10, 20, 25, 40, 50, 100, 200]), unitPrice: price }));
  const requestedDate = addDays("2027-01-10", Math.floor(rnd() * 40));
  const order: PurchaseOrder = { number: "PO-24017", currency: "EUR", requestedDate, lines: ordered };
  const lines: Confirmation["lines"] = [];
  for (const l of ordered) {
    const r = rnd();
    if (r < 0.1) continue; // not confirmed
    const qty = r < 0.25 ? Math.max(1, Math.round(l.qty * pick([0.5, 0.75, 0.8]))) : l.qty;
    const unitPrice = r >= 0.25 && r < 0.4 ? round2(l.unitPrice * pick([1.05, 1.08, 1.12])) : l.unitPrice;
    lines.push({ sku: l.sku, description: l.description, qty, unitPrice, priceUnit: 1 });
  }
  if (rnd() < 0.15) { const [sku, description, price] = items[nLines]!; lines.push({ sku, description, qty: pick([5, 10, 20]), unitPrice: price, priceUnit: 1 }); }
  if (lines.length === 0) lines.push({ ...ordered[0]!, priceUnit: 1 });
  const deliveryDate = addDays(requestedDate, pick([-5, -2, 0, 0, 3, 7]));
  const sum = round2(lines.reduce((a, l) => a + l.qty * l.unitPrice!, 0));
  const wrongTotal = rnd() < 0.12;
  const total = wrongTotal ? round2(sum + pick([9, 10, 90])) : sum;
  const confirmed: Confirmation = { orderNumber: "PO-24017", deliveryDate, lines, total };
  const d = new Date(`${deliveryDate}T12:00:00Z`);
  const datePhrase = en ? pick([deliveryDate, `${d.toLocaleString("en-GB", { month: "long", timeZone: "UTC" })} ${d.getUTCDate()}, ${d.getUTCFullYear()}`])
    : pick([`${d.getUTCDate()}-${d.getUTCMonth() + 1}-${d.getUTCFullYear()}`, `${String(d.getUTCDate()).padStart(2, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${d.getUTCFullYear()}`]);
  const facts = [
    `customer order number: PO-24017`, `confirmed delivery date: "${datePhrase}"`,
    ...lines.map((l) => `line: article ${l.sku}, "${l.description}", quantity ${l.qty}, unit price ${money(l.unitPrice!)}`),
    `order total excl. VAT: ${money(total)}`,
  ];
  const mustContain = [datePhrase, ...lines.flatMap((l) => [l.sku!, money(l.unitPrice!)]), money(total)];
  return { en, order, confirmed, expected: compareWithOrder(order, confirmed).map((f) => f.kind).sort(), facts, mustContain };
}

const Written = z.object({ confirmation: z.string().min(40).max(3000) });
const writer = ollamaGenerator<string[]>({
  model: WRITER, url, temperature: 0.9, schema: Written,
  system: () => `You are a supplier's sales office. Write the order confirmation email the customer receives, in the language asked, in your own layout (a table, a list, or sentences). Use these facts with numbers and codes exactly as given, and add no other prices, quantities, codes or dates. A letterhead with an invented company name is fine. Return JSON {"confirmation": "..."}.`,
  user: (facts) => facts.join("\n"),
});

const ChatFindings = z.object({ findings: z.array(z.object({ kind: z.enum(["price", "qty", "missing_line", "extra_line", "late", "total_mismatch"]), detail: z.string().max(300) })).max(40) });
const chat = ollamaGenerator<OrderCheckInput>({
  model: READER, url, schema: ChatFindings,
  system: () => `You check a supplier's order confirmation against our purchase order and list every difference.
Kinds: price (confirmed unit price differs), qty (confirmed quantity differs), missing_line (ordered product not
confirmed), extra_line (confirmed product we did not order), late (confirmed delivery after our requested date),
total_mismatch (the confirmation's total does not equal the sum of its own lines). One finding per difference.
If everything matches, return an empty list. Return only the JSON.`,
  user: (i) => `PURCHASE ORDER\n${JSON.stringify(i.order, null, 1)}\n\nORDER CONFIRMATION\n${i.confirmationText}`,
});
const reader = ollamaGenerator<OrderCheckInput>({ model: READER, url, schema: ConfirmationSchema, system: () => READ_PROMPT, user: (i) => i.confirmationText });

test.runIf(process.env.HO === "1")("proof: order confirmations", async () => {
  let cases: { order: PurchaseOrder; text: string; expected: string[] }[];
  if (existsSync(FILE)) cases = JSON.parse(readFileSync(FILE, "utf8")).cases;
  else {
    cases = [];
    for (let i = 0; i < 20; i++) {
      const d = draw();
      let text: string | null = null;
      for (let t = 0; t < 3 && !text; t++) {
        const out = await writer(d.facts.concat(`language: ${d.en ? "English" : "Dutch"}`)).catch(() => null);
        const c = Written.safeParse(out);
        if (c.success && d.mustContain.every((s) => c.data.confirmation.includes(s))) text = c.data.confirmation;
      }
      if (text) cases.push({ order: d.order, text, expected: d.expected });
      console.log(`[orders] ${i + 1}/20 ${text ? "ok" : "skipped (writer changed a fact)"}`);
    }
    writeFileSync(FILE, JSON.stringify({ seed: SEED, writer: WRITER, cases }, null, 2) + "\n");
  }
  const score = { chat: 0, core: 0, total: 0 };
  const rows: unknown[] = [];
  for (const c of cases) {
    score.total++;
    const input: OrderCheckInput = { order: c.order, confirmationText: c.text };
    let chatKinds: string[] | null = null;
    try { chatKinds = ChatFindings.parse(await chat(input)).findings.map((f) => f.kind).sort(); } catch { /* counted wrong */ }
    const r = await runReliable(orderCheckTask, reader, input);
    const coreKinds = r.ok ? compareWithOrder(c.order, r.spec).map((f) => f.kind).sort() : null;
    const want = JSON.stringify(c.expected);
    if (JSON.stringify(chatKinds) === want) score.chat++;
    if (JSON.stringify(coreKinds) === want) score.core++;
    rows.push({ expected: c.expected, chat: chatKinds, core: coreKinds, fixes: r.ok ? r.fixes : r.reason });
    console.log(`[orders] expected ${want} | chat ${JSON.stringify(chatKinds)} | core ${JSON.stringify(coreKinds)}`);
  }
  console.log(`[orders] SCORE chatbot way ${score.chat}/${score.total}, luvo-core ${score.core}/${score.total}`);
  writeFileSync(new URL(`results-orders-${SEED}.json`, import.meta.url), JSON.stringify({ score, rows }, null, 2) + "\n");
});
