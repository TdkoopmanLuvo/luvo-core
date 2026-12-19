/**
 * Local luvo-core demo: a page on http://127.0.0.1:4789 that puts "the chatbot way" next to luvo-core, for an order
 * confirmation and for a booking request, with the same local model. Nothing leaves the computer.
 * Start: npm run demo (or demo/start.command). Stop: Ctrl+C.
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { test } from "vitest";
import { z } from "zod";
import { ollamaGenerator, runReliable } from "@/luvo-core";
import { ConfirmationSchema, READ_PROMPT, compareWithOrder, evidence, orderCheckTask, type OrderCheckInput, type PurchaseOrder } from "@/luvo-core/order-check/task";
import { RequestSchema, bookingTask, decide, messageEvidence, readPrompt, replyText, type BookingInput } from "@/luvo-core/booking/task";

const model = process.env.LC_MODEL ?? "ministral-3:3b";
const port = Number(process.env.LC_PORT ?? 4789);
const url = process.env.OLLAMA_URL ?? "http://127.0.0.1:11434";

const Kinds = ["price", "qty", "missing_line", "extra_line", "late", "total_mismatch"] as const;
const ChatFindings = z.object({ findings: z.array(z.object({ kind: z.enum(Kinds), detail: z.string().max(300) })).max(40) });
const orderChat = ollamaGenerator<OrderCheckInput>({
  model, url, schema: ChatFindings,
  system: () => `You check a supplier's order confirmation against our purchase order and list every difference.
Kinds: price, qty, missing_line, extra_line, late, total_mismatch. One finding per difference, with a short detail.
If everything matches, return an empty list. Return only the JSON.`,
  user: (i) => `PURCHASE ORDER\n${JSON.stringify(i.order, null, 1)}\n\nORDER CONFIRMATION\n${i.confirmationText}`,
});
const orderRead = ollamaGenerator<OrderCheckInput>({ model, url, schema: ConfirmationSchema, system: () => READ_PROMPT, user: (i) => i.confirmationText });

function parseOrder(lines: string, requestedDate: string): PurchaseOrder {
  return {
    number: "PO", currency: "EUR", requestedDate,
    lines: lines.split(/\r?\n/u).map((l) => l.split("|").map((x) => x.trim())).filter((p) => p.length >= 4 && p[0])
      .map(([sku, description, qty, price]) => ({ sku: sku!, description: description!, qty: Number(qty!.replace(/\./gu, "").replace(",", ".")), unitPrice: Number(price!.replace(",", ".")) })),
  };
}

async function checkOrder(body: { lines: string; requestedDate: string; confirmation: string }) {
  const input: OrderCheckInput = { order: parseOrder(body.lines, body.requestedDate), confirmationText: body.confirmation };
  const t0 = Date.now();
  let chat: unknown;
  try { chat = ChatFindings.parse(await orderChat(input)).findings; } catch (e) { chat = { error: String(e) }; }
  const t1 = Date.now();
  const r = await runReliable(orderCheckTask, orderRead, input);
  return {
    chat, chatSeconds: (t1 - t0) / 1000, coreSeconds: (Date.now() - t1) / 1000,
    core: r.ok
      ? { findings: compareWithOrder(input.order, r.spec).map((f) => ({ ...f, source: evidence(f, r.spec, input.confirmationText) })), read: r.spec, fixes: r.fixes, attempts: r.attempts }
      : { error: r.reason, problems: r.problems },
  };
}

const ChatDecision = z.object({ decision: z.enum(["accept", "ask", "decline"]), reason: z.string().max(200).nullable(), from: z.string().nullable(), to: z.string().nullable(), reply: z.string().max(800) });
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
const bookingInput = (message: string): BookingInput => ({ message, today: today(), stock: 3, bookings: [], area: { from: 1011, to: 1109 } });
const bookingChat = ollamaGenerator<BookingInput>({
  model, url, schema: ChatDecision, user: (i) => i.message,
  system: (i) => `You answer booking requests for a cabin-suitcase rental (€19 per trip incl. delivery, pickup and cleaning). Today is ${i.today}. We deliver only in Amsterdam (postcodes 1011–1109), have ${i.stock} cabin suitcases, medium and large on request. Decide accept, ask (what is missing) or decline, give from/to as YYYY-MM-DD, and write the reply to the customer in Dutch. Return only the JSON.`,
});
const bookingRead = ollamaGenerator<BookingInput>({ model, url, schema: RequestSchema, system: (i) => readPrompt(i.today), user: (i) => i.message });

async function checkBooking(body: { message: string }) {
  const input = bookingInput(body.message);
  const t0 = Date.now();
  let chat: unknown;
  try { chat = ChatDecision.parse(await bookingChat(input)); } catch (e) { chat = { error: String(e) }; }
  const t1 = Date.now();
  const r = await runReliable(bookingTask, bookingRead, input);
  const decision = r.ok ? decide(r.spec, input, r.missing) : null;
  return {
    chat, chatSeconds: (t1 - t0) / 1000, coreSeconds: (Date.now() - t1) / 1000,
    core: r.ok && decision
      ? { decision, reply: replyText(decision, r.spec.name), read: r.spec, fixes: r.fixes, evidence: messageEvidence(input.message, input.today) }
      : { error: r.ok ? "no decision" : r.reason },
  };
}

test("luvo-core demo", async () => {
  const page = readFileSync(new URL("page.html", import.meta.url), "utf8").replaceAll("{{MODEL}}", model);
  const server = createServer(async (req, res) => {
    try {
      if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(page); return;
      }
      if (req.method === "POST" && (req.url === "/api/order" || req.url === "/api/booking")) {
        let raw = ""; for await (const c of req) { raw += c; if (raw.length > 100_000) throw new Error("too large"); }
        const body = JSON.parse(raw);
        const out = req.url === "/api/order" ? await checkOrder(body) : await checkBooking(body);
        res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(out)); return;
      }
      res.writeHead(404); res.end();
    } catch (e) { res.writeHead(500, { "content-type": "application/json" }); res.end(JSON.stringify({ error: String(e) })); }
  });
  await new Promise<void>((ok) => server.listen(port, "127.0.0.1", ok));
  console.log(`[luvo-core demo] http://127.0.0.1:${port}  (model ${model}; stop with Ctrl+C)`);
  await new Promise(() => undefined);
});
