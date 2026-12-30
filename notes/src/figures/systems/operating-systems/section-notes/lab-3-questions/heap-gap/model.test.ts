import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { USED, outcome } from "./model.ts";
import { render, verdict } from "./render.ts";
import { HEAP_CAP, UNIT, replay } from "./umalloc.ts";

// 30 random runs of the compiled umalloc.c with a stub sbrk.
const recorded = JSON.parse(readFileSync(new URL("./recorded.json", import.meta.url), "utf8"));

test("the port returns the addresses and sbrk calls of the C file", () => {
  assert.equal(recorded.length, 30);
  for (const r of recorded) {
    const { heap, results } = replay(r.ops);
    assert.deepEqual(results, r.results);
    assert.deepEqual(heap.sbrkCalls, r.sbrk);
    assert.ok(heap.brk <= HEAP_CAP);
  }
});

test("only the smallest block avoids sbrk, as in the C file", () => {
  // The same calls on the compiled umalloc.c: block freed, calls to sbrk by malloc(24000).
  const c: Array<[number | null, number]> = [[null, 1], [20000, 1], [4000, 1], [2000, 0], [8000, 1], [5000, 1]];
  for (const [freed, calls] of c) assert.equal(outcome(freed).sbrk, calls * 65536, String(freed));
  assert.equal(Math.min(...USED), 2000);
});

test("the strip covers the first 64 KiB in every state", () => {
  for (const freed of [null, ...USED]) {
    const o = outcome(freed);
    assert.equal(o.pieces.reduce((a, p) => a + p.bytes, 0), 65536);
    assert.ok(o.pieces.every((p) => p.bytes % UNIT === 0));
    assert.ok(o.free > 24016);
  }
});

test("the first picture shows the failure", () => {
  assert.match(verdict(null), /26,448 bytes are free, the largest piece is 12,016/);
  assert.match(verdict(2000), /No <code>sbrk/);
  assert.match(render(), /sbrk\(65536\)/);
});
