import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { billboards, pilot, sum } from "./render.ts";

// The sweep recorded these totals in one pass; opening.py scored each token anew.
const rows = gunzipSync(readFileSync(new URL("../../../../../../content/ml/nlp/decoding-strategies-experiments/results.jsonl.gz", import.meta.url)))
  .toString().trim().split("\n").map((l) => JSON.parse(l));
const at = (line: number, k: number) => rows.find((r) => r.line === line && r.k === k);
const close = (a: number, b: number, e = 5e-3) => assert.ok(Math.abs(a - b) < e, `${a} and ${b}`);

test("the totals are those the sweep recorded", () => {
  close(sum(pilot.cut.logp), at(462, 100).raw.logp);
  close(sum(pilot.full.logp), at(462, 1).raw.logp);
  close(sum(pilot.blank.logp), at(462, 1).lp_empty);
  close(sum(billboards.copy.logp), at(818, 100).norm.logp);
  close(sum(billboards.full.logp), at(818, 5).norm.logp);
  assert.equal(pilot.cut.text, at(462, 100).raw.text);
  assert.equal(billboards.copy.text, at(818, 100).norm.text);
});

test("what the text says of places in the beam", () => {
  assert.ok(pilot.cut.place!.slice(0, 12).every((p) => p === 1));
  assert.equal(pilot.cut.place!.at(-1), 58);
  assert.equal(billboards.copy.pieces.indexOf("▁has"), 5);
  assert.equal(billboards.copy.place![5], 24);
  // The widest it needs: a beam of 26 keeps every beginning of the copy.
  assert.equal(Math.max(...billboards.copy.place!), 26);
  // Greedy's own text falls to third place once, so that a beam of 2 drops it.
  assert.equal(pilot.full.place![15], 3);
  assert.equal(billboards.copy.place!.at(-1), 1);
  // By token, the copy is only just ahead.
  close(sum(billboards.copy.logp) / billboards.copy.logp.length, -0.296, 5e-4);
  close(sum(billboards.full.logp) / billboards.full.logp.length, -0.3, 5e-4);
  close(Math.exp(sum(pilot.cut.logp) - sum(pilot.full.logp)), 8.3, 0.1);
});
