// The chart against the raw runs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "../../../../../../content/ml/nlp/word-embeddings-experiments/results.json" with { type: "json" };
import { FINAL, alt, caption, percent, px, py, render } from "./render.ts";

const dir = new URL("../../../../../../content/ml/nlp/word-embeddings-experiments/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, dir), "utf8").trim().split("\n").map((l) => JSON.parse(l));

test("every point is the mean and range of three recorded runs", () => {
  const runs = [...read("sweep.jsonl"), ...read("passes.jsonl")];
  for (const [sg, rows] of [[1, data.skipgram], [0, data.cbow]] as const) {
    assert.deepEqual(rows.map((r) => r.passes), [1, 2, 5, 10, 20, 40]);
    for (const r of rows) {
      const v = runs.filter((x) => x.sg === sg && x.window === 5 && x.epochs === r.passes).map((x) => x.analogy);
      assert.equal(v.length, 3, `${r.passes} passes`);
      const mean = v.reduce((a, b) => a + b) / 3;
      [mean, Math.min(...v), Math.max(...v)].forEach((x, i) => assert.ok(Math.abs(x - r.analogy[i]) < 6e-5));
      assert.ok(px(r.passes) >= 0 && px(r.passes) <= 100 && py(r.analogy[2]) >= 0);
    }
  }
});

test("the description has every run, and the caption the scores after twenty passes", () => {
  for (const r of [...data.skipgram, ...data.cbow]) assert.ok(alt().includes(percent(r.analogy[0])));
  assert.deepEqual(FINAL, {
    "PPMI-SVD": data.counts.find((c) => c.vectors === "ppmi svd" && c.power === 0.5)!.analogy[0],
    "skip-gram": data.skipgram.find((r) => r.passes === 20)!.analogy[0],
    CBOW: data.cbow.find((r) => r.passes === 20)!.analogy[0],
  });
  for (const share of Object.values(FINAL)) assert.ok(caption().includes(percent(share)));
  assert.ok(render().includes(caption()));
});
