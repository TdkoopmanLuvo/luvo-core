/** Dates written plainly in Dutch or English text, for luvo-core tasks that must not rest on the model's reading. */

const DAYS = ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"];
const DAYS_EN = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "m(?:aa)?rt|mar", "apr", "mei|may", "jun", "jul", "aug", "sep", "o[kc]t", "nov", "dec"];

export function weekday(iso: string): string { return DAYS_EN[new Date(`${iso}T12:00:00Z`).getUTCDay()]!; }
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
/** The first date on or after today with that month and day. */
function nextOccurrence(today: string, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const y = Number(today.slice(0, 4));
  const a = iso(y, m, d);
  return a >= today ? a : iso(y + 1, m, d);
}

/**
 * Dates written plainly in the message, in the order they appear: "12 januari", "12 jan 2027", "12-1", "12/1/2027",
 * "morgen", "overmorgen", and a weekday name ("vrijdag" = the next one). Relative phrases like "over twee weken" are
 * left to the model.
 */
export function datesIn(text: string, today: string): string[] {
  return datesAt(text, today).map((f) => f.date);
}

/** As datesIn, with where each date starts in the text. */
export function datesAt(text: string, today: string): { at: number; date: string; text: string }[] {
  const t = text.toLowerCase();
  const found: { at: number; date: string; text: string }[] = [];
  const monthRe = new RegExp(`\\b(\\d{1,2})\\s*(${MONTHS.join("|")})[a-z]*(?:\\s+(20\\d{2}))?`, "gu");
  for (const m of t.matchAll(monthRe)) {
    const month = MONTHS.findIndex((p) => new RegExp(`^(?:${p})`, "u").test(m[2]!)) + 1;
    const date = m[3] ? iso(Number(m[3]), month, Number(m[1])) : nextOccurrence(today, month, Number(m[1]));
    if (date) found.push({ at: m.index!, date, text: m[0] });
  }
  const monthFirst = new RegExp(`\\b(${MONTHS.join("|")})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(20\\d{2}))?`, "gu");
  for (const m of t.matchAll(monthFirst)) {
    if (found.some((f) => Math.abs(f.at - m.index!) < 4)) continue;
    const month = MONTHS.findIndex((p) => new RegExp(`^(?:${p})`, "u").test(m[1]!)) + 1;
    const date = m[3] ? iso(Number(m[3]), month, Number(m[2])) : nextOccurrence(today, month, Number(m[2]));
    if (date) found.push({ at: m.index!, date, text: m[0] });
  }
  for (const m of t.matchAll(/\b(\d{1,2})[-/](\d{1,2})(?:[-/](20\d{2}))?\b/gu)) {
    // "2-3 dagen" is a duration, not 2 March.
    if (/^\s*(dag|day|week|nacht|night)/u.test(t.slice(m.index! + m[0].length))) continue;
    const date = m[3] ? iso(Number(m[3]), Number(m[2]), Number(m[1])) : nextOccurrence(today, Number(m[2]), Number(m[1]));
    if (date) found.push({ at: m.index!, date, text: m[0] });
  }
  for (const m of t.matchAll(/\b(overmorgen|morgen)\b/gu)) found.push({ at: m.index!, date: addDays(today, m[1] === "morgen" ? 1 : 2), text: m[0] });
  const todayDow = new Date(`${today}T12:00:00Z`).getUTCDay();
  for (const [i, name] of DAYS.entries()) {
    for (const m of t.matchAll(new RegExp(`\\b${name}\\b`, "gu"))) {
      // Skip a weekday that only names a date written next to it ("vrijdag 12 januari").
      if (/^\s*\d/u.test(t.slice(m.index! + name.length))) continue;
      found.push({ at: m.index!, date: addDays(today, ((i - todayDow + 7) % 7) || 7), text: m[0] });
    }
  }
  return found.sort((a, b) => a.at - b.at);
}


const NUMBER_WORDS: Record<string, number> = { een: 1, één: 1, a: 1, one: 1, twee: 2, two: 2, drie: 3, three: 3, vier: 4, four: 4, vijf: 5, five: 5, zes: 6, six: 6, zeven: 7, seven: 7, acht: 8, eight: 8, negen: 9, nine: 9, tien: 10, ten: 10, elf: 11, twaalf: 12, veertien: 14 };

/**
 * A trip length written in the message, in days: "5 dagen", "voor een week", "twee weken", "for 3 days",
 * "4 nachten" (nights count as days). For "2-3 dagen" the longer one. null when none or when they disagree.
 */
export function durationIn(text: string): number | null {
  const t = text.toLowerCase();
  const found = new Set<number>();
  const re = /(?:^|[^\d-])(\d{1,2}|een|één|a|one|twee|two|drie|three|vier|four|vijf|five|zes|six|zeven|seven|acht|eight|negen|nine|tien|ten|elf|twaalf|veertien)\s*(dagen|dag|days|day|nachten|nacht|nights|night|weken|week|weeks)\b/gu;
  for (const m of t.matchAll(re)) {
    // Not a count of suitcases or a distance ("2 koffers" never matches; "1 dag" does).
    const n = /^\d+$/u.test(m[1]!) ? Number(m[1]) : NUMBER_WORDS[m[1]!]!;
    found.add(/^(weken|week|weeks)$/u.test(m[2]!) ? n * 7 : n);
  }
  return found.size === 1 ? [...found][0]! : null;
}
