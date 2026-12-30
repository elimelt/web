import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GRADES, HIGH, LOW, STATES, bill } from "./model.ts";
import { render } from "./render.ts";

const near = (a: number, b: number, tolerance: number, what: string) => assert.ok(Math.abs(a - b) < tolerance, `${what}: ${a} and ${b}`);
const cases = JSON.parse(readFileSync("content/ml/recommender-systems/ranking-objectives-experiments/bill-reference.json", "utf8"));

test("bills and pushes match scikit-learn and finite differences on 46 lists", () => {
  assert.equal(cases.length, 46);
  for (const c of cases) {
    const b = bill(c.scores, c.grades);
    for (const l of ["squared", "pairs", "ndcg"] as const) {
      near(b.total[l], c[l], 1e-9, l);
      b.push[l].forEach((p, k) => near(p, c[`push_${l}`][k], 1e-6, `push ${l} ${k}`));
    }
  }
});

test("what the text says about the figure's states", () => {
  const at = (name: string) => bill(STATES[name]);
  const open = at("open");
  assert.equal(open.wrong, 1);
  assert.equal(open.pairs.length, 22);
  assert.equal(at("far").wrong, 0);
  assert.ok(at("far").total.squared > open.total.squared);
  near(open.total.squared, 0.84, 1e-9, "open");
  near(at("far").total.squared, 1.35, 1e-9, "far");
  near(at("lift").total.squared, 32.04, 1e-9, "lift");
  near(at("lift").total.pairs, open.total.pairs, 1e-9, "a shift costs pairs nothing");
  assert.deepEqual(at("lift").places, open.places);
  // The same mistake at the two ends.
  near(at("top").total.squared, at("bottom").total.squared, 1e-12, "squared");
  near(at("top").total.pairs, at("bottom").total.pairs, 1e-12, "pairs");
  assert.equal(at("top").total.ndcg.toFixed(3), "0.116");
  assert.equal(at("bottom").total.ndcg.toFixed(3), "0.001");
  assert.ok(at("spread").total.pairs < at("even").total.pairs);
  assert.deepEqual([at("spread").wrong, at("even").wrong], [0, 0]);
  // B, A, C, E, F, G, H, D
  const two = at("two");
  const hardest = (p: number[]) => p.map(Math.abs).indexOf(Math.max(...p.map(Math.abs)));
  assert.deepEqual(two.places, [2, 1, 3, 8, 4, 5, 6, 7]);
  assert.equal(hardest(two.push.pairs), 3);
  assert.equal(hardest(two.push.ndcg), 0);
});

test("a list with a wrong pair pays at least 0.5 of squared error", () => {
  let least = Infinity;
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let t = 0; t < 200000; t++) {
    const b = bill(GRADES.map((g) => g + (random() - 0.5) * 1.4));
    if (b.wrong) least = Math.min(least, b.total.squared);
  }
  assert.ok(least >= 0.5, String(least));
});

test("ties count as wrong, and every state fits the axis", () => {
  assert.equal(bill([1, 1], [1, 0]).wrong, 1);
  // LambdaRank pushes equal scores apart too, so training can start from zero.
  const level = bill(GRADES.map(() => 0)).push.ndcg;
  assert.ok(level[0] > 0 && level[7] < 0);
  for (const [name, s] of Object.entries(STATES)) assert.ok(s.length === 8 && s.every((x) => x >= LOW && x <= HIGH), name);
  for (const show of ["bills", "pushes"] as const) assert.ok(!/NaN|undefined/.test(render(show, "open")));
});
