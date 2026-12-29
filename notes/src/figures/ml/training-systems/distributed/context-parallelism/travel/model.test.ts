import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { N, QUERY_HEADS, SHARING, received } from "./model.ts";

// Bytes that four processes received, recorded by cp_measure.py: 8 query heads,
// 4 key heads, 1,024 tokens, heads of 16 numbers of 8 bytes.
const recorded = JSON.parse(readFileSync(new URL("../../../../../../../content/ml/training-systems/distributed/context-parallelism/raw/measure.json", import.meta.url), "utf8"));
const PIECE = (1024 / 4) * 16 * 8;
const forward = (scheme: string): number => {
  const run = recorded.results.find((r: { scheme: string; mask: string; dtype: string }) => r.scheme === scheme && r.mask === "causal" && r.dtype === "float64");
  const bytes = run.recv_bytes_per_rank[1] as Record<string, number>;
  return Object.entries(bytes).reduce((a, [k, v]) => a + (/^fwd|_fwd$/.test(k) ? v : 0), 0);
};

test("two query heads per key head: the pieces are the bytes that were recorded", () => {
  // The run had 8 query heads and the drawing has 16.
  for (const [scheme, name] of [["keys", "ring"], ["keys", "allgather"], ["heads", "ulysses"]] as const) {
    assert.equal((received(scheme, 2) / (QUERY_HEADS / 8)) * PIECE, forward(name), name);
  }
});

test("the ratio is (g + 1) / N", () => {
  for (const g of SHARING) assert.equal(received("heads", g) / received("keys", g), (g + 1) / N);
  assert.deepEqual(SHARING.map((g) => [received("keys", g), received("heads", g)]), [[96, 48], [48, 36], [24, 30]]);
});
