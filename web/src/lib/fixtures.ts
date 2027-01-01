/** Synthetic fixtures for tests: made-up documents, provider replies and helpers. Nothing real. */

import type { Asked } from "./spy.ts";

/** A made-up society circular in Marathi and English, the shape the demo PDF holds. */
export const CIRCULAR = `श्री गणेशाय नमः
SUNRISE APARTMENTS RESIDENTS' WELFARE SOCIETY
Circular No. 14/2026-27                     Pune, 18 December 2026

To all flat owners and residents,

The general body meeting held on 10 December 2026 decided the following:

1. Annual maintenance charges of Rs. 6,200 per flat are due on 15 January 2027.
   Pay by UPI or cheque at the society office. A late fee of Rs. 100 applies after the due date.
2. The lift overhaul contractor will work from 20 January 2027 to 22 January 2027.
   The lift will not run on those days.
3. Painting of the exterior begins after the monsoon. The committee will share dates later.
4. Submit Form B to the office by 31 January 2027. One form per flat.

सदस्यांना आठवण करून सांगितले जाते की, देखभाल शुल्क १५ जानेवारी २०२७ रोजी आत असावे.
इतर तक्रारींसाठी कचेरीला भेट द्या.

Secretary
Sunrise Apartments`;

/** ~6,000 characters of the same shape, for cost-amplification tests. */
export function longCircular(target = 6_000): string {
  let text = CIRCULAR;
  let n = 5;
  while (text.length < target) {
    text += `\n${n}. Notice dated 4 March 2027: the water tank is cleaned on 7 March 2027.\n`;
    text += `   नोटीस ४ मार्च २०२७: पाण्याची टाकी ७ मार्च २०२७ रोजी स्वच्छ केली जाईल.\n`;
    n += 1;
  }
  return text.slice(0, target);
}

const ok = (body: unknown, status = 200) => Response.json(body, { status });

/** A /v2/chat/completions reply carrying `content`. */
export function chatReply(content: string): Response {
  return ok({ choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }] });
}

export const PLAN_OK = chatReply(
  JSON.stringify({ title: "Society circular", shape: "list", action: "save_draft", src: "", dst: "" }),
);

/** A /translate reply whose lines do not pair with the request, to force the fallback path. */
export function translateReply(messy: (input: string) => string): (asked: Asked) => Response {
  return ({ body }) => {
    const input = String(JSON.parse(body).input);
    return ok({ translated_text: messy(input) });
  };
}

/** A reply that adds a line to a list, the drift the page has to hold the line on. */
export const addsALine = (input: string) => (input.includes("\n") ? `${input}\n3. Made up` : input);

/** A reply that joins every line into one paragraph. */
export const joinsLines = (input: string) => input.replace(/\n+/g, " ");

/** An /translate reply that keeps the line count, one line per line. */
export const echoesLines = (input: string) => input;
