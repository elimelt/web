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

interface Run {
  network: string;
  rate: number;
  loss: number;
  "first half": number;
  "training loss": number;
  "left after 50": [number, number];
  older: { all: number; "last 20": number; near: [number, number]; "does the line end": [number, number] };
  breaks: { "at the break": number; "after it": number };
}
const shakespeare = read("results/shakespeare.json") as { best: Record<string, number>; runs: Run[] } & Record<string, Record<string, number>>;
const of = (name: string): Run[] => shakespeare.runs.filter((r) => r.network === name && r.rate === shakespeare.best[name]);

test("the Shakespeare table: best rate, loss, and what letters over 20 back are worth", () => {
  const row = (name: string) => {
    const r = of(name);
    assert.equal(r.length, 3);
    return [shakespeare.best[name], mean(r.map((x) => x.loss)).toFixed(2), mean(r.map((x) => x.older["last 20"] - x.older.all)).toFixed(2)];
  };
  assert.deepEqual(row("tanh"), [0.005, "1.67", "0.00"]);
  assert.deepEqual(row("lstm"), [0.04, "1.60", "0.09"]);
  assert.deepEqual(row("gru"), [0.02, "1.55", "0.11"]);
  assert.equal(mean(of("tanh-near-1").map((x) => x.loss)).toFixed(2), "1.79");
  for (const name of ["tanh", "gru", "lstm"]) for (const half of ["first", "second"]) assert.equal(shakespeare[`best by the ${half} half`][name], shakespeare.best[name]);
});

test("older letters serve the line's end, and most of the GRU's lead doesn't need them", () => {
  for (const name of ["gru", "lstm", "tanh"]) for (const r of of(name)) assert.ok(Math.abs(r.older.near[1] - r.older.near[0]) < 0.01);
  const ends = (name: string, k: 0 | 1) => mean(of(name).map((r) => r.older["does the line end"][k])).toFixed(3);
  assert.deepEqual([ends("gru", 0), ends("gru", 1), ends("tanh", 0)], ["0.035", "0.094", "0.050"]);
  const near = (name: string) => mean(of(name).map((r) => r.older.near[1]));
  assert.equal((near("tanh") - near("gru")).toFixed(2), "0.10");
});

test("the factor within a line and at its break, in every run", () => {
  const span = (names: string[], k: "at the break" | "after it") => {
    const v = names.flatMap((n) => of(n).map((r) => r.breaks[k]));
    return [Math.min(...v).toFixed(2), Math.max(...v).toFixed(2)];
  };
  assert.deepEqual(span(["lstm", "gru"], "after it"), ["0.89", "0.94"]);
  assert.deepEqual(span(["lstm", "gru"], "at the break"), ["0.25", "0.65"]);
  assert.deepEqual(span(["tanh"], "after it"), ["0.77", "0.85"]);
  assert.equal(middle(of("tanh-near-1").map((r) => r["left after 50"][1] ** (1 / 50))).toFixed(2), "0.70");
});

test("the factor drifts away from 1 when nothing holds it", () => {
  const r = read("results/drift.json") as Array<Record<string, number>>;
  assert.ok(r.every((x) => Math.abs(x[0] - 1) < 0.03));
  assert.deepEqual([Math.min(...r.map((x) => x[200])).toFixed(1), Math.max(...r.map((x) => x[200])).toFixed(2)], ["0.6", "0.83"]);
});

test("the fold's table of rates, and the recall game at other rates", () => {
  const at = (name: string, rate: number) => mean(shakespeare.runs.filter((r) => r.network === name && r.rate === rate).map((r) => r.loss)).toFixed(2);
  assert.deepEqual([0.002, 0.003, 0.005, 0.007, 0.01, 0.02].map((r) => at("tanh", r)), ["1.80", "1.73", "1.67", "1.74", "1.86", "2.68"]);
  assert.deepEqual([0.002, 0.005, 0.01, 0.02, 0.04, 0.08].map((r) => at("lstm", r)), ["2.08", "1.75", "1.64", "1.62", "1.60", "1.67"]);
  assert.deepEqual([0.002, 0.005, 0.01, 0.02, 0.04].map((r) => at("gru", r)), ["1.75", "1.61", "1.56", "1.55", "2.22"]);
  const lines = readFileSync(new URL("results/recall-rates.jsonl", dir), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { rate: number; cell: string; n: number; bias: number; budget: number; learned: boolean });
  const learned = (rate: number, n: number, bias: number, budget = 2000) => lines.filter((r) => r.cell === "lstm" && r.rate === rate && r.n === n && r.bias === bias && r.budget === budget).map((r) => Number(r.learned)).reduce((a, b) => a + b, 0);
  for (const rate of [0.001, 0.01, 0.03]) for (const n of [30, 50]) assert.equal(learned(rate, n, 1), 0);
  assert.deepEqual([learned(0.001, 50, 2), learned(0.001, 30, 1, 10000), learned(0.001, 50, 1, 10000)], [2, 1, 0]);
});
