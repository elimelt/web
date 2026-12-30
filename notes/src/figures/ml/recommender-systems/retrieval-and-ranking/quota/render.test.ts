import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "./quota.json" with { type: "json" };
import { GUESSES, render } from "./render.ts";

test("the curves are the averages of the three runs", () => {
  const runs = [0, 1, 2].map((s) =>
    JSON.parse(readFileSync(new URL(`../../../../../../content/ml/recommender-systems/retrieval-and-ranking-experiments/results/pipeline-${s}.json`, import.meta.url), "utf8")));
  assert.deepEqual(runs.map((r) => r.seed), [0, 1, 2]);
  for (const m of ["recent", "pop"] as const)
    data.places.forEach((q, i) => {
      const set = q === 0 ? "als,200" : q === 50 ? `${m},200` : `${m}-q${q}`;
      const mean = runs.reduce((a, r) => a + r.sets[set].trained, 0) / 3;
      assert.ok(Math.abs(mean - data[m][i]) < 1e-4, `${m} ${q}`);
    });
});

test("one of the guesses is right, and the words match the curve", () => {
  assert.ok(GUESSES.includes(Math.round(data.recent[1] * 100)));
  assert.match(render(), new RegExp(`from ${Math.round(data.recent[0] * 100)} to ${Math.round(data.recent[3] * 100)}\\.`));
});
