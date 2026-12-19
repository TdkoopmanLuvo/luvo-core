import { describe, expect, it } from "vitest";
import { runReliable, type ReliableTask } from "@/luvo-core";

type Spec = { n: number };
const task: ReliableTask<Spec, { want: number }> = {
  parse: (raw) => (typeof (raw as Spec)?.n === "number" ? { ok: true, spec: raw as Spec } : { ok: false, problems: [{ code: "structure", message: "n must be a number" }] }),
  align: (s, i) => (s.n === i.want + 1 ? { spec: { n: i.want }, fixes: ["off-by-one"] } : { spec: s, fixes: [] }),
  checks: [(s, i) => (s.n === i.want ? [] : [{ code: "wrong", message: `n must be ${i.want}` }])],
  missing: () => ["nothing"],
};
const scripted = (answers: unknown[]) => { const calls: unknown[] = []; return { calls, gen: async (_: unknown, repair?: unknown) => { calls.push(repair); return answers.shift(); } }; };

describe("runReliable", () => {
  it("repairs invalid structure, then passes the checks", async () => {
    const s = scripted([{ n: "x" }, { n: 3 }]);
    const r = await runReliable(task, s.gen, { want: 3 });
    expect(r).toMatchObject({ ok: true, spec: { n: 3 }, attempts: 2, missing: ["nothing"] });
    expect(s.calls[1]).toMatchObject({ problems: [{ code: "structure" }] });
  });
  it("aligns what the input states without a model call", async () => {
    const r = await runReliable(task, scripted([{ n: 4 }]).gen, { want: 3 });
    expect(r).toMatchObject({ ok: true, spec: { n: 3 }, fixes: ["off-by-one"], attempts: 1 });
  });
  it("sends failed checks back and gives up after the repairs", async () => {
    const r = await runReliable(task, scripted([{ n: 9 }, { n: 8 }, { n: 7 }]).gen, { want: 3 });
    expect(r).toMatchObject({ ok: false, reason: "failed_checks", attempts: 3 });
  });
  it("bare: the model's parsed answer as it is", async () => {
    const r = await runReliable(task, scripted([{ n: 9 }]).gen, { want: 3 }, { bare: true });
    expect(r).toMatchObject({ ok: true, spec: { n: 9 }, attempts: 1 });
  });
  it("a generator error is retried, then reported", async () => {
    const r = await runReliable(task, async () => { throw new Error("down"); }, { want: 3 }, { maxRepairs: 1 });
    expect(r).toMatchObject({ ok: false, reason: "generator_error", attempts: 2 });
  });
});
