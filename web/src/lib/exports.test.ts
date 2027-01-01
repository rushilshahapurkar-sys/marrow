import assert from "node:assert/strict";
import { test } from "node:test";
import { csvCell, csvFor, emlFor, exportName, icsFor, jsonFor, mailtoFor } from "./exports.ts";

const body = "1. 31 January 2027: Submit Form B\n2. 3 May 2027: Pay maintenance\n> Also in the document: keep the receipt";
const long = "1. 31 January 2027: a very long line ".repeat(6);

test("a dated draft becomes all-day events, with no reminders and no guessed dates", () => {
  const ics = icsFor("Society circular", body, new Date(Date.UTC(2026, 11, 30, 12, 0, 0)));
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"), ics);
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 2);
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20270131"), ics);
  assert.ok(ics.includes("DTEND;VALUE=DATE:20270201"), ics);
  assert.ok(ics.includes("SUMMARY:31 January 2027: Submit Form B"), ics);
  assert.ok(!ics.includes("VALARM"), "no reminders");
  assert.ok(!ics.includes("Also in the document"), "quotations are not events");
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  // Every line stays under 75 octets, folded with a leading space.
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, line);
});

test("a draft with nothing dated makes no calendar and no table", () => {
  assert.equal(icsFor("Letter", "Dear landlord,\n\nPlease fix the tap."), "");
  assert.equal(csvFor("Dear landlord,\n\nPlease fix the tap."), "");
});

test("a guessed date is not trusted into a calendar", () => {
  const ics = icsFor("Circular", "1. 01/02/2027: Something dated both ways");
  assert.equal(ics, "");
});

test("a leap day and a year end become the right all-day spans", () => {
  const ics = icsFor("Leap", "1. 29/02/2028: One clear day\n2. 31/12/2027: Year end", new Date(0));
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20280229") && ics.includes("DTEND;VALUE=DATE:20280301"), ics);
  assert.ok(ics.includes("DTEND;VALUE=DATE:20280101"), ics);
});

test("the table is CSV with the usual escaping", () => {
  assert.equal(
    csvFor(body),
    "date,what\n2027-01-31,31 January 2027: Submit Form B\n2027-05-03,3 May 2027: Pay maintenance\n",
  );
  assert.equal(csvFor('1. 3 May 2027: say "hello", twice'), 'date,what\n2027-05-03,"3 May 2027: say ""hello"", twice"\n');
});

test("the data keeps actions and the document's own words apart", () => {
  const made = JSON.parse(jsonFor("Circular", body));
  assert.equal(made.title, "Circular");
  assert.deepEqual(made.actions, [
    { date: "2027-01-31", what: "31 January 2027: Submit Form B" },
    { date: "2027-05-03", what: "3 May 2027: Pay maintenance" },
  ]);
  assert.deepEqual(made.notes, ["Also in the document: keep the receipt"]);
});

test("the email link carries the draft as plain text and stays short", () => {
  const link = mailtoFor("Circular", body);
  assert.ok(link.startsWith("mailto:?subject=Circular&body="), link);
  assert.ok(link.includes(encodeURIComponent("31 January 2027: Submit Form B")));
  const long = mailtoFor("Long", "word ".repeat(600));
  assert.ok(new TextEncoder().encode(long).length < 2_000, "mail programs refuse very long links");
  assert.ok(decodeURIComponent(long).endsWith("word"), "the cut lands on a word boundary");
});

test("exports keep the draft's file name", () => {
  assert.equal(exportName("Reply: to  Landlord!", "ics"), "reply-to-landlord.ics");
  void long;
});

test("a spreadsheet cannot run a leading formula", () => {
  // In csvFor every cell opens with its date, so a leading formula is defense in depth; the
  // escaping itself is what a hostile action line would have to get past.
  assert.equal(csvCell('=HYPERLINK("http://evil.test", "click")'), `"'=HYPERLINK(""http://evil.test"", ""click"")"`);
  // A formula that isn't leading is quoted as ordinary text; Excel only evaluates a leading one.
  const mid = csvFor("1. 3 May 2027: note about =HYPERLINK(\"http://evil.test\")");
  assert.ok(!mid.includes("'="), "no guard needed mid-cell");
});

test("an .eml draft parses as RFC 5322 with an encoded subject and intact Unicode body", () => {
  const eml = emlFor("किराया reminder", body, new Date(Date.UTC(2026, 11, 31, 6, 0, 0)));
  const [head, ...rest] = eml.split("\r\n\r\n");
  const lines = head.split("\r\n");
  assert.ok(lines.includes("MIME-Version: 1.0"), eml);
  assert.ok(lines.some((l) => l.startsWith("Content-Type: text/plain; charset=\"UTF-8\"")));
  assert.ok(lines.some((l) => l.startsWith("Content-Transfer-Encoding: base64")));
  assert.ok(lines.some((l) => l.startsWith("Subject: =?UTF-8?B?")), "non-ASCII subject is an encoded word");
  assert.ok(!/(^|\r\n)Subject:[^\r\n]*\r\nSubject:/m.test(eml), "no header smuggling");
  const bodyText = Buffer.from(rest.join("").replaceAll("\r\n ", ""), "base64").toString("utf8");
  assert.ok(bodyText.includes("31 January 2027: Submit Form B"), bodyText);
});

test("a header injection attempt in the title stays one header", () => {
  const eml = emlFor("Pay\r\nBcc: victim@example.test", "1. 3 May 2027: x");
  const subjects = eml.split("\r\n").filter((l) => l.startsWith("Subject:"));
  assert.equal(subjects.length, 1);
  assert.ok(!eml.split("\r\n").some((l) => l.startsWith("Bcc:")));
});
