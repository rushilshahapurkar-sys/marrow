/**
 * What one logical operation may spend upstream: a count of calls, a weight, how many requests may
 * be in the air at once, and how long the whole operation may take. A fetch charges the budget
 * right before it is sent, so a broken loop cannot spend past the allowance.
 *
 * Units are rough work points, not money. One unit is about 1,000 characters of model or translate
 * input; callers hand in the weight of each request next to where they build it. A request that is
 * charged is never refunded: it may have reached the provider even when the reply was lost. What
 * never reaches the wire (no free slot, no time, no allowance) is charged nothing.
 */

export class BudgetExhausted extends Error {}

export type Limits = { calls: number; units: number; concurrent: number; ms: number };

export const DEFAULT_LIMITS: Limits = { calls: 24, units: 4_000, concurrent: 3, ms: 55_000 };

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

type Waiter = { wake: () => void };

export class Budget {
  private callsLeft: number;
  private unitsLeft: number;
  private running = 0;
  private readonly queue: Waiter[] = [];
  readonly concurrent: number;
  private readonly until: number;
  private readonly now: () => number;

  constructor(limits: Partial<Limits> = {}, now: () => number = Date.now) {
    const all = { ...DEFAULT_LIMITS, ...limits };
    this.callsLeft = all.calls;
    this.unitsLeft = all.units;
    this.concurrent = all.concurrent;
    this.until = now() + all.ms;
    this.now = now;
  }

  get msLeft(): number {
    return Math.max(0, this.until - this.now());
  }

  get callsRemaining(): number {
    return this.callsLeft;
  }

  get unitsRemaining(): number {
    return this.unitsLeft;
  }

  /** Charges one call of `units` weight, or throws. Call it just before dispatch. */
  charge(units: number): void {
    if (this.msLeft <= 0) throw new BudgetExhausted("This step ran out of time.");
    if (this.callsLeft <= 0 || this.unitsLeft < units) throw new BudgetExhausted("This step spent its allowance.");
    this.callsLeft -= 1;
    this.unitsLeft -= units;
  }

  /** Waits for a free slot. `release` must run when the request ends, either way. */
  async enter(): Promise<void> {
    if (this.msLeft <= 0) throw new BudgetExhausted("This step ran out of time.");
    while (this.running >= this.concurrent) {
      if (this.msLeft <= 0) throw new BudgetExhausted("This step ran out of time.");
      await new Promise<void>((done) => this.queue.push({ wake: done }));
    }
    this.running += 1;
  }

  release(): void {
    this.running -= 1;
    this.queue.shift()?.wake();
  }

  /**
   * A signal that trips when the budget's time runs out, or when `outer` does. The caller runs
   * `cancel` when the request settles, so the timer does not hold the event loop open.
   */
  signal(outer?: AbortSignal): { signal: AbortSignal; cancel: () => void } {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(new DOMException("The step ran out of time.", "TimeoutError")), this.msLeft);
    const onOuter = () => ctl.abort(outer?.reason);
    outer?.addEventListener("abort", onOuter, { once: true });
    return {
      signal: ctl.signal,
      cancel: () => {
        clearTimeout(timer);
        outer?.removeEventListener("abort", onOuter);
      },
    };
  }
}

/** Runs `work` over `items`, at most `cap` at a time, in order. Results keep the items' order. */
export async function pool<T, R>(items: T[], cap: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let at = 0;
  const runners = Array.from({ length: Math.min(Math.max(1, cap), items.length) }, async () => {
    while (at < items.length) {
      const i = at++;
      out[i] = await work(items[i]);
    }
  });
  await Promise.all(runners);
  return out;
}

export { sleep };
