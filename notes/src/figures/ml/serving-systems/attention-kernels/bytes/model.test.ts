import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BATCHES, KV_PER_TOKEN, WEIGHTS, reads } from "./model.ts";

const python = JSON.parse(readFileSync(new URL("../../../../../../content/ml/serving-systems/attention-kernels/merge-check.json", import.meta.url), "utf8")).arithmetic;

test("the same bytes as check_merge.py", () => {
  assert.equal(WEIGHTS / 1e9, python.llama3_8b_weight_gb_read_per_step);
  assert.equal(KV_PER_TOKEN, python.llama3_8b_kv_bytes_per_token);
  // With the input embeddings, the model's published 8,030,261,248 parameters.
  assert.equal(WEIGHTS / 2 + 128256 * 4096, 8030261248);
  for (const n of BATCHES) {
    const p = python.gb_read_per_generated_token[n];
    assert.ok(Math.abs(reads(n, false).total / 1e9 - p.total) < 1e-9);
    assert.ok(Math.abs(reads(n, true).total / 1e9 - p.shared_read_once) < 1e-9);
  }
});
