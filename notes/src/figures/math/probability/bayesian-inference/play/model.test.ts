import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DRAW, MARKS, SHARE } from "./averages.ts";
import { LAST, belief, drawRate, lost, random, start, type Rule } from "./model.ts";
import { SEED, curve, first, path, render, said, view } from "./render.ts";

const saved = JSON.parse(readFileSync(new URL("../../../../../../content/math/probability/bayesian-inference-experiments/averages.json", import.meta.url), "utf8"));

test("the averages drawn are those that pages.py saved", () => {
  for (const [ours, key] of [[SHARE, "share"], [DRAW, "draw"]] as const) {
    assert.deepEqual(ours.slice(1), MARKS.slice(1).map((m) => saved[key][saved.marks.indexOf(m)]));
  }
});

test("draws have the mean and variance of the belief", () => {
  const u = random(4);
  for (const [k, n] of [[0, 0], [3, 20], [1, 4], [0, 50], [400, 2000]]) {
    const xs = Array.from({ length: 40000 }, () => drawRate(k, n, u));
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    const variance = xs.reduce((a, x) => a + (x - mean) ** 2, 0) / xs.length;
    const m = (k + 1) / (n + 2);
    const v = (m * (1 - m)) / (n + 3);
    assert.ok(Math.abs(mean - m) < 4 * Math.sqrt(v / xs.length), `mean ${k}/${n}`);
    assert.ok(Math.abs(variance / v - 1) < 0.06, `variance ${k}/${n}`);
  }
});

test("a first draw favours B as often as B is believed to be better", () => {
  let b = 0;
  for (let s = 1; s <= 20000; s++) {
    b += start("draw", s).pick;
  }
  assert.ok(Math.abs(b / 20000 - 25137 / 32890) < 0.012);
});

test("runs lose what the Python simulation loses", () => {
  const average = (rule: Rule, runs: number, n: number): number => {
    let sum = 0;
    for (let s = 1; s <= runs; s++) {
      const run = start(rule, s);
      run.advance(n);
      sum += lost(run.toA);
    }
    return sum / runs;
  };
  assert.ok(Math.abs(average("draw", 2000, 1000) - 9.16) < 0.7);
  assert.ok(Math.abs(average("share", 3000, 1000) - 18.97) < 1.8);
  assert.ok(Math.abs(average("turns", 1, LAST) - 250) < 1e-9);
});

test("belief is 1 at its top and 0 where the record rules a rate out", () => {
  assert.equal(belief(0.25, 1, 4), 1);
  assert.equal(belief(0, 1, 4), 0);
  assert.equal(belief(1, 1, 4), 0);
  assert.equal(belief(0, 0, 3), 1);
  assert.ok(Math.abs(belief(0.5, 1, 4) - 0.0625 / (0.25 * 0.75 ** 3)) < 1e-12);
});

test("rules meet the same visitors: the luck of a version doesn't depend on the rule", () => {
  const hits = (rule: Rule): string => {
    const run = start(rule, 9);
    let s = "";
    while (s.length < 200) {
      const saw = run.pick;
      run.advance(1);
      if (saw === 1) s += run.hit ? 1 : 0;
    }
    return s;
  };
  assert.equal(hits("draw"), hits("turns"));
});

test("the visitors shown in the figure do what the text says of them", () => {
  const share = start("share", SEED);
  share.advance(36);
  assert.equal(share.pick, 1); // visitor 37 is the last to see B
  share.advance(1);
  const seen = share.shown[1];
  share.advance(LAST);
  assert.equal(share.shown[1], seen);
  assert.deepEqual([share.toA, share.signed[1], share.shown[1]], [9969, 4, 35]);
  const draw = start("draw", SEED);
  draw.advance(LAST);
  assert.equal(Math.round(lost(draw.toA)), 22);
  assert.equal(draw.compared, null);
  draw.advance(50);
  assert.equal(draw.visitors, LAST);
  assert.equal(draw.path.length, LAST / 50 + 1);
});

test("the markup is finished and holds no NaN at any stage", () => {
  assert.match(render(), /For visitor 1, the draws are \d+% for A and \d+% for B, so B is shown\./);
  for (const rule of ["draw", "share", "turns"] as const) {
    const run = start(rule, SEED);
    for (const n of [0, 1, 99, 9900]) {
      run.advance(n);
      const v = view(run);
      assert.doesNotMatch(JSON.stringify(v) + path(run) + said(run) + curve(run.signed[0], run.shown[0]), /NaN|undefined|Infinity/);
    }
  }
  assert.equal(first().visitors, 0);
  assert.deepEqual(view(first()).record, ["3 of 20 signed up", "1 of 4 signed up"]);
});
