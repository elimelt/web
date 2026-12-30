import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAWS, LAWS, START, draws, random, shares } from "./model.ts";
import { SEED, render } from "./render.ts";

test("the median share of the furthest draw agrees with the NumPy run in check.txt", () => {
  const next = random(99);
  const want: Record<number, number[]> = { 100: [0.165, 0.492, 0.8], 1000: [0.039, 0.404, 0.81] };
  for (const [n, medians] of Object.entries(want))
    LAWS.forEach((law, l) => {
      const one = Array.from({ length: 3000 }, () => shares(law, Number(n), next)[0]).sort((a, b) => a - b);
      assert.ok(Math.abs(one[1500] / medians[l] - 1) < 0.08, `${law.name}, ${n}: ${one[1500]}`);
    });
});

test("shares are shares, and the first picture is an ordinary one", () => {
  for (let seed = 1; seed < 50; seed++) for (const sums of draws(seed, 100)) for (const [one, nine] of sums) assert.ok(one > 0 && nine > 0 && one + nine < 1 && nine <= 9 * one);
  const first = draws(SEED, START);
  assert.equal(first[2].length, DRAWS);
  const mean = (l: number) => first[l].reduce((s, [one]) => s + one, 0) / DRAWS;
  assert.ok(mean(0) < 0.07 && mean(1) > 0.25 && mean(1) < 0.65 && mean(2) > 0.5, `${[0, 1, 2].map(mean)}`);
  assert.doesNotMatch(render(), /NaN|undefined/);
});
