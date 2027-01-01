/** What a run tells the page, one JSON line at a time. */
export type Tool = "Document AI" | "Prism" | "Sarvam 105B" | "Token Factory" | "Translate" | "Bulbul" | "Saaras";

/** Where each product is called, shown when a step is opened. */
export const CALLS: Record<Tool, string> = {
  "Document AI": "/doc-ai/v1/job/parse",
  Prism: "/v2/systemone, sarvam-prism",
  "Sarvam 105B": "/v2/chat/completions, sarvam-105b",
  "Token Factory": "/v2/chat/completions, deepseekv4.1-flash-1214",
  Translate: "/translate, sarvam-translate:v1",
  Bulbul: "/text-to-speech, bulbul:v4-flash",
  Saaras: "/speech-to-text, saaras:v4",
};

export type Step = {
  id: number;
  tool: Tool;
  status: "running" | "done" | "failed";
  /** What it is doing, then what came of it. */
  words: string;
  input: string;
  output?: string;
  ms?: number;
};

/** What the reader should know about how the words were got: `partial` when Document AI could
    read only some pages, and `clipped` when the draft was written from the first part only. */
export type Coverage = { partial?: boolean; clipped?: { kept: number; total: number } };
export type Made = { title: string; body: string; summary: string; extract: string } & Coverage;
export type RunEvent =
  | { type: "start"; id: number; tool: Tool; doing: string; input: string }
  | { type: "done"; id: number; ms: number; result: string; output?: string }
  | ({ type: "ready" } & Made & Coverage)
  | { type: "failed"; error: string };

/** The list of steps after one more event. */
export function advance(steps: Step[], event: RunEvent): Step[] {
  if (event.type === "start") return [...steps, { id: event.id, tool: event.tool, status: "running", words: event.doing, input: event.input }];
  if (event.type === "done") return steps.map((s) => (s.id === event.id ? { ...s, status: "done", words: event.result, output: event.output, ms: event.ms } : s));
  if (event.type === "failed") return steps.map((s) => (s.status === "running" ? { ...s, status: "failed" } : s));
  return steps;
}

const isTool = (v: unknown): v is Tool => typeof v === "string" && v in CALLS;
const str = (v: unknown): v is string => typeof v === "string";

/** One NDJSON line as an event, or null when it isn't one of ours. Unknown extra fields ride along. */
export function parseRunEvent(line: string): RunEvent | null {
  let got: unknown;
  try {
    got = JSON.parse(line);
  } catch {
    return null;
  }
  if (!got || typeof got !== "object" || Array.isArray(got)) return null;
  const e = got as Record<string, unknown>;
  switch (e.type) {
    case "start":
      return typeof e.id === "number" && isTool(e.tool) && str(e.doing) && str(e.input)
        ? { type: "start", id: e.id, tool: e.tool, doing: e.doing, input: e.input }
        : null;
    case "done":
      return typeof e.id === "number" && typeof e.ms === "number" && str(e.result) && (e.output === undefined || str(e.output))
        ? { type: "done", id: e.id, ms: e.ms, result: e.result, output: e.output }
        : null;
    case "ready": {
      if (!(str(e.title) && str(e.body) && str(e.summary) && str(e.extract))) return null;
      if (e.partial !== undefined && typeof e.partial !== "boolean") return null;
      let clipped: Coverage["clipped"];
      if (e.clipped !== undefined) {
        const c = e.clipped as Record<string, unknown>;
        if (!c || typeof c.kept !== "number" || typeof c.total !== "number" || c.kept < 0 || c.total < c.kept) return null;
        clipped = { kept: c.kept, total: c.total };
      }
      return { type: "ready", title: e.title, body: e.body, summary: e.summary, extract: e.extract, ...(e.partial !== undefined || e.clipped !== undefined ? { partial: e.partial, clipped } : {}) };
    }
    case "failed":
      return str(e.error) ? { type: "failed", error: e.error } : null;
    default:
      return null;
  }
}

export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
