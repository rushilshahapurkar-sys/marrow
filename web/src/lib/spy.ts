/** A fake api.sarvam.ai for `node --test`. Records every call and answers from a script a test sets. */

export type Recorded = { path: string; method: string; body: string; at: number };

export type Asked = { path: string; method: string; body: string };

export type Responder = (asked: Asked, at: number) => Response | Promise<Response>;

export class SarvamSpy {
  readonly calls: Recorded[] = [];
  private readonly answer: Responder;

  constructor(answer: Responder) {
    this.answer = answer;
  }

  /** Install with `t.mock.method(globalThis, "fetch", spy.fetch)`. */
  readonly fetch = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const where = input instanceof Request ? input.url : String(input);
    const path = new URL(where).pathname;
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    const body = typeof init?.body === "string" ? init.body : "";
    const asked: Asked = { path, method, body };
    const at = this.calls.length;
    this.calls.push({ ...asked, at });
    // A fresh copy per call, so one test can replay a canned reply more than once.
    return Promise.resolve(this.answer(asked, at)).then((res) => res.clone());
  };

  /** How many calls went to `path`, or everywhere when no path is given. */
  count(path?: string): number {
    return path ? this.calls.filter((c) => c.path === path).length : this.calls.length;
  }

  /** The JSON bodies sent to `path`, in call order. */
  bodies(path: string): unknown[] {
    return this.calls.filter((c) => c.path === path).map((c) => JSON.parse(c.body || "{}"));
  }
}

/** How many calls were in flight at once, read back from the recorded wall times a test stamps. */
export function peakConcurrent(times: { start: number; end: number }[]): number {
  let live = 0;
  let peak = 0;
  const marks = times
    .flatMap((t) => [
      { at: t.start, kind: 1 },
      { at: t.end, kind: -1 },
    ])
    .sort((a, b) => a.at - b.at || a.kind - b.kind);
  for (const mark of marks) {
    live += mark.kind;
    peak = Math.max(peak, live);
  }
  return peak;
}
