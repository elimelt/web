import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAWS, LAWS, draws, random, shares } from "./model.ts";
import { SEED, render } from "./render.ts";

test("the median share of the largest part agrees with the NumPy run in check.txt", () => {
  const next = random(99);
  const want = [0.0073, 0.0449, 0.4103];
  LAWS.forEach((law, l) => {
    const one = Array.from({ length: 4000 }, () => shares(law, next)[0]).sort((a, b) => a - b);
    assert.ok(Math.abs(one[2000] / want[l] - 1) < 0.06, `${law.name}: ${one[2000]}`);
  });
});

test("shares are shares, and the first picture is an ordinary one", () => {
  for (let seed = 1; seed < 50; seed++) for (const sums of draws(seed)) for (const [one, nine] of sums) assert.ok(one > 0 && nine > 0 && one + nine < 1 && nine < 9 * one);
  const first = draws(SEED);
  assert.equal(first[2].length, DRAWS);
  const mean = first[2].reduce((s, [one]) => s + one, 0) / DRAWS;
  assert.ok(mean > 0.3 && mean < 0.65, `${mean}`);
  assert.doesNotMatch(render(), /NaN|undefined/);
});
