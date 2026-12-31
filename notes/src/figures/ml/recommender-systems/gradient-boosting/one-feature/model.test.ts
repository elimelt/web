import assert from "node:assert/strict";
import { test } from "node:test";
import { fit, sigmoid, sum } from "./model.ts";
import { bins, reference } from "./render.ts";

test("agrees with one_feature.py", () => {
  for (const [key, want] of Object.entries(reference)) {
    const [rate, trees] = key.split(" ").map(Number);
    const got = fit(bins, trees, rate);
    assert.ok(Math.abs(got.loss - want.loss) < 1e-6, key);
    got.scores.forEach((s, i) => assert.ok(Math.abs(sigmoid(s) - want.p[i]) < 1e-5, `${key}, bin ${i}`));
  }
});

test("the first errors cancel, and the gain predicts the fall in loss", () => {
  const [before, after] = [fit(bins, 0, 1), fit(bins, 1, 1)];
  assert.ok(Math.abs(sum(before.errors)) < 1e-6);
  const fall = (before.loss - after.loss) * sum(bins.n);
  assert.ok(Math.abs(fall / before.next.gain - 1) < 0.01, `${fall} against ${before.next.gain}`);
});

test("a tree never raises the loss here, and no fit beats the bins' own shares", () => {
  const floor = -sum(bins.n.map((c, i) => {
    const q = bins.liked[i] / c;
    return bins.liked[i] * Math.log(q) + (c - bins.liked[i]) * Math.log(1 - q);
  })) / sum(bins.n);
  for (const rate of [1, 0.3, 0.1]) {
    let last = Infinity;
    for (let t = 0; t <= 60; t++) {
      const { loss } = fit(bins, t, rate);
      assert.ok(loss <= last + 1e-9 && loss >= floor, `rate ${rate}, tree ${t}`);
      last = loss;
    }
  }
});
