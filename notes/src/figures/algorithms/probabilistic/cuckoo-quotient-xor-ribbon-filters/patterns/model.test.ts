import assert from "node:assert/strict";
import test from "node:test";
import { CELLS, KEYS, RUN, SEGMENT, load, rows } from "./model.ts";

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
  const n = load("fuse");
  const middle = n.slice(2, -2);
  assert.ok(Math.abs(n.reduce((a, b) => a + b) * SEGMENT - 3 * KEYS) < 1e-9);
  assert.ok(n[0] < 0.5 * Math.min(...middle) + 0.5 && n.at(-1)! < Math.min(...middle));
  assert.ok(Math.max(n[0], n.at(-1)!) < Math.min(...load("xor")));
});
