import assert from "node:assert/strict";
import { test } from "node:test";
import { RECORDED, branchTime, counterWrong, fewestWrong, penalty, scale, verdict } from "./model.ts";
import { areas, render, result, sides } from "./render.ts";

const near = (a: number, b: number, by = 1e-9) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

// A small generator, so that a run can be repeated.
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

test("the numbers in the text", () => {
  near(penalty(RECORDED), 3.8);
  const v = verdict(RECORDED);
  assert.ok(v.kind === "between");
  near(v.tie, 0.56 / 3.8);
  assert.equal((100 * v.tie).toFixed(1), "14.7");
  near(branchTime(RECORDED, 0.1), 1.23);
  near(branchTime(RECORDED, 0.5), 2.75);
});

test("predictors run on random outcomes agree with the formulas", () => {
  for (const p of [0, 0.05, 0.1, 0.3, 0.5, 0.8, 1]) {
    const next = random(1);
    const N = 400_000;
    let passed = 0;
    let majority = 0;
    let state = 0;
    let counter = 0;
    for (let i = 0; i < N; i++) {
      const pass = next() < p;
      if (passed * 2 > i !== pass) majority++;
      if (state >= 2 !== pass) counter++;
      passed += Number(pass);
      state = pass ? Math.min(3, state + 1) : Math.max(0, state - 1);
    }
    near(majority / N, fewestWrong(p), 0.003);
    near(counter / N, counterWrong(p), 0.003);
  }
});

test("a 2-bit counter reaches the tie at 13.1%, and is wrong 11% of the time at 10%", () => {
  let lo = 0;
  let hi = 0.5;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (branchTime(RECORDED, counterWrong(mid)) < RECORDED.mask) lo = mid;
    else hi = mid;
  }
  assert.equal((100 * lo).toFixed(1), "13.1");
  assert.equal(counterWrong(0.1).toFixed(3), "0.110");
});

test("the verdict is what comparing the two times share by share gives", () => {
  const next = random(2);
  for (let i = 0; i < 300; i++) {
    const t = { right: next() * 3, half: next() * 3, mask: next() * 3 };
    const v = verdict(t);
    if (v.kind === "flat") {
      assert.ok(t.half <= t.right);
      continue;
    }
    for (let p = 0; p <= 1; p += 0.05) {
      const wrong = fewestWrong(p);
      const mask = t.mask < branchTime(t, wrong);
      if (v.kind === "between") {
        if (Math.abs(wrong - v.tie) > 1e-9) assert.equal(mask, wrong > v.tie);
      } else if (Math.abs(t.mask - branchTime(t, wrong)) > 1e-9) assert.equal(mask, v.kind === "mask");
    }
  }
});

test("odd input still gives a drawing", () => {
  for (const t of [
    { right: 0, half: 0, mask: 0 },
    { right: 1, half: 1, mask: 1 },
    { right: 0.01, half: 999, mask: 500 },
    { right: 3, half: 2, mask: 1 },
    { right: 1, half: 2, mask: 1.999 },
  ]) {
    assert.doesNotMatch(JSON.stringify(areas(t)) + result(t), /NaN|Infinity|undefined/);
    assert.ok(scale(t) * 3.5 >= Math.max(t.right, t.half, t.mask));
  }
  assert.match(render(), /14\.7%/);
});

test("labels: the highest mark has its label above, the lowest below, whatever the order", () => {
  for (const [right, half, mask] of [[0.85, 2.75, 1.41], [0.85, 2.75, 0.35], [0.85, 2.75, 3], [0.67, 5, 0.6], [0.85, 0.8, 1.41]]) {
    const up = sides({ right, half, mask });
    const marks: [number, boolean][] = [[right, up.right], [half, up.half], [mask, up.maskdot]];
    marks.sort((a, b) => a[0] - b[0]);
    assert.equal(marks[0][1], false);
    assert.equal(marks[2][1], true);
  }
});
