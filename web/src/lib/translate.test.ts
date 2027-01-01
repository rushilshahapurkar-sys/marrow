import assert from "node:assert/strict";
import { test } from "node:test";
import { Budget } from "./budget.ts";
import { joinsLines, longCircular } from "./fixtures.ts";
import { SarvamSpy } from "./spy.ts";
import { TRANSLATE_BUDGET, translateDraft } from "./sarvam.ts";

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

test("a 6,000-character draft whose lines all come back mispaired stays inside the ceilings", async (t) => {
  process.env.SARVAM_API_KEY ??= "test";
  let live = 0;
  let peak = 0;
  const spy = new SarvamSpy(async (asked) => {
    live += 1;
    peak = Math.max(peak, live);
    await sleep(2);
    live -= 1;
    return Response.json({ translated_text: joinsLines(String(JSON.parse(asked.body).input)) });
  });
  t.mock.method(globalThis, "fetch", spy.fetch);
  const made = await translateDraft({ title: "Circular", body: longCircular(6_000) }, "hi-IN");
  assert.ok(made.body.trim().length > 0, "the draft came back empty");
  assert.ok(spy.count("/translate") <= 50, `${spy.count("/translate")} calls, ceiling 50`);
  assert.ok(peak <= TRANSLATE_BUDGET.concurrent, `peak ${peak}, ceiling ${TRANSLATE_BUDGET.concurrent}`);
});

test("a spent budget refuses the call instead of fabricating a translation", async (t) => {
  process.env.SARVAM_API_KEY ??= "test";
  const spy = new SarvamSpy(() => Response.json({ translated_text: "नमूना" }));
  t.mock.method(globalThis, "fetch", spy.fetch);
  const before = spy.count();
  await assert.rejects(
    () => translateDraft({ title: "Dues", body: "1. Pay the maintenance" }, "hi-IN", new Budget({ calls: 40, units: 0, concurrent: 3, ms: 50_000 })),
    /expensive/,
  );
  assert.equal(spy.count(), before, "no call went out");
});
