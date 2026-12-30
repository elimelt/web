import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { COUNTS, SHAPES, TOP, VALUES, density, gap, normal, reduce, sumOf } from "./model.ts";
import { panels } from "./render.ts";

const root = new URL("../../../../../../", import.meta.url);
const reference = JSON.parse(readFileSync(new URL("content/math/probability/central-limit-theorem-experiments/shapes.json", root), "utf8"));
const NAMES: Record<string, string> = { humps: "two humps", coin: "coin", rare: "rare" };

test("the normal distribution function", () => {
  for (const [x, p] of [[0, 0.5], [1, 0.8413447460685429], [-1.96, 0.024997895148220435], [3, 0.9986501019683699], [-6, 9.865876450376946e-10]]) assert.ok(Math.abs(normal(x) - p) < 1e-13, `${x}: ${normal(x)}`);
});

test("gaps agree with Python's exact fractions", () => {
  for (const [key, name] of Object.entries(NAMES)) {
    assert.deepEqual(reference[name].shape, SHAPES[key]);
    for (const n of COUNTS) assert.ok(Math.abs(gap(sumOf(SHAPES[key], n)!) - reference[name].gaps[n]) < 1e-11, `${key} ${n}`);
  }
});

test("the sum of four agrees with going through every outcome", () => {
  const p = SHAPES.humps.map((w) => w / 58);
  const by = new Array(45).fill(0);
  for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) for (let c = 0; c < 12; c++) for (let d = 0; d < 12; d++) by[a + b + c + d] += p[a] * p[b] * p[c] * p[d];
  const sum = sumOf(SHAPES.humps, 4)!;
  assert.equal(sum.chance.length, 45);
  by.forEach((q, k) => assert.ok(Math.abs(q - sum.chance[k]) < 1e-15));
  const mean = by.reduce((s, q, k) => s + q * k, 0);
  assert.ok(Math.abs(mean - sum.mean) < 1e-12);
  assert.ok(Math.abs(Math.sqrt(by.reduce((s, q, k) => s + q * (k - mean) ** 2, 0)) - sum.sd) < 1e-12);
});

test("the gap is the largest error of Pr[S <= x] that a fine search over x finds", () => {
  for (const shape of Object.values(SHAPES)) {
    const s = sumOf(shape, 4)!;
    const totals = s.chance.map((p, k) => [(k - s.mean) / s.sd, p]);
    let best = 0;
    for (let x = -6; x <= 6; x += 0.001) {
      const chance = totals.reduce((t, [z, p]) => t + (z <= x ? p : 0), 0);
      best = Math.max(best, Math.abs(chance - normal(x)));
    }
    assert.ok(best <= gap(s) + 1e-12 && gap(s) - best < 1e-3 * density(0));
  }
});

test("every shape with two values or more tends to the curve, and nothing breaks on the others", () => {
  assert.deepEqual(reduce([0, 0, 0, 5, 0, 0, 0, 0, 5, 0, 0, 0]), [0.5, 0.5]);
  assert.equal(sumOf(new Array(VALUES).fill(0), 2), null);
  assert.equal(panels([0, 0, 7, 0, 0, 0, 0, 0, 0, 0, 0, 0])[0].path, "");
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 60; i++) {
    const w = Array.from({ length: VALUES }, () => (random() < 0.5 ? 0 : Math.ceil(random() * TOP)));
    if (w.filter(Boolean).length < 2) continue;
    const big = gap(sumOf(w, 256)!);
    assert.ok(big < 0.075 && big < gap(sumOf(w, 16)!), `${w}: ${big}`);
    assert.doesNotMatch(panels(w).map((p) => p.path).join(""), /NaN|Infinity/);
  }
});
