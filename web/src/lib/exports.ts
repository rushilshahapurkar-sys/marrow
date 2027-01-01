/** What an approved draft can become besides a Markdown file: calendar dates, a table, data, or
    an email someone can send. Everything here is plain text built from the draft alone, and a
    date the document never named never becomes a calendar promise. */

import { stated } from "./dates.ts";
import { draftFileName, proseLines } from "./text.ts";

const parts = (key: number): [number, number, number] => [Math.floor(key / 10_000), Math.floor((key % 10_000) / 100), key % 100];

const pad = (n: number) => `${n}`.padStart(2, "0");

const icsDay = (key: number): string => {
  const [y, m, d] = parts(key);
  return `${y}${pad(m)}${pad(d)}`;
};

const nextDay = (key: number): number => {
  let [y, m, d] = parts(key);
  d += 1;
  const last = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  if (d > last) {
    d = 1;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return y * 10_000 + m * 100 + d;
};

const icsEscape = (text: string) =>
  text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** RFC 5545 folds long lines at 75 octets, continuing with a space. */
function fold(line: string): string[] {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return [line];
  const out: string[] = [];
  let at = 0;
  let take = 75;
  while (at < bytes.length) {
    let end = at + take;
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) end -= 1; // never split a character
    out.push(`${out.length ? " " : ""}${new TextDecoder().decode(bytes.slice(at, end))}`);
    at = end;
    take = 74;
  }
  return out;
}

/** One all-day event per dated action, with no reminders. Quotations from the document and dates
    marked as guesses are left out: a calendar entry is a promise, and Marrow doesn't make those
    from uncertain readings. Answers "" when nothing in the draft is a dated action. */
export function icsFor(title: string, body: string, stamp = new Date()): string {
  const when = stamp.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines: string[] = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Marrow//Draft//EN", "CALSCALE:GREGORIAN"];
  let made = 0;
  for (const line of proseLines(body)) {
    if (line.kind !== "item") continue;
    const day = stated(line.text).find((s) => s.form === "clear");
    if (!day) continue;
    made += 1;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${day.key}-${made}@marrow.local`,
      `DTSTAMP:${when}`,
      `DTSTART;VALUE=DATE:${icsDay(day.key)}`,
      `DTEND;VALUE=DATE:${icsDay(nextDay(day.key))}`,
      `SUMMARY:${icsEscape(line.text)}`,
      "END:VEVENT",
    );
  }
  if (!made) return "";
  lines.push("END:VCALENDAR");
  return lines.flatMap(fold).join("\r\n") + "\r\n";
}

/** Spreadsheet programs run a leading =, +, - or @ as a formula; a leading apostrophe keeps it
    text (Excel and LibreOffice drop the apostrophe on display). Exported for regression tests:
    in `csvFor` every cell starts with its date, so the guard is defense in depth. */
export function csvCell(text: string): string {
  const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
};

/** The draft's dated actions as a table: date, what. */
export function csvFor(body: string): string {
  const rows: string[] = ["date,what"];
  for (const line of proseLines(body)) {
    if (line.kind !== "item") continue;
    const day = stated(line.text).find((s) => s.form === "clear");
    if (!day) continue;
    const [y, m, d] = parts(day.key);
    rows.push(`${csvCell(`${y}-${pad(m)}-${pad(d)}`)},${csvCell(line.text)}`);
  }
  return rows.length > 1 ? `${rows.join("\n")}\n` : "";
}

/** The whole draft as data: the dated actions, the document's own words, and how this build says
    the draft came to be. The reader supplies the provenance facts; nothing is invented here. */
export function jsonFor(title: string, body: string, provenance?: Record<string, unknown>): string {
  const actions: { date?: string; what: string }[] = [];
  const notes: string[] = [];
  for (const line of proseLines(body)) {
    if (line.kind === "item") {
      const day = stated(line.text).find((s) => s.form === "clear");
      if (day) {
        const [y, m, d] = parts(day.key);
        actions.push({ date: `${y}-${pad(m)}-${pad(d)}`, what: line.text });
      } else {
        actions.push({ what: line.text });
      }
    } else if (line.kind === "body" && line.text) notes.push(line.text);
  }
  const payload: Record<string, unknown> = { title, actions, notes };
  if (provenance) payload.provenance = provenance;
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/** A mailto: link with the draft as plain text, cut on a word and short enough for a mail
    program to accept once it is percent-encoded. */
export function mailtoFor(title: string, body: string): string {
  const text = [title.trim(), ...proseLines(body).map((l) => l.text)]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
  let cut = text.slice(0, 600).replace(/\s+\S*$/, "");
  while (encodeURIComponent(cut).length > 1_800 && cut) cut = cut.slice(0, Math.max(0, cut.length - 60)).replace(/\s+\S*$/, "");
  return `mailto:?subject=${encodeURIComponent(title.trim())}&body=${encodeURIComponent(cut)}`;
}

/** Bytes to base64 without the spread operator, which would overflow on long bodies. */
const base64 = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

/** Header text for RFC 5322: CR, LF and NUL would smuggle extra headers, and non-ASCII rides in
    an RFC 2047 encoded word. */
function headerValue(text: string): string {
  const clean = text.replace(/[\r\n\0]+/g, " ").trim();
  return /^[\x20-\x7e]*$/.test(clean) ? clean : `=?UTF-8?B?${base64(clean)}?=`;
}

const foldBase64 = (text: string): string => (text.match(/.{1,76}/g) ?? []).join("\r\n ");

/** A reviewed draft as an RFC 5322 `.eml` draft message: UTF-8 body, base64-encoded so no mail
    transport can mangle Devanagari or line endings, and a header subject that cannot smuggle
    extra headers. Nothing is sent - the file is a draft for the reader's own mail program. */
export function emlFor(title: string, body: string, stamp = new Date()): string {
  const subject = headerValue(title.trim());
  const text = proseLines(body).map((l) => l.text).join("\r\n");
  const encoded = base64(text);
  const date = stamp.toUTCString().replace(/GMT$/, "+0000");
  const id = `${stamp.getTime()}.${Math.floor(stamp.getMilliseconds() * 1000)}@marrow.local`;
  const headers = [
    "From: marrow@local",
    "Subject: " + (subject.length > 76 ? fold(subject).join("\r\n ") : subject),
    `Date: ${date}`,
    `Message-ID: <${id}>`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
  ];
  return `${headers.join("\r\n")}\r\n\r\n${fold(encoded).join("\r\n")}\r\n`;
}

/** The file name each export gets, the same one the Markdown download uses, without its .md. */
export const exportName = (title: string, extension: string): string => `${draftFileName(title).replace(/\.md$/, "")}.${extension}`;
