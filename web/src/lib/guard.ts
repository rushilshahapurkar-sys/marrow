/** What stands between a public page and the Sarvam bill. */
import { boundedBytes } from "./body.ts";
import { AppError } from "./sarvam.ts";

const WINDOW_MS = 10 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
/** Requests one visitor may make in ten minutes. */
const PER_VISITOR = { capture: 12, pulse: 20, translate: 40, speak: 40, refine: 20 };
/** What one request weighs, roughly the upstream calls it can start: a capture reads a document
    and then plans, drafts and maybe names; refine and translate usually run twice; pulse and
    speak run once. */
const WEIGHTS: Record<keyof typeof PER_VISITOR, number> = { capture: 5, pulse: 1, translate: 2, speak: 1, refine: 2 };
/** Weighted work one server instance serves in a day, over all visitors. */
const PER_DAY_UNITS = 1_200;
const MAX_VISITORS = 5000;

type Count = { n: number; until: number };

// shortcut: counts live in one server instance and reset with it, so they slow abuse but don't cap the
// bill. A deployment that runs several processes must wire a real shared store below, or set
// MARROW_SHARED_LIMIT=required to refuse paid calls rather than serve past a limit it can't see.
const counts = new Map<string, Count>();

/** Where counters live. Returns the new total, or null when the store can't be reached. The
    memory store is per process; a real one is a small swap behind this same shape. */
const store = {
  hit(key: string, amount: number, span: number, now: number): number | null {
    const old = counts.get(key);
    const count = old && old.until > now ? { ...old, n: old.n + amount } : { n: amount, until: now + span };
    counts.set(key, count);
    return count.n;
  },
};

/** Whether the counters above are actually shared across every process serving requests. They
    are not, until a real store replaces the memory one. */
export function sharedStoreReady(): boolean {
  return false;
}

export function allow(route: keyof typeof PER_VISITOR, visitor: string, now = Date.now()): boolean {
  if (counts.size > MAX_VISITORS) for (const [key, c] of counts) if (c.until <= now) counts.delete(key);
  // The visitor's own window counts requests, as before; the day's budget counts weight.
  const mine = store.hit(`${route} ${visitor}`, 1, WINDOW_MS, now);
  const day = store.hit("everyone", WEIGHTS[route], DAY_MS, now);
  if (mine === null || day === null) return false;
  return mine <= PER_VISITOR[route] && day <= PER_DAY_UNITS;
}

/** Refuses other sites' pages and visitors who are over the limit. */
export function guard(route: keyof typeof PER_VISITOR, req: Request) {
  const origin = req.headers.get("origin");
  if (!origin || !originOk(origin)) throw new AppError("This only answers its own page.", 403);
  if (process.env.MARROW_SHARED_LIMIT === "required" && !sharedStoreReady()) {
    throw new AppError("This preview needs its shared limit configured before it can spend.", 503);
  }
  if (!allow(route, visitorId(req))) throw new AppError("That's the limit for this preview. Try again in ten minutes.", 429);
}

/**
 * The origins this preview answers its own page from, scheme, host and port all compared. On
 * Vercel the platform names the deployment in VERCEL_URL; anything else an operator lists in
 * MARROW_ALLOWED_ORIGINS, comma apart. The request's own Host header is never trusted: a visitor
 * can send any Host they like.
 */
export function originOk(origin: string): boolean {
  let seen: URL;
  try {
    seen = new URL(origin);
  } catch {
    return false;
  }
  if (seen.protocol !== "https:" && seen.protocol !== "http:") return false;
  const listed = (process.env.MARROW_ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const deployed = process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : [];
  const allowed = [...deployed, ...listed];
  if (!allowed.length) {
    // Outside a deployment, only the page on the same machine may call in.
    return seen.hostname === "localhost" || seen.hostname === "127.0.0.1" || seen.hostname === "[::1]";
  }
  return allowed.some((candidate) => {
    try {
      return seen.origin === new URL(candidate).origin;
    } catch {
      return false;
    }
  });
}

/** Who a request counts as, for the per-visitor limit. On Vercel the platform sets x-real-ip
    itself, so a visitor can't choose it. Away from a deployment there is no trusted address, so
    everyone shares one "local" bucket; the runbook explains a shared store for many processes. */
export function visitorId(req: Request): string {
  if (process.env.VERCEL) return req.headers.get("x-real-ip")?.trim() || "unknown";
  return "local";
}

/** The JSON body of a request, no larger than `max` bytes. */
export async function readJson(req: Request, max = 64_000): Promise<Record<string, unknown>> {
  const text = (await boundedBytes(req, max, "That's too much text for this preview.")).toString("utf8");
  try {
    const got = JSON.parse(text);
    if (got && typeof got === "object" && !Array.isArray(got)) return got;
  } catch {}
  throw new AppError("The request isn't valid JSON.", 400);
}

/** `value` as text of 1 to `max` characters. */
export function text(value: unknown, name: string, max: number): string {
  if (typeof value !== "string" || !value.trim()) throw new AppError(`The ${name} is missing.`, 400);
  if (value.length > max) throw new AppError(`The ${name} is over this preview's ${max} characters.`, 413);
  return value;
}

export function problem(e: unknown): { error: string; status: number } {
  if (e instanceof AppError) return { error: e.message, status: e.status };
  console.error("route", e);
  return { error: "Something broke on our side. Try again.", status: 500 };
}

export function failure(e: unknown): Response {
  const { error, status } = problem(e);
  return Response.json({ error }, { status });
}
