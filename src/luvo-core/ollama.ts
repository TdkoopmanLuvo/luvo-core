/**
 * A Generator for runReliable backed by a local Ollama model. Local by design: it refuses any host that is not this
 * computer unless allowRemote is set, so documents never leave the machine by accident.
 */
import { z } from "zod";
import type { Generator, RepairRequest } from "./reliable";

export interface OllamaOptions<I> {
  model: string;
  /** Default http://127.0.0.1:11434. */
  url?: string;
  system: (input: I) => string;
  user: (input: I) => string;
  /** The JSON the model must return; passed to Ollama as its output format. */
  schema: z.ZodType;
  temperature?: number;
  timeoutMs?: number;
  numCtx?: number;
  /** Allow a host other than this computer (for example a server you own). Off by default. */
  allowRemote?: boolean;
  fetch?: typeof fetch;
}

export class OllamaError extends Error {}

const LOCAL = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export function repairMessage(user: string, repair: RepairRequest): string {
  return `${user}\n\nYour previous JSON:\n${JSON.stringify(repair.previous)}\n\nFix these problems and return the full JSON again:\n- ${repair.problems.map((p) => p.message).join("\n- ")}`;
}

export function ollamaGenerator<I>(o: OllamaOptions<I>): Generator<I> {
  const url = new URL("/api/chat", o.url ?? "http://127.0.0.1:11434");
  if (!o.allowRemote && !LOCAL.has(url.hostname)) throw new OllamaError(`refusing non-local host ${url.hostname}; set allowRemote to use it`);
  const format = z.toJSONSchema(o.schema, { target: "draft-7" });
  const doFetch = o.fetch ?? fetch;
  return async (input, repair) => {
    const user = repair ? repairMessage(o.user(input), repair) : o.user(input);
    const res = await doFetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(o.timeoutMs ?? 180_000),
      body: JSON.stringify({
        model: o.model, stream: false, format,
        options: { temperature: o.temperature ?? 0.2, num_ctx: o.numCtx ?? 8192 },
        messages: [{ role: "system", content: o.system(input) }, { role: "user", content: user }],
      }),
    });
    if (!res.ok) throw new OllamaError(`ollama ${res.status}`);
    const body = (await res.json()) as { message?: { content?: string } };
    const content = body.message?.content;
    if (typeof content !== "string") throw new OllamaError("empty answer");
    try { return JSON.parse(content); } catch { throw new OllamaError("answer is not JSON"); }
  };
}
