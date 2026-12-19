import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ollamaGenerator, OllamaError } from "@/luvo-core";

const fakeFetch = (content: string, seen: unknown[]) => (async (_url: unknown, init: { body: string }) => {
  seen.push(JSON.parse(init.body));
  return new Response(JSON.stringify({ message: { content } }), { status: 200 });
}) as unknown as typeof fetch;

describe("ollamaGenerator", () => {
  const base = { model: "m", system: () => "sys", user: (i: string) => i, schema: z.object({ n: z.number() }) };
  it("asks the local model for the schema's JSON and returns it parsed", async () => {
    const seen: any[] = [];
    const gen = ollamaGenerator({ ...base, fetch: fakeFetch('{"n":3}', seen) });
    expect(await gen("hello")).toEqual({ n: 3 });
    expect(seen[0].format.type).toBe("object");
    expect(seen[0].messages[1].content).toBe("hello");
  });
  it("sends the problems back on a repair", async () => {
    const seen: any[] = [];
    const gen = ollamaGenerator({ ...base, fetch: fakeFetch('{"n":4}', seen) });
    await gen("hello", { previous: { n: 3 }, problems: [{ code: "x", message: "n must be 4" }] });
    expect(seen[0].messages[1].content).toContain("n must be 4");
  });
  it("refuses a host that is not this computer", () => {
    expect(() => ollamaGenerator({ ...base, url: "https://api.example.com" })).toThrow(OllamaError);
    expect(() => ollamaGenerator({ ...base, url: "https://api.example.com", allowRemote: true })).not.toThrow();
  });
});
