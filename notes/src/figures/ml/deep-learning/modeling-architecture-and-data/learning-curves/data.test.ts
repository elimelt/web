import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { ACROSS, series } from "./render.ts";

const url = new URL("../../../../../../content/ml/deep-learning/modeling-architecture-and-data-experiments/", import.meta.url);
const runs = readFileSync(new URL("learning_curves.jsonl", url), "utf8").trim().split("\n").map((l) => JSON.parse(l));

test("the figure draws the results in the experiments folder", () => {
  assert.deepEqual(data, JSON.parse(readFileSync(new URL("learning_curves.json", url), "utf8")));
});

test("each point is the mean of five runs at the learning rate with the least validation error", () => {
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  for (const p of data.points) {
    const mine = runs.filter((r) => r.kind === p.kind && r.shuffled === p.shuffled && r.n === p.n);
    const rates = [...new Set(mine.map((r) => r.rate))].map((rate) => mine.filter((r) => r.rate === rate));
    assert.deepEqual(rates.map((r) => r.length), [5, 5, 5]);
    const best = rates.reduce((a, b) => (mean(a.map((r) => r.valid)) <= mean(b.map((r) => r.valid)) ? a : b));
    assert.ok(Math.abs(mean(best.map((r) => r.test)) - p.error) < 1e-12);
  }
});

test("the sideways reading lies on the other curve", () => {
  for (const [name, a] of Object.entries(ACROSS)) {
    const shuffled = name === "shuffled";
    const target = series(a.few, shuffled).find((p) => p.n === a.n)!.error;
    const other = series(a.few === "conv" ? "full" : "conv", shuffled);
    const n = a.n * (a.needs as Record<string, { times: number }>)[a.n].times;
    const i = other.findIndex((p) => p.n >= n);
    assert.ok(other[i - 1].error >= target && other[i].error <= target);
  }
});
