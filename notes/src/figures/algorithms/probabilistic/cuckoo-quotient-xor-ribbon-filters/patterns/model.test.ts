import assert from "node:assert/strict";
import test from "node:test";
import { CELLS, KEYS, RUN, SEGMENT, rows } from "./model.ts";

const span = (r: number[]) => r.at(-1)! - r[0];

test("each design's rows obey its rule", () => {
  for (const r of rows("xor")) assert.deepEqual(r.map((c) => Math.floor(c / (CELLS / 3))), [0, 1, 2]);
  for (const r of rows("fuse")) {
    const s = r.map((c) => Math.floor(c / SEGMENT));
    assert.deepEqual(s, [s[0], s[0] + 1, s[0] + 2]);
  }
  for (const r of rows("ribbon")) assert.ok(span(r) < RUN);
  for (const d of ["xor", "fuse", "ribbon"] as const) {
    assert.equal(rows(d).length, KEYS);
    assert.ok(rows(d).flat().every((c) => c >= 0 && c < CELLS));
  }
});

test("the ends of the fuse layout are used less than its middle", () => {
  const n = new Array(CELLS).fill(0);
  for (const c of rows("fuse").flat()) n[c]++;
  const mean = (a: number, b: number) => n.slice(a, b).reduce((x, y) => x + y, 0) / (b - a);
  assert.ok(mean(0, SEGMENT) < 0.6 * mean(2 * SEGMENT, CELLS - 2 * SEGMENT));
  assert.ok(mean(CELLS - SEGMENT, CELLS) < 0.6 * mean(2 * SEGMENT, CELLS - 2 * SEGMENT));
});
