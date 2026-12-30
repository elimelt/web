import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ESTIMATES, EXACT, RATES, answer, chances, estimates, random, sampler, median, useful, weight } from "./model.ts";
import { START, dots, view } from "./render.ts";

const root = new URL("../../../../../../", import.meta.url);
const reference = JSON.parse(readFileSync(new URL("content/math/probability/rare-events-experiments/figure.json", root), "utf8"));
const near = (a: number, b: number, tolerance = 1e-9) => assert.ok(Math.abs(a / b - 1) < tolerance, `${a} is not ${b}`);

test("exact values agree with SciPy", () => {
  near(EXACT, reference.P);
  for (const g of reference.grid) near(useful(g.rate), g.near, 1e-7);
  near(answer.reduce((a, b) => a + b, 0), 1);
  near(weight(100, 0.1), Math.exp(-1000 * reference.pager.d));
});

test("weights turn one distribution into the other", () => {
  const p = chances(0.05);
  const q = chances(0.12);
  for (let k = 60; k < 180; k++) near(q[k] * weight(k, 0.12), p[k], 1e-8);
});

test("the sampler follows the distribution", () => {
  const q = chances(0.1);
  const seen = new Array(1001).fill(0);
  const draw = sampler(0.1, random(3));
  const n = 400_000;
  for (let i = 0; i < n; i++) seen[draw()]++;
  let chi = 0;
  let cells = 0;
  for (let k = 70; k <= 130; k++) {
    chi += (seen[k] - n * q[k]) ** 2 / (n * q[k]);
    cells++;
  }
  assert.ok(Math.abs(chi - cells) < 4 * Math.sqrt(2 * cells), `${chi} for ${cells} cells`);
});

test("spread and coverage of the drawn estimates agree with the reference", () => {
  for (const g of reference.grid) {
    const percent = Math.round(g.rate * 100);
    const lists = [1, 2, 3, 4, 5].flatMap((round) => estimates(percent, round));
    const share = lists.filter((e) => e.holds).length / lists.length;
    assert.ok(Math.abs(share - g.cover) < 0.1, `${percent}%: ${share} against ${g.cover}`);
    const shares = lists.filter((e) => e.value > 0).map((e) => e.share);
    if (g.share !== null && g.zero < 0.5) assert.ok(Math.abs(median(shares) - g.share) < 0.15 * Math.max(g.share, 0.6), `${percent}%: ${median(shares)} against ${g.share}`);
    if (g.relative < 0.3) {
      const spread = Math.sqrt(lists.reduce((s, e) => s + (e.value / EXACT - 1) ** 2, 0) / lists.length);
      assert.ok(Math.abs(spread / g.relative - 1) < 0.3, `${percent}%: ${spread} against ${g.relative}`);
    }
  }
});

test("every dot is on the drawing, once", () => {
  for (const percent of RATES) {
    const list = estimates(percent, START.round);
    const d = dots(percent, list);
    const found = [...d.matchAll(/cx="([\d.]+)%" cy="([\d.]+)%"/g)];
    assert.equal(found.length, ESTIMATES);
    for (const [, x, y] of found) assert.ok(Number(x) > 0 && Number(x) < 100 && Number(y) >= 0 && Number(y) <= 100);
    assert.doesNotMatch(JSON.stringify(view(percent, list)), /NaN|undefined|Infinity/);
  }
});
