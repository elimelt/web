import assert from "node:assert/strict";
import { test } from "node:test";
import { DOTS, totals } from "../two-kinds/model.ts";
import { EDGES, VERTICES, degrees, leaves } from "./model.ts";

test("the drawing is the tree the text describes", () => {
  const letters = "abcdefghij";
  assert.deepEqual(totals(EDGES.map(([u, v]) => letters[u] + letters[v]), letters), { line: "ij", joins: true, pieces: 1, closers: 0 });
  const d = degrees(VERTICES.length, EDGES);
  assert.deepEqual(d.filter((x) => x > 2).sort(), [3, 4]);
  assert.equal(d.filter((x) => x === 1).length, 5);
  assert.equal(leaves(d), 5);
  assert.equal(d.reduce((s, x) => s + x - 2, 0), -2);
});

test("the formula counts the leaves of all 1,296 trees on six vertices", () => {
  const pairs = [...DOTS].flatMap((_, i) => [...DOTS].slice(i + 1).map((_, j): [number, number] => [i, i + 1 + j]));
  let trees = 0;
  for (let mask = 0; mask < 1 << 15; mask++) {
    const edges = pairs.filter((_, k) => (mask >> k) & 1);
    if (edges.length !== 5 || totals(edges.map(([u, v]) => DOTS[u] + DOTS[v])).pieces > 1) continue;
    trees += 1;
    const d = degrees(6, edges);
    const count = d.filter((x) => x === 1).length;
    assert.equal(count, leaves(d));
    assert.ok(count >= 2 + d.filter((x) => x >= 3).length);
  }
  assert.equal(trees, 1296);
});
