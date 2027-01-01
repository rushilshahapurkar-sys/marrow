import assert from "node:assert/strict";
import { test } from "node:test";
import { parseRunEvent } from "./steps.ts";

test("a step line is read only when it is one of ours", () => {
  assert.deepEqual(parseRunEvent(`{"type":"start","id":1,"tool":"Prism","doing":"Sorting","input":"a.zip"}`), {
    type: "start", id: 1, tool: "Prism", doing: "Sorting", input: "a.zip",
  });
  assert.deepEqual(parseRunEvent(`{"type":"ready","title":"T","body":"B","summary":"S","extract":"E"}`), {
    type: "ready", title: "T", body: "B", summary: "S", extract: "E",
  });
  assert.deepEqual(parseRunEvent(`{"type":"ready","title":"T","body":"B","summary":"S","extract":"E","partial":true,"clipped":{"kept":24000,"total":31000}}`), {
    type: "ready", title: "T", body: "B", summary: "S", extract: "E", partial: true, clipped: { kept: 24000, total: 31000 },
  });
  for (const bad of [
    `{"type":"ready","title":"T","body":"B","summary":"S","extract":"E","partial":"yes"}`,
    `{"type":"ready","title":"T","body":"B","summary":"S","extract":"E","clipped":{"kept":5,"total":2}}`,
  ]) {
    assert.equal(parseRunEvent(bad), null, JSON.stringify(bad));
  }
  for (const bad of [
    ``,
    `not json`,
    `{"type":"start"}`,
    `{"type":"start","id":"1","tool":"Prism","doing":"d","input":"i"}`,
    `{"type":"start","id":1,"tool":"Wallet","doing":"d","input":"i"}`,
    `{"type":"done","id":1}`,
    `{"type":"ready","title":"T","body":"B"}`,
    `{"type":"failed"}`,
    `{"type":"surprise","x":1}`,
    `[1,2]`,
    `null`,
  ]) {
    assert.equal(parseRunEvent(bad), null, JSON.stringify(bad));
  }
});
