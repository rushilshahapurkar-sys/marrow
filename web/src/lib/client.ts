/** The page's calls to its own API routes. */
import type { Refined } from "./refine.ts";
import type { Made, RunEvent } from "./steps.ts";
import { parseRunEvent } from "./steps.ts";
import type { LangCode } from "./text.ts";

export type Draft = { title: string; body: string };
export type Triage = { route: "auto" | "review" | "snooze"; folder: string; odds: { chore: number; review: number; ignore: number; matters: number } };

async function post(path: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", ...init });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new Error("Can't reach this page's server. Check your connection.");
  }
  if (res.ok) return res;
  const reply = await res.json().catch(() => null);
  throw new Error(reply?.error ?? `The server answered ${res.status}. Try again.`);
}

const json = (body: unknown, signal?: AbortSignal): RequestInit => ({
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
  signal,
});

export const askPulse = async (body: { name: string; size: number; text: string }): Promise<Triage> =>
  (await post("/api/pulse", json(body))).json();

export const translate = async (body: Draft & { to: LangCode }): Promise<Draft> => (await post("/api/translate", json(body))).json();

export const speak = async (text: string, lang: LangCode, signal: AbortSignal): Promise<Blob> =>
  (await post("/api/speak", json({ text, lang }, signal))).blob();

export const refine = async (body: Draft & { request: string; model: string; source: string }): Promise<Refined> =>
  (await post("/api/refine", json(body))).json();

/** Captures, and passes on each step as the server starts and finishes it. */
export async function capture(form: FormData, onEvent: (event: RunEvent) => void, signal?: AbortSignal): Promise<Made> {
  const res = await post("/api/capture", { body: form, signal });
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) throw new Error("The draft broke off, so nothing was queued. Try again.");
    const lines = (rest + value).split("\n");
    rest = lines.pop()!;
    for (const line of lines) {
      const event = parseRunEvent(line);
      // A step line that isn't one of ours means the stream can't be trusted; nothing is queued.
      if (!event) throw new Error("The server's steps didn't make sense, so nothing was queued. Try again.");
      if (event.type === "failed") throw new Error(event.error);
      if (event.type === "ready") return event;
      onEvent(event);
    }
  }
}
