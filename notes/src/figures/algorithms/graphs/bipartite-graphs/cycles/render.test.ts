// The matchings and covers drawn are valid and have the sizes that
// check_two_sides.py finds by brute force.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cycleWith } from "./render.ts";

const out = readFileSync(new URL("../../../../../../content/algorithms/graphs/bipartite-graphs-experiments/check_two_sides.out", import.meta.url), "utf8");

test("matchings and covers of cycles", () => {
  for (const n of [3, 4, 5, 6]) {
    const l = cycleWith(n);
    const ends = l.matching.flatMap((i) => [i, (i + 1) % n]);
    assert.equal(new Set(ends).size, 2 * l.matching.length);
    for (let i = 0; i < n; i++) assert.ok(l.cover.includes(i) || l.cover.includes((i + 1) % n));
    assert.ok(out.includes(`cycle of ${n}: largest matching ${l.matching.length}, smallest cover ${l.cover.length}`));
  }
});
