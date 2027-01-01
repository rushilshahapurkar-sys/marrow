import assert from "node:assert/strict";
import { test } from "node:test";
import { Budget, BudgetExhausted, DEFAULT_LIMITS, pool } from "./budget.ts";

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const tick = (ms: number) => {
  let now = 0;
  return () => (now += ms);
};

test("a budget charges before dispatch and refuses what it cannot cover", () => {
  const budget = new Budget({ calls: 2, units: 5 }, tick(0));
  budget.charge(2);
  budget.charge(3);
  assert.throws(() => budget.charge(1), BudgetExhausted);
  assert.equal(budget.unitsRemaining, 0);
  assert.equal(budget.callsRemaining, 0);
});

test("a budget runs out of time even with allowance left", () => {
  const budget = new Budget({ ms: 10 }, tick(20));
  assert.throws(() => budget.charge(1), BudgetExhausted);
});

test("at most `concurrent` requests hold a slot, and release wakes the next", async () => {
  const budget = new Budget({ concurrent: 2 }, tick(0));
  const order: string[] = [];
  const hold = async (name: string) => {
    await budget.enter();
    order.push(`start ${name}`);
    await sleep(5);
    budget.release();
    order.push(`end ${name}`);
  };
  await Promise.all([hold("a"), hold("b"), hold("c")]);
  assert.ok(order.indexOf("end a") < order.indexOf("start c") || order.indexOf("end b") < order.indexOf("start c"), order.join(","));
});

test("a budget whose time is up refuses new slots", async () => {
  const budget = new Budget({ concurrent: 1, ms: 10 }, tick(20));
  await assert.rejects(() => budget.enter(), BudgetExhausted);
});

test("a pool keeps results in order and stays under its cap", async () => {
  let live = 0;
  let peak = 0;
  const made = await pool([1, 2, 3, 4, 5], 2, async (n) => {
    live += 1;
    peak = Math.max(peak, live);
    await sleep(2);
    live -= 1;
    return n * 10;
  });
  assert.deepEqual(made, [10, 20, 30, 40, 50]);
  assert.ok(peak <= 2, `peak ${peak}`);
});

test("the defaults are the campaign ceilings", () => {
  assert.equal(DEFAULT_LIMITS.concurrent, 3);
});
