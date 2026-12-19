/**
 * Grounding: a value the model says it read must really be in the source text.
 * Numbers are compared as numbers, whatever the notation (1.234,50 / 1,234.50 / 1234.5 / € 12,-).
 */

/** Every number written in a text, in both common decimal notations where a string is ambiguous. */
export function numbersIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/(?<![\d.,])\d{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{1,2}|,-)?(?![\d])|(?<![\d.,])\d+(?:[.,]\d+)?/gu)) {
    for (const n of readings(m[0].replace(/,-$/u, ""))) out.push(n);
  }
  return out;
}

function readings(raw: string): number[] {
  const s = raw.replace(/\s/gu, "");
  const values = new Set<number>();
  const asDecimal = (str: string, dec: "." | ",") => {
    const thousands = dec === "." ? "," : ".";
    const v = Number(str.split(thousands).join("").replace(dec, "."));
    if (Number.isFinite(v)) values.add(v);
  };
  asDecimal(s, ".");
  asDecimal(s, ",");
  return [...values];
}

/** Is this number written in the text (to the cent)? */
export function isGroundedNumber(value: number, text: string, numbers = numbersIn(text)): boolean {
  return numbers.some((n) => Math.abs(n - value) < 0.005);
}

/** Is this code or term written in the text (case-insensitive, ignoring spaces and dashes)? */
export function isGroundedTerm(term: string, text: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[\s\-_/.]/gu, "");
  const t = norm(term);
  return t.length > 0 && norm(text).includes(t);
}

/**
 * The line of the source text that a value comes from, so every outcome can point at its evidence.
 * Tries each term in order (a code, a description, a number) and returns the first line that contains it, trimmed.
 */
export function sourceLine(text: string, ...terms: (string | number | null | undefined)[]): string | null {
  const lines = text.split(/\r?\n/u).map((l) => l.trim()).filter(Boolean);
  const norm = (s: string) => s.toLowerCase().replace(/[\s\-_/.]+/gu, "");
  for (const term of terms) {
    if (term === null || term === undefined || term === "") continue;
    if (typeof term === "number") {
      const hit = lines.find((l) => isGroundedNumber(term, l));
      if (hit) return hit;
    } else {
      const hit = lines.find((l) => norm(l).includes(norm(term)));
      if (hit) return hit;
    }
  }
  return null;
}
