import assert from "node:assert/strict";
import { test } from "node:test";
import { MARROW_BUILD, provenanceFor } from "./provenance.ts";

test("the build identity names the contribution, not a product promise", () => {
  assert.ok(MARROW_BUILD.includes("contrib/marrow-trust-and-actions"));
});

test("provenance states the checks that ran and never inflates them", () => {
  const made = provenanceFor({
    reading: "extracted by Document AI",
    unverifiedCount: 1,
    actionCount: 3,
    coverage: ["Some pages could not be read."],
    approved: false,
  });
  assert.equal(made.build, MARROW_BUILD);
  assert.equal(made.reading, "extracted by Document AI");
  assert.ok(made.checks.actionEvidence.includes("2 of 3 actions matched"));
  assert.ok(made.checks.actionEvidence.includes("1 not found in the source"));
  assert.ok(made.coverage[0].includes("could not be read"));
  assert.equal(made.approved, false);
  assert.equal(made.refinements, 0);
});
