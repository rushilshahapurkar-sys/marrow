import { failure, guard, problem } from "@/lib/guard";
import { boundedRequest } from "@/lib/body";
import { imageKind, imagePixels, inspectPdf, audioKind, mp3Seconds, mp4Seconds, wavSeconds } from "@/lib/inspect";
import { ASK, ASK_MEMO } from "@/lib/prompts";
import { AppError, draft, FAST_MODEL, MAX_DOCUMENT_CHARS, MODEL_105B, quickBrief, readDocument, transcribe, type Attachment, type Run } from "@/lib/sarvam";
import type { RunEvent } from "@/lib/steps";
import { audioType, clipped, MAX_BODY, MAX_FILE_BYTES, MAX_PROMPT, MAX_TITLE, sortOf } from "@/lib/text";

export const maxDuration = 300;

/** Page objects a PDF shows in plain sight. Ones packed into compressed object streams can't be
    counted here, and a big file of that kind is refused rather than taken on trust. */
const MAX_PAGES = 10;
/** The most pixels one picture may declare before its reading cost is beyond this preview. */
const MAX_PIXELS = 40_000_000;
/** A PDF whose page count is unknowable is trusted only up to this size. */
const MAX_UNCOUNTED_PDF = 2_000_000;
/** The most seconds a recording may claim. Saaras takes 30; the page records at most 29. */
const MAX_AUDIO_SECONDS = 30;

/** The most bytes of one capture request: the file, the form around it, and some room. */
export const MAX_FORM_BYTES = MAX_FILE_BYTES + 100_000;

/** The form's bytes, stopped at `max` even when Content-Length lies about the size. */
export async function boundedForm(req: Request, max: number): Promise<FormData> {
  return (await boundedRequest(req, max, "Files here can be 4 MB. The Mac app takes up to 100 MB.")).formData();
}

async function checkFile(file: File) {
  if (!file.size) throw new AppError("That file is empty.", 400);
  if (file.size > MAX_FILE_BYTES) throw new AppError("Files here can be 4 MB. The Mac app takes up to 100 MB.", 413);
  const { reader } = sortOf(file.name);
  if (reader === "none") throw new AppError("Marrow reads PDFs, images, voice memos and text files.", 415);
  if (reader !== "document" && reader !== "speech") return;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (reader === "speech") {
    const kind = audioKind(bytes);
    if (!kind) throw new AppError("That file doesn't read as a recording. Export it again as .m4a, .mp3 or .wav.", 415);
    const seconds = kind === "wav" ? wavSeconds(bytes) : kind === "mp3" ? mp3Seconds(bytes) : mp4Seconds(bytes);
    // A .wav that doesn't add up is refused rather than sent; the others are only estimated.
    if (kind === "wav" && seconds === null) throw new AppError("That recording can't be read. Export it again as .m4a, .mp3 or .wav.", 415);
    if (seconds !== null && seconds > MAX_AUDIO_SECONDS) throw new AppError(`Recordings here can be ${MAX_AUDIO_SECONDS} seconds long. The Mac app takes longer ones.`, 413);
    return;
  }
  if (imageKind(bytes)) {
    const pixels = imagePixels(bytes);
    if (pixels !== null && pixels > MAX_PIXELS) throw new AppError("Pictures here can be 40 megapixels. The Mac app has no such limit.", 413);
    return;
  }
  const report = inspectPdf(bytes);
  if (!report.isPdf) throw new AppError("That file doesn't read as a PDF or picture. Export it again as a PDF, PNG or JPG.", 415);
  if (report.encrypted) throw new AppError("That PDF is password-protected. Remove the password and try again.", 415);
  if (report.pages !== null && report.pages > MAX_PAGES) throw new AppError(`PDFs here can have ${MAX_PAGES} pages. The Mac app has no page limit.`, 413);
  if (report.pages === null && file.size > MAX_UNCOUNTED_PDF) throw new AppError(`PDFs here can have ${MAX_PAGES} pages, and this one's pages are packed where this preview can't count them. A smaller one is fine; the Mac app has no page limit.`, 413);
}

async function read(file: File, run: Run): Promise<Attachment> {
  const mime = audioType(file.name);
  const plain = sortOf(file.name).reader === "plain";
  const input = `${file.name}, ${Math.ceil(file.size / 1000)} KB`;
  const shown = (text: string) => ({ result: `Read ${text.length} characters`, output: clipped(text, 1500) });
  // The name goes into a prompt, inside quotes.
  const name = file.name.replace(/["<>\p{C}]/gu, "");
  if (mime) {
    const text = await run({ tool: "Saaras", doing: "Listening to the recording", input }, () => transcribe(file, mime), (t) => ({ result: `Heard ${t.split(/\s+/).length} words`, output: t }));
    if (!text.trim()) throw new AppError("No text was found in that file.", 422);
    return { name, text };
  }
  if (plain) {
    const text = await file.text();
    if (!text.trim()) throw new AppError("No text was found in that file.", 422);
    return { name, text };
  }
  // Document AI says when it could read only some pages; that travels as data, not as a sentence.
  const { text, partial } = await run({ tool: "Document AI", doing: `Reading ${file.name}`, input }, () => readDocument(file), ({ text }) => shown(text));
  if (!text.trim()) throw new AppError("No text was found in that file.", 422);
  return { name, text, partial };
}

/** Reads the file if there is one, then drafts. Answers one JSON line per step, so the page can show each. */
export async function POST(req: Request) {
  try {
    guard("capture", req);
    const declared = Number(req.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_FORM_BYTES) throw new AppError("Files here can be 4 MB. The Mac app takes up to 100 MB.", 413);
    const form = await boundedForm(req, MAX_FORM_BYTES).catch((e) => {
      if (e instanceof AppError) throw e;
      throw new AppError("The request isn't a valid form.", 400);
    });
    const given = form.get("prompt");
    const prompt = typeof given === "string" ? given.trim() : "";
    if (prompt.length > MAX_PROMPT) throw new AppError(`Prompts here can be ${MAX_PROMPT} characters.`, 413);
    const file = form.get("file");
    const attached = file instanceof File ? file : null;
    if (!prompt && !attached) throw new AppError("Type what you're putting off, or add a file.", 400);
    if (attached) await checkFile(attached);
    const model = form.get("model") === "deepseek" ? FAST_MODEL : MODEL_105B;
    const fromPulse = form.get("source") === "pulse";

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(out) {
        // A visitor who left closes the stream, and writing to it then throws.
        const tell = (event: RunEvent) => { try { out.enqueue(encoder.encode(`${JSON.stringify(event)}\n`)); } catch {} };
        let calls = 0;
        const run: Run = async ({ tool, doing, input }, work, done) => {
          const id = ++calls;
          const from = performance.now();
          tell({ type: "start", id, tool, doing, input });
          const made = await work();
          tell({ type: "done", id, ms: Math.round(performance.now() - from), ...done(made) });
          return made;
        };
        try {
          const source = attached && await read(attached, run);
          if (req.signal.aborted) return;
          const ask = prompt || (source && audioType(source.name) ? ASK_MEMO : ASK);
          // Only a nicer title depends on the brief, so its failure must not cost the draft.
          const [made, brief] = await Promise.all([
            draft(ask, source, model, run),
            fromPulse && source
              ? run({ tool: "Token Factory", doing: "Naming it for the queue", input: source.name }, () => quickBrief(source.text), (b) => ({ result: `Named it "${clipped(b.title, MAX_TITLE)}"`, output: b.summary })).catch(() => null)
              : null,
          ]);
          const over = source !== null && source.text.length > MAX_DOCUMENT_CHARS;
          const total = source?.text.length ?? 0;
          tell({
            type: "ready",
            title: clipped(brief?.title.trim() || made.title, MAX_TITLE),
            body: clipped(made.body, MAX_BODY - 1),
            summary: brief?.summary ?? "",
            extract: clipped(source?.text ?? "", 20_000),
            partial: source?.partial === true || undefined,
            clipped: over ? { kept: MAX_DOCUMENT_CHARS, total } : undefined,
          });
        } catch (e) {
          tell({ type: "failed", error: problem(e).error });
        } finally {
          try { out.close(); } catch {}
        }
      },
    });
    return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
  } catch (e) {
    return failure(e);
  }
}
