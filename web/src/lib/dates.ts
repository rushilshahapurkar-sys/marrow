/**
 * Holds dated lists to the document they came from, as src/date_order.blood does: calendar order, and
 * no date lost. With reasoning off the model often misorders dates or skips one.
 */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_NAMES = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];
const NO_DATE = 99_999_999;
const ITEM = /^(?:[-*+] |\d+[.)] )/;
const JOINERS = ["to", "and", "until"];

const monthNumber = (word = "") =>
  word === "sept" ? 9 : Math.max(MONTHS.indexOf(word), MONTH_NAMES.indexOf(word)) + 1;

function numberAt(word: string | undefined, max: number): number {
  const digits = /^(\d{1,4})(?:st|nd|rd|th)?$/.exec(word ?? "")?.[1];
  const n = Number(digits ?? 0);
  return n <= max ? n : 0;
}

/** The year in "5 May 2027", "May 5, 2027" or "5 May to 9 June 2027", where `at` is the first month. */
function yearNear(words: string[], at: number): number {
  let endMonth = 0;
  for (let i = at + 1; i <= at + 4 && i < words.length; i++) {
    const year = numberAt(words[i], 2199);
    // "30 December to 2 January 2028" starts in 2027.
    if (year >= 1900) return endMonth && endMonth < monthNumber(words[at]) ? year - 1 : year;
    const month = monthNumber(words[i]);
    if (month) endMonth = month;
    else if (!JOINERS.includes(words[i]) && !numberAt(words[i], 31)) return 0;
  }
  return 0;
}

/** What a date in text says: the day it lands on, and whether the written form is certain.
    "01/02/2027" could be 1 February or 2 January; Marrow marks such a date instead of guessing
    an obligation out of it. */
export type Stated = { key: number; form: "clear" | "guess" };

const leap = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** Real calendar lengths, so "31 February" is a slip, not a date. */
function daysInMonth(year: number, month: number): number {
  const lengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return month === 2 && leap(year) ? 29 : lengths[month - 1] ?? 0;
}

function valid(year: number, month: number, day: number): boolean {
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

/** Every date `text` names, in reading order. Word dates come first, then ISO and numeric ones;
    order across the two scans is approximate, which sorting does not depend on. */
export function stated(text: string): Stated[] {
  const out: Stated[] = [];
  const words = text.replace(/[-–—]/g, " to ").toLowerCase().match(/[a-z0-9]+/g) ?? [];
  words.forEach((word, i) => {
    const month = monthNumber(word);
    if (!month) return;
    // Days before the month: "31 January", and both of "22 and 23 January".
    const days: number[] = [];
    const near = numberAt(words[i - 1], 31);
    if (near) days.push(near);
    if (JOINERS.includes(words[i - 2] ?? "")) {
      const earlier = numberAt(words[i - 3], 31);
      if (earlier && earlier !== near) days.push(earlier);
    }
    if (!days.length) {
      const after = numberAt(words[i + 1], 31);
      if (after) days.push(after);
    }
    const year = yearNear(words, i);
    for (const day of days.toSorted((a, b) => a - b)) {
      if (year && day && valid(year, month, day)) out.push({ key: year * 10_000 + month * 100 + day, form: "clear" });
    }
  });
  for (const m of text.matchAll(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) {
    const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (valid(year, month, day)) out.push({ key: year * 10_000 + month * 100 + day, form: "clear" });
  }
  for (const m of text.matchAll(/\b(\d{1,2})[/](\d{1,2})[/](\d{2,4})\b/g)) {
    const first = Number(m[1]);
    const second = Number(m[2]);
    const given = Number(m[3]);
    const year = given < 100 ? 2000 + given : given;
    // Day-first when only one reading is possible; when both fit, mark it and read day-first.
    const [day, month] = first > 12 ? [first, second] : second > 12 ? [second, first] : [first, second];
    if (valid(year, month, day)) out.push({ key: year * 10_000 + month * 100 + day, form: first > 12 || second > 12 ? "clear" : "guess" });
  }
  return out;
}

/** Every full date in `text` as yyyymmdd, in reading order, certain or not. */
export function datesIn(text: string): number[] {
  return stated(text).map((s) => s.key);
}

/** The first date a passage is certain about, for sorting and list-shaping. */
const dateKey = (text: string) => stated(text).find((s) => s.form === "clear")?.key ?? NO_DATE;
const lead = (text: string) => text.slice(0, Math.max(text.indexOf(": "), 0));

function sortOneList(lines: string[]): string[] {
  const items: { mark: string; body: string }[] = [];
  let loose = false;
  for (const line of lines) {
    const mark = ITEM.exec(line)?.[0];
    if (mark) items.push({ mark, body: line.slice(mark.length) });
    else if (!line) loose = true;
    else items[items.length - 1].body += `\n${line}`;
  }
  const dated = items.filter((i) => dateKey(i.body) !== NO_DATE).length;
  const led = items.filter((i) => dateKey(lead(i.body)) !== NO_DATE).length;
  const sorted =
    led >= 2 || dated * 2 > items.length ? items.toSorted((a, b) => dateKey(a.body) - dateKey(b.body)) : items;
  return sorted.flatMap((item, i) => [...(loose && i ? [""] : []), `${items[i].mark}${item.body}`]);
}

/** Sorts every top-level list with dates. Items with no date go last, and numbers stay in order. */
export function sortDatedLists(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  for (let at = 0; at < lines.length; ) {
    if (!ITEM.test(lines[at])) {
      out.push(lines[at++]);
      continue;
    }
    const from = at;
    while (
      at < lines.length &&
      (ITEM.test(lines[at]) || /^[ \t]/.test(lines[at]) || (!lines[at] && ITEM.test(lines[at + 1] ?? "")))
    ) at++;
    out.push(...sortOneList(lines.slice(from, at)));
  }
  return out.join("\n");
}

/** 105B sometimes leaves the numbers off, which would show the list as one paragraph. */
function withNumbers(draft: string): string {
  const lines = draft.split("\n");
  if (lines.some((l) => ITEM.test(l))) return draft;
  let n = 0;
  return lines
    .map((line) => {
      const opens = /^\d/.test(line) && lead(line).length <= 40 && dateKey(lead(line)) !== NO_DATE;
      return line && (n || opens) ? `${++n}. ${line}` : line;
    })
    .join("\n");
}

/** Where a sentence ends. A list of dates often opens each line with one, as in "stay outside. 29 January 2027: ...". */
const SENTENCE_END = new RegExp(`(?<=\\.) (?=[A-Z]|\\d{1,2} (?:${MONTH_NAMES.map((m) => m[0].toUpperCase() + m.slice(1)).join("|")}) )`);

/** Splits Document AI text, where lines wrap in mid-sentence and tables are HTML. */
const sentences = (document: string) =>
  document
    .replaceAll("</tr>", "\n\n")
    .split("\n\n")
    .flatMap((block) => block.replaceAll("\n", " ").replace(/<[^>]*>/g, " ").split(SENTENCE_END))
    .map((s) => s.trim().replace(/ {2,}/g, " "));

/** The words of a sentence that tell it apart from other sentences about the same date. */
const tokens = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w.length > 2 && !MONTH_NAMES.includes(w) && !/^\d{4}$/.test(w))
    .toSorted();

/** Whether some line of the draft already holds this sentence's work: it names the date and uses
    every word that tells the sentence apart. Two chores on one day are held apart. */
function heldBy(draftLines: string[], sentence: string, key: number): boolean {
  const want = tokens(sentence);
  if (!want.length) return draftLines.some((line) => stated(line).some((s) => s.key === key));
  return draftLines.some((line) => {
    if (!stated(line).some((s) => s.key === key)) return false;
    const have = new Set(tokens(line));
    return want.every((w) => have.has(w));
  });
}

/** `draft` in calendar order, followed by the document's work it left out, and any date of its
    own the document never names. The draft's own words come first; the document's come back as
    quotations, never as instructions to follow. */
export function checkDates(draft: string, document: string): string {
  const sorted = sortDatedLists(withNumbers(draft));
  const lines = sorted.split("\n");
  // A letter with no dated list holds nothing to check; a list with one date is still checked
  // against the document.
  if (!lines.some((l) => ITEM.test(l) && dateKey(l) !== NO_DATE)) return sorted;
  const draftLines = lines.filter((l) => l && !l.startsWith("#"));
  const missed: { key: number; sentence: string }[] = [];
  for (const sentence of sentences(document)) {
    for (const s of stated(sentence)) {
      // Each sentence is held on its own words, so two chores on one day stay apart.
      if (s.form !== "clear") continue;
      if (!heldBy(draftLines, sentence, s.key)) missed.push({ key: s.key, sentence });
    }
  }
  const out: string[] = [sorted.trimEnd()];
  const left = missed.toSorted((a, b) => a.key - b.key || a.sentence.localeCompare(b.sentence));
  if (left.length) {
    const shown = new Set<string>();
    const quotes: string[] = [];
    for (const m of left) {
      // As a quotation, so no sentence in the document can pose as an instruction of ours.
      const line = `> ${m.sentence.replace(/^[\s>#*+-]+/, "")}`;
      if (shown.has(line)) continue;
      shown.add(line);
      quotes.push(line);
    }
    if (quotes.length) out.push(["## Also in the document", ...quotes].join("\n"));
  }
  const guessed = stated(sorted).filter((s) => s.form === "clear" && !sentences(document).some((sentence) => stated(sentence).some((d) => d.key === s.key)));
  if (guessed.length) {
    const shown = new Set<number>();
    const lines: string[] = ["## Dates to check"];
    for (const g of guessed) {
      if (shown.has(g.key)) continue;
      shown.add(g.key);
      const day = g.key % 100;
      const month = MONTH_NAMES[Math.floor((g.key % 10_000) / 100) - 1];
      lines.push(`- ${day} ${month} ${Math.floor(g.key / 10_000)} is in the draft, but not in the document.`);
    }
    out.push(lines.join("\n"));
  }
  return out.length > 1 ? out.join("\n\n") : sorted;
}
