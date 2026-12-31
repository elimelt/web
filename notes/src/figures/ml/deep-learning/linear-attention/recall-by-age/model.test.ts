// The figure's data, and what the note says about it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { START, WRITES, curve, overall } from "./model.ts";
import { percent, render } from "./render.ts";

const url = new URL("../../../../../../content/ml/deep-learning/linear-attention-experiments/recall.json", import.meta.url);
const last = WRITES.length - 1;

test("the figure draws the results in the experiments folder", () => {
  assert.deepEqual(data, JSON.parse(readFileSync(url, "utf8")));
});

test("shares given in the note", () => {
  const say = (s: "own" | "reused", step: number) => (["sum", "decay", "delta"] as const).map((r) => percent(overall(s, step, r)));
  assert.deepEqual(say("own", last), ["48%", "21%", "24%"]);
  assert.deepEqual(say("reused", last), ["14%", "65%", "94%"]);
  assert.equal(percent(overall("own", 0, "sum")), "100%");
  for (const w of Object.values(data.own) as { all: { softmax: number } }[]) assert.equal(w.all.softmax, 1);
  // Pairs recalled out of 128: the sum keeps about twice as many as the delta rule, which keeps about d.
  assert.equal(Math.round(128 * overall("own", last, "sum")), 62);
  assert.equal(Math.round(128 * overall("own", last, "delta")), 31);
});

test("the sum forgets regardless of age, the delta rule by age alone", () => {
  const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
  assert.ok(spread(curve("own", last, "sum").map((p) => p.share)) < 0.05);
  const long = curve("own", last, "delta"), short = curve("own", 2, "delta");
  short.forEach((p, i) => assert.ok(Math.abs(p.share - long[i].share) < 0.04));
});

test("capacity of a sum: half recalled near d m / (2 ln codes)", () => {
  assert.equal(Math.round((data.d * data.d) / (2 * Math.log(data.codes))), 123);
  assert.equal(Math.round((128 * 128) / (2 * Math.log(151936))), 687);
});

test("state sizes", () => {
  const MiB = 2 ** 20;
  const qwen = 32 * 128 * 128 * 4, nemotron = 128 * 64 * 128 * 4;
  const qwenKV = 2 * 2 * 256 * 2, nemotronKV = 2 * 8 * 128 * 2;
  assert.deepEqual([qwen / MiB, nemotron / MiB, 36 * qwen / MiB, 24 * nemotron / MiB], [2, 4, 72, 96]);
  assert.deepEqual([qwenKV, nemotronKV, qwen / qwenKV, nemotron / nemotronKV], [2048, 4096, 1024, 1024]);
  assert.deepEqual([(36 * qwen) / (12 * qwenKV), (24 * nemotron) / (4 * nemotronKV)], [3072, 6144]);
  assert.deepEqual([(12 * qwenKV * 262144) / 2 ** 30, (48 * qwenKV * 262144) / 2 ** 30], [6, 24]);
});

test("the static markup is the finished figure", () => {
  assert.equal(START, last);
  assert.equal(render().match(/class="la-line"/g)!.length, 9);
});
