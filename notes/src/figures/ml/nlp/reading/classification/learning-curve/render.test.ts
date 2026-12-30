import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { render, series } from "./render.ts";

const at = (name: string) => JSON.parse(readFileSync(new URL(`../../../../../../../content/ml/nlp/reading/classification-experiments/${name}`, import.meta.url), "utf8"));
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

test("each point is the mean of the recorded runs, on the same subsets for both models", () => {
  const recorded = [at("results-learning-curve.json").learning_curve.lr_binary, at("tuned.json").binary_mnb_tuned];
  series.forEach((s, i) =>
    s.points.forEach((p) => {
      const runs = recorded[i][p.n].folds;
      assert.equal(runs.length, p.n === 1800 ? 10 : 50);
      assert.ok(Math.abs(p.mean - 100 * mean(runs)) < 1e-9);
    }),
  );
});

test("the plot stays inside its axes", () => {
  for (const s of series) for (const p of s.points) assert.ok(p.mean - p.sd > 50 && p.mean + p.sd < 92);
  assert.ok(!/NaN|undefined/.test(render()));
});
