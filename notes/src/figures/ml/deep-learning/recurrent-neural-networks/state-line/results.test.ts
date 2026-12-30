// What the note's table and text say about the stored runs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const dir = new URL("../../../../../../content/ml/deep-learning/recurrent-neural-networks-experiments/", import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(new URL(path, dir), "utf8"));
const middle = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b), k = s.length;
  return (s[Math.floor((k - 1) / 2)] + s[Math.floor(k / 2)]) / 2;
};
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

interface Run { reach_init: number[]; reach_final: number[]; val_final: number; log: Array<{ train: number }> }
const runs = (name: string, seeds = [0, 1, 2]): Run[] => seeds.map((s) => read(`runs/${name}-s${s}.json`));

test("factors and losses on Shakespeare", () => {
  const row = (name: string, seeds?: number[]) => {
    const r = runs(name, seeds);
    const factor = (k: "reach_init" | "reach_final") => (middle(r.map((x) => x[k][50])) ** (1 / 50)).toFixed(2);
    return [factor("reach_init"), factor("reach_final"), mean(r.map((x) => x.val_final)).toFixed(2), mean(r.map((x) => x.log.at(-1)!.train)).toFixed(2)];
  };
  assert.deepEqual(row("vanilla"), ["0.59", "0.84", "1.80", "1.64"]);
  assert.deepEqual(row("vanilla-x1.2", [0, 1]).slice(0, 3), ["1.01", "0.85", "1.84"]);
  assert.deepEqual(row("gru"), ["0.63", "0.83", "1.75", "1.60"]);
  assert.deepEqual(row("lstm"), ["0.84", "0.86", "2.08", "1.86"]);
});

test("the LSTMs' stuck passages", () => {
  const r = read("results/streams.json") as Array<{ stuck: unknown[]; others: number }>;
  assert.equal(r.reduce((n, x) => n + x.stuck.length, 0), 3);
  assert.equal(mean(r.map((x) => x.others)).toFixed(2), "1.96");
});

test("the factor drifts away from 1 when nothing holds it", () => {
  const r = read("results/drift.json") as Array<Record<string, number>>;
  assert.ok(r.every((x) => Math.abs(x[0] - 1) < 0.03));
  assert.deepEqual([Math.min(...r.map((x) => x[200])).toFixed(1), Math.max(...r.map((x) => x[200])).toFixed(2)], ["0.6", "0.83"]);
});
