/** Every call to Sarvam. Imported by route handlers only, so the key never reaches the browser. */
import { Budget, BudgetExhausted, pool } from "./budget.ts";
import { checkDates } from "./dates.ts";
import { soundWav } from "./inspect.ts";
import { parseRefined, REFINE_SYSTEM, type Refined } from "./refine.ts";
import * as P from "./prompts.ts";
import type { Tool } from "./steps.ts";
import { audioType, chunks, clipped, lineCount, withMarkers, writtenIn, type LangCode } from "./text.ts";

const API = "https://api.sarvam.ai";
export const MODEL_105B = "sarvam-105b";
export const FAST_MODEL = "deepseekv4.1-flash-1214";
const CALL_TIMEOUT_MS = 60_000;
const DOC_POLL_MS = 1_000;
const DOC_MAX_POLLS = 120;
const MAX_GET_FAILURES = 3;
/** The Mac app drafts from whole documents. A public page needs a ceiling on what one click can cost. */
export const MAX_DOCUMENT_CHARS = 24_000;
const PARTIAL_NOTE = "[Some pages of this document could not be read.]";

/** A failure with words that are safe to show. */
export class AppError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

async function send(path: string, init: RequestInit, spend?: { budget: Budget; units: number }): Promise<Response> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new AppError("This preview has no Sarvam key set, so nothing can run.", 503);
  // One call, at most two retries, and only for the statuses where trying again can help. A
  // validation error or a refused key is never retried.
  const RETRYABLE = new Set([429, 500, 502, 503, 504]);
  for (let attempt = 1; ; attempt++) {
    let held = false;
    try {
      if (spend) {
        await spend.budget.enter();
        held = true;
        spend.budget.charge(spend.units);
      }
      const timer = spend ? spend.budget.signal(init.signal ?? undefined) : undefined;
      let res: Response;
      try {
        res = await fetch(API + path, {
          ...init,
          headers: { ...init.headers, "api-subscription-key": key },
          signal: timer ? timer.signal : AbortSignal.timeout(CALL_TIMEOUT_MS),
        });
      } finally {
        timer?.cancel();
      }
      if (res.ok) return res;
      const body = await res.text().catch(() => "");
      // The server log keeps the status and the reply's length only. A provider error can echo
      // the document that triggered it, so no part of the body belongs in a log.
      console.error("sarvam", path, res.status, `${body.length} chars`);
      if (RETRYABLE.has(res.status) && attempt < 3) {
        const asked = Number(res.headers.get("retry-after"));
        const wait = Math.min(Math.max(Number.isFinite(asked) && asked > 0 ? asked * 1000 : 0, 500 * 2 ** (attempt - 1) + Math.floor(Math.random() * 250)), 5_000);
        // The slot is held while waiting; the wait is bounded, so the cap on live requests holds.
        if (!spend || wait <= spend.budget.msLeft) {
          await pause(wait);
          continue;
        }
      }
      if (body.includes("maximum limit of 30 seconds")) throw new AppError("Recordings here can be 30 seconds long. The Mac app takes longer ones.", 413);
      if (body.includes("Failed to read the file")) throw new AppError("That file can't be read. Export it again, as .m4a, .mp3 or .wav for sound.", 422);
      if (res.status === 401 || res.status === 403) throw new AppError("Sarvam refused this preview's key.", 503);
      if (res.status === 429) throw new AppError("Sarvam is busy. Wait a minute and try again.", 503);
      throw new AppError(`Sarvam couldn't do that (${res.status}). Try again.`);
    } catch (e) {
      if (e instanceof AppError) throw e;
      if (e instanceof BudgetExhausted) throw new AppError("That grew too expensive for this preview. Try again.", 429);
      if (init.signal?.aborted) throw e;
      console.error("sarvam", path, (e as Error).name);
      throw new AppError("Sarvam didn't answer. Try again.", 504);
    } finally {
      if (held) spend?.budget.release();
    }
  }
}

const postJson = async (path: string, body: unknown) =>
  (await send(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();

const badReply = () => new AppError("Sarvam's reply didn't make sense. Try again.");

// --- 105B and Token Factory ---

async function complete(model: string, system: string, user: string, schema?: { name: string; schema: string }, effort: "none" | "low" = "none"): Promise<string> {
  const reply = await postJson("/v2/chat/completions", {
    model,
    // "none" turns reasoning off.
    reasoning_effort: effort,
    // Reasoning is counted in the reply's length.
    max_tokens: effort === "none" ? 4096 : 12_288,
    messages: [{ role: "system", content: system }, { role: "user", content: user }],
    ...(schema && {
      response_format: { type: "json_schema", json_schema: { name: schema.name, strict: true, schema: JSON.parse(schema.schema) } },
    }),
  });
  const choice = reply?.choices?.[0];
  if (!choice) throw badReply();
  // A reply without a stop marker may simply have run out of room; it is not a finished draft.
  if (choice.finish_reason !== "stop") throw new AppError("The draft stopped early, so nothing was queued. Try again.");
  const content = choice?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw badReply();
  return content.replace(/^(?:[ \t\r]*\n)+/, "");
}

/** A JSON object whose `keys` are all strings. */
function parseStrings<K extends string>(text: string, keys: K[]): Record<K, string> {
  let got: Record<string, unknown>;
  try {
    got = JSON.parse(text);
  } catch {
    throw badReply();
  }
  if (!got || keys.some((k) => typeof got[k] !== "string")) throw badReply();
  return got as Record<K, string>;
}

/** Wraps one Sarvam call, so a route can time it and show it. */
export type Run = <T>(call: { tool: Tool; doing: string; input: string }, work: () => Promise<T>, done: (made: T) => { result: string; output?: string }) => Promise<T>;
const quietly: Run = (_call, work) => work();

export type Attachment = { name: string; text: string; partial?: boolean };
export type Draft = { title: string; body: string };

/** Plans the work, then writes it, with the same prompts and rules as src/drafter.blood. */
export async function draft(prompt: string, attached: Attachment | null, model: string, run: Run = quietly): Promise<Draft> {
  const text = attached && clipped(attached.text, MAX_DOCUMENT_CHARS);
  const document = attached ? `<document path="${attached.name}">\n${text}\n</document>` : "";
  const tool = writer(model);
  const input = attached ? `The request and ${attached.name}` : "The request";
  const plan = await run(
    { tool, doing: "Planning the work", input },
    async () => {
      const made = parseStrings(await complete(model, P.PLAN_SYSTEM, document ? `${prompt}\n\n${document}` : prompt, { name: "plan", schema: P.PLAN_SCHEMA }), ["title", "shape", "action"]);
      // The plan's shape decides how the draft is written; anything else is not a plan.
      if (made.shape !== "list" && made.shape !== "prose") throw badReply();
      return made;
    },
    (made) => ({ result: made.shape === "list" ? "Planned a list" : "Planned a letter or message", output: JSON.stringify(made, null, 2) }),
  );
  if (plan.action !== "save_draft") throw new AppError("Moving files needs the Mac app. This preview drafts text.", 422);
  if (!plan.title.trim()) throw badReply();
  const isList = plan.shape === "list";
  const isMemo = !!attached && !!audioType(attached.name);
  const rules = isList
    ? P.LIST_RULES + (isMemo ? P.MEMO_OPENING : P.DOCUMENT_OPENING)
    : P.PROSE_RULES + (isMemo ? "" : P.REPLY_RULES) + P.PROSE_ENDING;
  const task = document ? `${document}\n\n${prompt}\n\n${rules}` : isList ? prompt : `${prompt}\n\n${P.PROSE_ENDING}`;
  const body = await run(
    { tool, doing: "Writing the draft", input },
    () => complete(model, P.DRAFT_SYSTEM + (isList ? P.LIST_SHAPE : P.PROSE_SHAPE), task),
    (made) => ({ result: `Wrote ${made.split(/\s+/).length} words` }),
  );
  return { title: plan.title.trim(), body: attached && isList ? checkDates(body, text!) : body };
}

export const writer = (model: string): Tool => (model === FAST_MODEL ? "Token Factory" : "Sarvam 105B");

/** Changes an open draft, or answers a question about it. */
export async function refine(request: string, open: Draft & { source: string }, model: string): Promise<Refined> {
  const source = open.source ? `<document>\n${open.source}\n</document>\n\n` : "";
  const user = `${source}<draft title=${JSON.stringify(open.title)}>\n${open.body}\n</draft>\n\n<request>\n${request}\n</request>`;
  // Without reasoning, 105B mostly keeps items it was told to drop. With reasoning and a JSON schema it returns empty drafts.
  const made = parseRefined(await complete(model, REFINE_SYSTEM, user, undefined, model === MODEL_105B ? "low" : "none"));
  if (!made) throw badReply();
  return made;
}

/** A queue title and one line on what the file is, from Token Factory. */
export async function quickBrief(text: string): Promise<{ title: string; summary: string }> {
  const reply = await complete(FAST_MODEL, P.BRIEF_SYSTEM, clipped(text, 6000), { name: "brief", schema: P.BRIEF_SCHEMA });
  return parseStrings(reply, ["title", "summary"]);
}

// --- Document AI ---

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Reads a job, riding out a few network failures in a row. Reading costs nothing, unlike starting a job. Only the "didn't answer" failure is ridden out: a refused key, a bad reply or a spent budget is not worth a second try. */
async function getPatiently(path: string) {
  for (let failures = 1; ; failures++) {
    try {
      return await (await send(path, {})).json();
    } catch (e) {
      if (!(e instanceof AppError) || e.status !== 504 || failures >= MAX_GET_FAILURES) throw e;
      await pause(DOC_POLL_MS);
    }
  }
}

type DocBlock = { text: string; reading_order: number };

export async function readDocument(file: Blob): Promise<{ text: string; partial: boolean }> {
  const form = new FormData();
  form.set("digital_text", "true");
  // Sarvam looks at the content, not the name, so the real file name stays private.
  form.set("file", file, "document");
  const { job_id: id } = await (await send("/doc-ai/v1/job/parse", { method: "POST", body: form })).json();
  if (typeof id !== "string" || !/^[a-z0-9_-]+$/.test(id)) throw badReply();
  for (let poll = 0; ; poll++) {
    if (poll === DOC_MAX_POLLS) throw new AppError("Reading the file took too long. Try a shorter one.", 504);
    await pause(DOC_POLL_MS);
    const { status } = await getPatiently(`/doc-ai/v1/job/${id}/status`);
    if (status === "completed" || status === "partially_completed") break;
    if (status === "failed" || status === "rejected") throw new AppError("Document AI couldn't read that file.", 422);
  }
  const results = await getPatiently(`/doc-ai/v1/job/${id}/results`);
  const docs: { partial?: boolean; pages: { blocks: DocBlock[] }[] }[] = results?.documents ?? [];
  const parts = docs
    .flatMap((d) => d.pages.flatMap((p) => p.blocks.toSorted((a, b) => a.reading_order - b.reading_order)))
    .map((b) => b.text.trim())
    .filter(Boolean);
  if (!parts.length) throw new AppError("No text was found in that file.", 422);
  // The partial flag is data the queue and the page can show, not a sentence in the extract.
  const partial = results.status === "partially_completed" || docs.some((d) => d.partial) === true;
  return { text: parts.join("\n\n"), partial };
}

// --- Saaras ---

export async function transcribe(file: Blob, mime: string): Promise<string> {
  const form = new FormData();
  form.set("model", "saaras:v4");
  form.set("mode", "transcribe");
  form.set("file", new Blob([file], { type: mime }), "document");
  const { transcript } = await (await send("/speech-to-text", { method: "POST", body: form })).json();
  if (typeof transcript !== "string") throw badReply();
  if (!transcript.trim()) throw new AppError("No speech was heard in that recording.", 422);
  return transcript.trim();
}

// --- Prism ---

export type Facts = { file_name: string; kind: string; size_bytes: number; text: string };
export type Verdict = { chore: number; review: number; ignore: number; matters: number };
export type Route = "auto" | "review" | "snooze";

/** How far the three route odds may drift from summing to one and still be a distribution. */
const SUM_TOLERANCE = 0.02;
/** How far a sure answer must lead the runner-up before a file moves without asking. */
const MARGIN = 0.2;

/** src/prism.blood: anything that isn't clearly a chore or clearly noise goes to the person.
    Odds that don't add up are not a distribution, so they never move a file; they go to review. */
export function gate(v: Verdict): Route {
  if (Math.abs(v.chore + v.review + v.ignore - 1) > SUM_TOLERANCE) return "review";
  if (v.chore >= 0.9 && v.matters <= 0.2 && v.chore - v.review >= MARGIN) return "auto";
  if (v.ignore >= 0.9 && v.matters <= 0.2 && v.ignore - v.chore >= MARGIN) return "snooze";
  return "review";
}

export async function triage(state: Facts): Promise<Verdict> {
  const reply = await postJson("/v2/systemone", { model: "sarvam-prism", state, questions: JSON.parse(P.QUESTIONS) });
  const odds = reply?.answers?.route?.probabilities;
  const v = { chore: odds?.chore, review: odds?.review, ignore: odds?.ignore, matters: reply?.answers?.matters?.noul };
  if (Object.values(v).some((p) => typeof p !== "number" || !(p >= 0 && p <= 1))) throw badReply();
  return v;
}

// --- Translate ---

async function translateChunk(input: string, from: LangCode, to: LangCode, budget: Budget): Promise<string> {
  if (from === to) return input;
  // One unit per ~1,000 characters of input, at least one.
  const units = Math.max(1, Math.ceil([...input].length / 1000));
  const reply = await (await send("/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "sarvam-translate:v1",
      mode: "formal",
      input,
      source_language_code: from,
      target_language_code: to,
    }),
  }, { budget, units })).json();
  if (typeof reply?.translated_text !== "string" || !reply.translated_text.trim()) throw badReply();
  return reply.translated_text.trim();
}

/** A passage as blocks of at most `per` non-empty lines, empty lines riding along with their block. */
function lineBlocks(core: string, per: number): string[] {
  const blocks: string[] = [];
  let block: string[] = [];
  let filled = 0;
  for (const line of core.split("\n")) {
    block.push(line);
    if (line.trim()) filled += 1;
    if (filled >= per) {
      blocks.push(block.join("\n"));
      block = [];
      filled = 0;
    }
  }
  if (block.length) blocks.push(block.join("\n"));
  return blocks;
}

/** A list short enough that redoing it line by line stays bounded. */
const MAX_SINGLE_LINES = 12;

/** Translates a passage. Translate sometimes adds an item of its own to a list, so a reply with other lines than the passage is done again — in small blocks, never one call per line. */
async function translateLines(core: string, from: LangCode, to: LangCode, budget: Budget): Promise<string> {
  const whole = withMarkers(core, await translateChunk(core, from, to, budget));
  if (lineCount(whole) === lineCount(core)) return whole;
  if (lineCount(core) <= MAX_SINGLE_LINES) {
    const lines = await pool(core.split("\n"), budget.concurrent, async (line) =>
      line.trim() ? withMarkers(line, (await translateChunk(line, from, to, budget)).replace(/\s*\n\s*/g, " ")) : line);
    return lines.join("\n");
  }
  // Long passages are redone a block at a time, in order. A block whose reply still doesn't pair
  // up is left as it came back rather than retried forever; the drift is shown to the reader.
  const blocks = lineBlocks(core, 8);
  const made: string[] = [];
  for (const block of blocks) made.push(withMarkers(block, await translateChunk(block, from, to, budget)));
  return made.join("\n");
}

/** What one open draft's translation may spend. Calls bind first: the batching fallback for a
    6,000-character draft ends near 25 calls and 50 units, and retries may spend the rest. */
export const TRANSLATE_BUDGET = { calls: 40, units: 60, concurrent: 3, ms: 50_000 };

export async function translateDraft({ title, body }: Draft, to: LangCode, spend?: Budget): Promise<Draft> {
  const budget = spend ?? new Budget(TRANSLATE_BUDGET);
  // Taken from the text, because a wrong source language comes back as English without an error.
  const from = writtenIn(body);
  const parts = await pool(chunks(body, 1800), budget.concurrent, async (chunk) => {
    const core = chunk.trim();
    if (!core) return chunk;
    const start = chunk.indexOf(core);
    const text = await translateLines(core, from, to, budget);
    return chunk.slice(0, start) + text + chunk.slice(start + core.length);
  });
  const heading = await translateChunk(title, writtenIn(title), to, budget);
  return { title: heading, body: parts.join("") };
}

// --- Bulbul ---

/** src/bulbul.blood: a voice made for each language. */
export const VOICES: Record<LangCode, string> = {
  "en-IN": "simran_en_narration",
  "hi-IN": "shilpa_hi_narration",
  "mr-IN": "ritu_mr_narration",
  "ta-IN": "meenakshi_ta_narration",
  "te-IN": "lavanya_te_narration",
  "kn-IN": "chaitra_kn_narration",
  "ml-IN": "nimisha_ml_companion",
  "bn-IN": "roopa_bn_conversational",
  "gu-IN": "pooja_gu_conversational",
  "pa-IN": "harpreet_pa_narration",
  "od-IN": "debasish_or_narration",
};

/** One piece of a draft as a WAV file. */
export async function speak(text: string, lang: LangCode): Promise<Buffer<ArrayBuffer>> {
  const reply = await postJson("/text-to-speech", { model: "bulbul:v4-flash", text, language_code: lang, speaker: VOICES[lang] });
  const wav = Buffer.from(String(reply?.audios?.[0] ?? ""), "base64");
  // A header that only claims to be sound plays as silence or noise; the chunks must add up.
  if (!soundWav(wav)) throw badReply();
  return wav;
}
