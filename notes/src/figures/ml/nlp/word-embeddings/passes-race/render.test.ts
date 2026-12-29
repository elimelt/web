// The chart against the raw runs, and the promise that it doesn't tell early.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "../../../../../../content/ml/nlp/word-embeddings-experiments/results.json" with { type: "json" };
import { FINAL, NAMES, WINNER, alt, chart, percent, px, py, render, verdict } from "./render.ts";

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

test("the end stays hidden until a pick, and is there without a script", () => {
  const late = [...data.skipgram, ...data.cbow].filter((r) => r.passes > 5).map((r) => percent(r.analogy[0]));
  for (const p of late) assert.ok(!alt(false).includes(p));
  assert.ok(chart(true).length > chart(false).length);
  assert.ok(render().includes(verdict(null)));
});

test("the winner is the largest score, whatever was picked", () => {
  assert.equal(FINAL[WINNER], Math.max(...Object.values(FINAL)));
  for (const k of Object.keys(FINAL)) {
    assert.ok(verdict(k).includes(k === WINNER ? "You picked it" : `You said ${NAMES[k]}`));
    assert.ok(verdict(k).includes(percent(FINAL[k])));
  }
});
