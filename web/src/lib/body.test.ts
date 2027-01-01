import assert from "node:assert/strict";
import { test } from "node:test";
import { boundedBytes, boundedRequest } from "./body.ts";
import { readJson } from "./guard.ts";

const CAP = 100_000;
const TOO_BIG = "Files here can be 4 MB. The Mac app takes up to 100 MB.";

test("readJson stops reading a body that passes its cap", async () => {
  const big = JSON.stringify({ text: "x".repeat(10_000) });
  const req = new Request("http://localhost/api/x", { method: "POST", headers: { "content-type": "application/json" }, body: big });
  await assert.rejects(() => readJson(req, 1000), /too much/);
  const small = new Request("http://localhost/api/x", { method: "POST", headers: { "content-type": "application/json" }, body: '{"a":"b"}' });
  assert.deepEqual(await readJson(small), { a: "b" });
});

test("a body is read whole when it fits, and stopped when it doesn't", async () => {
  const made = new FormData();
  made.set("prompt", "check the boiler");
  const fit = new Request("http://localhost/api/capture", { method: "POST", body: made });
  const again = await boundedRequest(fit, CAP, TOO_BIG);
  assert.equal((await again.formData()).get("prompt"), "check the boiler");
  const wide = new ReadableStream<Uint8Array>({
    start(out) {
      const chunk = new Uint8Array(65_536).fill(65);
      for (let i = 0; i < 20; i++) out.enqueue(chunk);
      out.close();
    },
  });
  // undici wants duplex when the body is a stream; the DOM types don't know the option.
  const over = new Request("http://localhost/api/capture", { method: "POST", headers: { "content-type": "multipart/form-data; boundary=x" }, body: wide, duplex: "half" } as RequestInit);
  await assert.rejects(() => boundedBytes(over, CAP, TOO_BIG), /Files here can be 4 MB/);
});
