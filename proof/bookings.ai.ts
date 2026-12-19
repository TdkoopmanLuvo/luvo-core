/**
 * Held-out test for the booking task. A saved set of customer messages (proof/data/bookings-777.json) was written by
 * another local model (Qwen 2.5 7B) from facts drawn by code; the right decision comes from those facts. This measures
 * the chatbot way (the model decides) against luvo-core, with OC_MODEL (default ministral-3:3b). Local Ollama only.
 *   npm run proof
 */
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "vitest";
import { z } from "zod";
import { ollamaGenerator, runReliable } from "@/luvo-core";
import { RequestSchema, bookingTask, decide, decisionKey, readPrompt, type BookingInput } from "@/luvo-core/booking/task";

const FILE = new URL(`data/bookings-${process.env.HO_BOOKING_SET ?? "777"}.json`, import.meta.url);
const READER = process.env.OC_MODEL ?? "ministral-3:3b";
const url = process.env.OLLAMA_URL ?? "http://127.0.0.1:11434";
const TODAY = "2026-12-19";
const base = { today: TODAY, stock: 3, bookings: [1, 2, 3].map(() => ({ from: "2027-01-02", to: "2027-01-09" })), area: { from: 1011, to: 1109 } };

const reader = ollamaGenerator<BookingInput>({ model: READER, url, schema: RequestSchema, system: (i) => readPrompt(i.today), user: (i) => i.message });
const ChatAnswer = z.object({ decision: z.enum(["accept", "ask", "decline"]), reason: z.enum(["outside_area", "in_past", "fully_booked", "size_on_request"]).nullable(), missing: z.array(z.enum(["departDate", "returnDate", "postcode"])), from: z.string().nullable(), to: z.string().nullable(), suitcases: z.number().int().nullable() });
const chat = ollamaGenerator<string>({
  model: READER, url, schema: ChatAnswer, user: (m) => m,
  system: () => `You handle booking requests for a cabin-suitcase rental. Today is ${TODAY}. Rules: we deliver only to postcodes 1011–1109 (Amsterdam). We have 3 cabin suitcases. Existing bookings (one suitcase each): ${JSON.stringify(base.bookings)}. Medium and large suitcases are on request only. Decide: decline (reason outside_area, in_past, fully_booked or size_on_request), ask (list what is missing of departDate, returnDate, postcode), or accept (from, to as YYYY-MM-DD, suitcases). Return only the JSON.`,
});
const chatKey = (a: z.infer<typeof ChatAnswer>) => a.decision === "ask" ? `ask:${[...a.missing].sort().join(",")}` : a.decision === "decline" ? `decline:${a.reason}` : `accept:${a.from}..${a.to}x${a.suitcases ?? 1}`;

test.runIf(process.env.HO === "1")("proof: booking requests", async () => {
  const cases: { message: string; expected: string }[] = JSON.parse(readFileSync(FILE, "utf8")).cases;
  const score = { chat: 0, core: 0, total: 0 };
  const rows: unknown[] = [];
  for (const c of cases) {
    score.total++;
    const input: BookingInput = { ...base, message: c.message };
    let chatKeyFound: string | null = null;
    try { chatKeyFound = chatKey(ChatAnswer.parse(await chat(c.message))); } catch { /* counted wrong */ }
    const r = await runReliable(bookingTask, reader, input);
    const coreKey = r.ok ? decisionKey(decide(r.spec, input, r.missing)) : null;
    if (chatKeyFound === c.expected) score.chat++;
    if (coreKey === c.expected) score.core++;
    rows.push({ message: c.message, expected: c.expected, chat: chatKeyFound, core: coreKey });
    console.log(`[bookings] ${c.expected} | chat ${chatKeyFound} | luvo-core ${coreKey}`);
  }
  console.log(`[bookings] SCORE chatbot way ${score.chat}/${score.total}, luvo-core ${score.core}/${score.total}`);
  writeFileSync(new URL("results-bookings.json", import.meta.url), JSON.stringify({ score, rows }, null, 2) + "\n");
});
