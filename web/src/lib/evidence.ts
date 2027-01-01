/** What the source document actually supports about a draft, stated honestly. A segment is a
    paragraph of the extracted text, counted from zero; nothing here invents page numbers, page
    ranges or confidence scores, because the extract carries none. An action whose words overlap
    with a source passage is "relevant" — the passage discusses something related — but that is
    not the same as "verified": each amount, date and identifier must appear verbatim before a
    claim is verified, and a word overlap alone never proves an entire obligation. */

import { stated } from "./dates.ts";
import { proseLines } from "./text.ts";

export type Segment = { index: number; text: string };

/** The extracted text as paragraph segments, in reading order, without Markdown marks.

    Blank lines separate paragraphs when the extract has them. An extract with no blank line at
    all — a PDF page read line by line — would otherwise be one segment, and against a single
    segment "this is in the source" means almost nothing: any two shared words anywhere in the
    document read as coverage. Each line is then a passage of its own. Splitting a soft-wrapped
    sentence makes support stricter, never looser, which is the safe direction. */
export function sourceSegments(extract: string): Segment[] {
  const rows = extract.replaceAll("</tr>", "\n\n");
  const blocks = rows.includes("\n\n") ? rows.split("\n\n") : rows.split("\n");
  return blocks
    .map((block) => block.replaceAll("\n", " ").replace(/<[^>]*>/g, " ").replace(/ {2,}/g, " ").trim())
    .filter((text) => text.length > 0)
    .map((text, index) => ({ index, text }));
}

export type EvidenceStatus = "relevant" | "unverified";

export type ActionEvidence = {
  what: string;
  status: EvidenceStatus;
  /** Whether every amount, identifier and certain date the action names appears verbatim in the
      source. A relevant action with a wrong amount is not verified. */
  factsVerified: boolean;
  /** Source segments whose words support this action, best first. */
  segments: Segment[];
  /** The dates the action names, as yyyymmdd, certain ones only. */
  dates: number[];
  /** Which of the action's dates appear as certain dates in the source. A date the source
      doesn't state is exactly the kind of mismatch this exists to catch. */
  datesVerified: boolean[];
  /** Money amounts the action names, as written (never normalized). */
  amounts: string[];
  /** Which of the action's amounts appear verbatim in the extract. An amount the source
      doesn't contain is exactly the kind of invented detail this exists to catch. */
  amountsVerified: boolean[];
  /** Account, form or reference identifiers the action names (Form B, A/c 4471, ID 88231). */
  identifiers: string[];
};

/** The words that tell one line apart, lower-cased and significant only. */
const tokens = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097F]+/g, " ")
    .split(" ")
    .filter((w) => w.length > 2 && !/^\d+$/.test(w));

/** Whether `line`'s significant words are covered by `text`'s, and how many overlap. */
function overlap(line: string, text: string): number {
  const have = new Set(tokens(text));
  return tokens(line).filter((w) => have.has(w)).length;
}

/** Money as people write it in Indian paperwork: Rs. 1,870, ₹750, 1,870 rupees. */
const AMOUNT = /(?:rs\.?|₹|inr)\s?\d[\d,]*(?:\.\d+)?|\d[\d,]{2,}(?:\.\d+)?\s?(?:rupees|रुपये)/gi;

/** The amount without the punctuation of the sentence around it. `Rs 7,500, by UPI` matched with
    its comma, but that comma belongs to the sentence; a group separator is always followed by
    another digit, so a trailing one can be taken off without shortening a real number. */
const trimAmount = (found: string): string => found.trim().replace(/[,.]$/, "");

/** Account, form or reference identifiers (Form B, A/c 4471, ID 88231, Receipt 2027/118).

    The keyword must start a word: without that boundary, `no` matched inside "enough" and `id`
    inside "outside", and the review printed those fragments back to the reader as references the
    source supposedly holds — which is worse than printing nothing, because it looks like a
    check that passed. The run after the keyword must also look like a reference and not like
    prose: a real one either carries a number (`4471`, `2027/118`, `88231`) or is a single
    letter (`Form B`), while "form to the office" is neither. A reference with a longer
    alphabetic name is left out rather than guessed at. */
const IDENTIFIER = /(?<![a-z0-9])(?:form|a\/c|account|id|receipt|ref\.?|no\.?)\s?[a-z0-9][a-z0-9/.\-]{0,23}/gi;

/** Whether the payload of a candidate reads as a reference rather than as the next word. */
const looksLikeReference = (matched: string): boolean => {
  const payload = matched.trim().replace(/[.,]$/, "").split(/\s+/).at(-1) ?? "";
  return /[0-9]/.test(payload) || payload.length === 1;
};

/** The identifiers of `text`, each once, in reading order, with no prose fragments. */
function identifiersIn(text: string): string[] {
  const found = (text.match(IDENTIFIER) ?? []).map((m) => m.trim().replace(/[.,]$/, ""));
  return [...new Set(found.filter(looksLikeReference))];
}

/** Every dated, sourced action line of a draft, with the evidence the extract holds for it.
    Draft lines whose words the source never supports are listed too, marked "unverified" -
    a draft can be wrong, and the reader sees that rather than a confident lie. */
export function evidenceFor(draft: string, extract: string): ActionEvidence[] {
  const segments = sourceSegments(extract);
  // Every certain date the source states, so a draft date can be checked against it.
  const sourceDates = new Set(stated(extract).filter((s) => s.form === "clear").map((s) => s.key));
  const out: ActionEvidence[] = [];
  for (const line of proseLines(draft)) {
    if (line.kind !== "item") continue;
    const amounts = [...new Set((line.text.match(AMOUNT) ?? []).map(trimAmount))];
    const amountsVerified = amounts.map((a) => extract.includes(a));
    const identifiers = identifiersIn(line.text);
    const dates = [...new Set(stated(line.text).filter((s) => s.form === "clear").map((s) => s.key))];
    const datesVerified = dates.map((d) => sourceDates.has(d));
    const ranked = segments
      .map((segment) => ({ segment, hits: overlap(line.text, segment.text) }))
      .filter((r) => r.hits >= 2)
      .toSorted((a, b) => b.hits - a.hits)
      .map((r) => r.segment);
    const supported = ranked.length > 0 || (dates.length > 0 && segments.some((s) => stated(s.text).some((d) => d.key === dates[0] && d.form === "clear")));
    const allAmountsOk = amounts.length === 0 || amountsVerified.every((ok) => ok);
    const allRefsOk = identifiers.every((id) => extract.includes(id));
    const allDatesOk = dates.length === 0 || datesVerified.every((ok) => ok);
    const factsVerified = supported && allAmountsOk && allRefsOk && allDatesOk;
    out.push({ what: line.text, status: supported ? "relevant" : "unverified", factsVerified, segments: ranked.slice(0, 3), dates, datesVerified, amounts, amountsVerified, identifiers });
  }
  return out;
}
