/**
 * luvo-core: make a (small, local) model's structured output reliable.
 *
 * The loop is task-neutral: a task says what a valid answer looks like (parse), what the input itself already
 * states (align), what must hold when the answer is used (checks, which may run or simulate it) and what was asked
 * but is not in the answer (missing). The generator is any function that returns raw model output; luvo-core never
 * calls a network itself.
 *
 * PromptPlay's game pipeline (src/pipeline/run.ts) is the first user of these ideas; order-check/ is the second.
 */

export interface Problem {
  /** Stable code, for counting and tests. */
  code: string;
  /** Plain sentence for the model's repair attempt. */
  message: string;
}

export type ParseResult<S> = { ok: true; spec: S } | { ok: false; problems: Problem[] };

export interface ReliableTask<S, I> {
  /** Structure: raw model output → typed answer, or the problems to repair. */
  parse(raw: unknown, input: I): ParseResult<S>;
  /** Deterministic fixes from what the input states explicitly (never adds what the input does not ask for). */
  align?(spec: S, input: I): { spec: S; fixes: string[] };
  /** Checks on the aligned answer. A problem here is sent back to the model for repair. */
  checks?: ReadonlyArray<(spec: S, input: I) => Problem[]>;
  /** What the input asked for that the final answer does not contain, reported instead of invented. */
  missing?(spec: S, input: I): string[];
}

export interface RepairRequest {
  previous: unknown;
  problems: Problem[];
}

/** Any model call: first attempt without `repair`, repairs with the previous output and what was wrong. */
export type Generator<I> = (input: I, repair?: RepairRequest) => Promise<unknown>;

export interface ReliableOptions {
  /** Repair attempts after the first generation (default 2). */
  maxRepairs?: number;
  /** Turn off align, checks and repairs (structure is still parsed): the model on its own, for measurements. */
  bare?: boolean;
}

export type ReliableResult<S> =
  | { ok: true; spec: S; fixes: string[]; missing: string[]; attempts: number; repairedProblems: Problem[] }
  | { ok: false; reason: "invalid" | "failed_checks" | "generator_error"; problems: Problem[]; attempts: number };

export async function runReliable<S, I>(
  task: ReliableTask<S, I>,
  generate: Generator<I>,
  input: I,
  options: ReliableOptions = {},
): Promise<ReliableResult<S>> {
  const maxRepairs = options.bare ? 0 : Math.max(0, options.maxRepairs ?? 2);
  const repairedProblems: Problem[] = [];
  let repair: RepairRequest | undefined;
  let last: { reason: "invalid" | "failed_checks" | "generator_error"; problems: Problem[] } = { reason: "invalid", problems: [] };

  for (let attempt = 1; attempt <= maxRepairs + 1; attempt++) {
    let raw: unknown;
    try {
      raw = await generate(input, repair);
    } catch {
      last = { reason: "generator_error", problems: [{ code: "generator_error", message: "The model did not answer." }] };
      repair = undefined;
      continue;
    }

    const parsed = task.parse(raw, input);
    if (!parsed.ok) {
      last = { reason: "invalid", problems: parsed.problems };
      repairedProblems.push(...parsed.problems);
      repair = { previous: raw, problems: parsed.problems.slice(0, 12) };
      continue;
    }

    let spec = parsed.spec;
    const fixes: string[] = [];
    if (!options.bare && task.align) {
      const aligned = task.align(spec, input);
      spec = aligned.spec;
      fixes.push(...aligned.fixes);
    }

    // The model on its own (bare): its answer is used as it is, as a plain integration would.
    const problems = options.bare ? [] : (task.checks ?? []).flatMap((check) => check(spec, input));
    if (problems.length) {
      last = { reason: "failed_checks", problems };
      repairedProblems.push(...problems);
      repair = { previous: raw, problems: problems.slice(0, 12) };
      continue;
    }

    return { ok: true, spec, fixes, missing: task.missing ? task.missing(spec, input) : [], attempts: attempt, repairedProblems };
  }
  return { ok: false, ...last, attempts: maxRepairs + 1 };
}
