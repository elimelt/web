// Recorded places against the averages of the full runs, and the drawing
// against the model.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { KEPT, RANKERS, SOURCES, START, bin, counts } from "./model.ts";
import { FIRST, ordinal, readers, render } from "./render.ts";

const run = (s: number) =>
  JSON.parse(readFileSync(new URL(`../../../../../../content/ml/recommender-systems/retrieval-and-ranking-experiments/results/pipeline-${s}.json`, import.meta.url), "utf8"));

test("in every setting 100 dots give the averages of 10,000 readers, three runs", () => {
  const runs = [0, 1, 2].map(run);
  for (const source of SOURCES)
    for (const kept of KEPT) {
      const mean = (w: string) => runs.reduce((a, r) => a + r.sets[`${source},${kept}`][w], 0) / 3;
      for (const ranker of RANKERS) {
        const c = counts(readers, { source, kept, ranker });
        assert.equal(c[0] + c[1] + c[2], 100);
        assert.ok(Math.abs(100 - c[0] - 100 * mean("recall")) <= 0.51, `${source} ${kept} recall`);
        const shown = ranker === "perfect" ? "recall" : ranker === "plain" ? "ease" : "trained";
        assert.ok(Math.abs(c[2] - 100 * mean(shown)) <= 0.51, `${source} ${kept} ${ranker}`);
      }
    }
});

test("a longer list from the same source never loses a reader the shorter one kept", () => {
  for (const r of readers) for (const source of ["als"] as const)
    if (bin(r, { source, kept: 50, ranker: "perfect" }) === 2) assert.equal(bin(r, { source, kept: 200, ranker: "perfect" }), 2);
});

test("the first drawing shows the starting counts", () => {
  const html = render();
  const c = counts(readers, START);
  c.forEach((n, b) => assert.equal(html.split(`class="rw-d${b}`).length - 1, n));
  assert.equal(bin(readers[FIRST], START), 0);
  assert.equal(html.includes("NaN") || html.includes("undefined"), false);
});

test("ordinals", () => assert.deepEqual([1, 2, 3, 4, 11, 12, 21, 112].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "21st", "112th"]));
