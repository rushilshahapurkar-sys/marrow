import assert from "node:assert/strict";
import { test } from "node:test";
import { PLAN_OK } from "./fixtures.ts";
import { SarvamSpy } from "./spy.ts";
import { MODEL_105B, translateDraft, draft } from "./sarvam.ts";

test("the spy records where calls went, in order", async (t) => {
  process.env.SARVAM_API_KEY ??= "test";
  const spy = new SarvamSpy(() => PLAN_OK);
  t.mock.method(globalThis, "fetch", spy.fetch);
  const made = await draft("write a checklist", null, MODEL_105B);
  assert.equal(made.title, "Society circular");
  assert.equal(spy.count(), 2);
  assert.deepEqual(spy.calls.map((c) => c.path), ["/v2/chat/completions", "/v2/chat/completions"]);
});

test("a one-line list costs one call for the body and one for the title", async (t) => {
  process.env.SARVAM_API_KEY ??= "test";
  const spy = new SarvamSpy(() => Response.json({ translated_text: "नमूना" }));
  t.mock.method(globalThis, "fetch", spy.fetch);
  await translateDraft({ title: "Dues", body: "1. Pay the maintenance" }, "hi-IN");
  assert.equal(spy.count("/translate"), 2);
  assert.equal(spy.count(), 2);
});
