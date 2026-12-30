import assert from "node:assert/strict";
import { test } from "node:test";
import { DEVIATION, EXPECTED, HITS, MOST, SIDE, TARGETS, counts, flagged, pairs, raid } from "./model.ts";
import { START, render, view } from "./render.ts";

const z = (seed: number, percent: number) => (pairs(counts(raid(seed, percent))) - EXPECTED) / DEVIATION;

test("the expected pairs and their spread, as in check.txt", () => {
  assert.equal(EXPECTED.toFixed(1), "249.9");
  assert.equal(DEVIATION.toFixed(1), "15.8");
  const all = Array.from({ length: 4000 }, (_, s) => z(s + 1e6, 0));
  const mean = all.reduce((a, b) => a + b) / all.length;
  const sd = Math.sqrt(all.reduce((a, b) => a + (b - mean) ** 2, 0) / all.length);
  assert.ok(Math.abs(mean) < 0.05 && Math.abs(sd - 1) < 0.05, `${mean} ${sd}`);
});

test("aimed hits add the pairs that they should", () => {
  // Two aimed hits share a square with chance 1/12, two others with 1/576.
  for (const percent of [5, 10, 15]) {
    const a = Math.round((HITS * percent) / 100);
    const extra = ((a * (a - 1)) / 2) * (1 / TARGETS - 1 / (SIDE * SIDE));
    let sum = 0;
    for (let s = 0; s < 2000; s++) sum += pairs(counts(raid(s, percent)));
    assert.ok(Math.abs(sum / 2000 - EXPECTED - extra) < 2.5, `${percent}: ${sum / 2000 - EXPECTED} ${extra}`);
  }
});

test("the share of maps that stand out, as in check.txt", () => {
  for (const [percent, share] of [[5, 0.419], [8, 0.983]]) {
    const n = 4000;
    assert.ok(Math.abs(flagged(percent, n) / n - share) < 4 * Math.sqrt((share * (1 - share)) / n), `${percent}: ${flagged(percent, n) / n}`);
  }
});

test("every state stays on the map and on the line", () => {
  for (let seed = START.seed; seed < START.seed + 30; seed++) {
    for (let p = 0; p <= MOST; p++) {
      const hits = raid(seed, p);
      assert.equal(hits.length, HITS);
      assert.equal(counts(hits).reduce((a, b) => a + b), HITS);
      const v = view(seed, p);
      assert.ok(v.at > 0 && v.at < 100, `${seed} ${p} ${v.pairs}`);
    }
  }
  assert.doesNotMatch(render(), /NaN|undefined/);
});
