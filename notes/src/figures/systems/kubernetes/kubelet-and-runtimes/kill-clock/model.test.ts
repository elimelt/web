import assert from "node:assert/strict";
import { test } from "node:test";
import { END, NOTICED, PERIOD, SIGHTINGS, dots, mean, wait } from "./model.ts";

test("the real kubelet's sightings lie on the model's grid", () => {
  let checked = 0;
  for (let i = 1; i < SIGHTINGS.length; i++) {
    const gap = SIGHTINGS[i] - SIGHTINGS[i - 1];
    if (gap < 500 || gap > 8000) continue; // pauses between runs
    // wait() from just after the last sighting must land on this one
    const looks = Math.round(gap / PERIOD);
    const predicted = looks * PERIOD;
    assert.ok(Math.abs(gap - predicted) < 11, `sighting ${i}: off by ${gap - predicted}`);
    checked++;
  }
  assert.equal(checked, 275);
});

test("wait reaches the next look, and never takes longer than a period", () => {
  for (let k = 0; k < 2000; k++) {
    const phase = Math.random() * 5000;
    const t = Math.random() * 1e6;
    const w = wait(t, phase);
    assert.ok(w > 0 && w <= PERIOD);
    const looks = (t + w - phase) / PERIOD;
    assert.ok(Math.abs(looks - Math.round(looks)) < 1e-6);
  }
});

test("kills at any moment wait as the recorded exits did", () => {
  const model = Array.from({ length: 1000 }, (_, i) => wait(i * 7919.37, 123)).sort((a, b) => a - b);
  const real = [...NOTICED].sort((a, b) => a - b);
  // two-sample Kolmogorov-Smirnov, 5% critical value
  let far = 0;
  for (const x of [...model, ...real]) {
    const f = (xs: number[]) => xs.filter((v) => v <= x).length / xs.length;
    far = Math.max(far, Math.abs(f(model) - f(real)));
  }
  assert.ok(far < 1.36 * Math.sqrt(1 / 1000 + 1 / 120), `distance ${far}`);
  assert.ok(Math.abs(mean(model) - PERIOD / 2) < 10);
});

test("one dot per wait, inside the axis, none on top of another", () => {
  const d = dots(NOTICED);
  assert.equal(d.length, 120);
  assert.equal(new Set(d.map((o) => `${o.x},${o.level}`)).size, 120);
  assert.ok(d.every((o) => o.x > 0 && o.x < 100));
  assert.ok(Math.max(...NOTICED) < END);
});
