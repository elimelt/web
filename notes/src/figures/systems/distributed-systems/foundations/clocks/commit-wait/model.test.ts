import assert from "node:assert/strict";
import { test } from "node:test";
import { EPS, interval, pair } from "./model.ts";

test("the interval always holds the true time", () => {
  for (let e = -EPS; e <= EPS; e++) {
    const [a, b] = interval(3, e);
    assert.ok(a <= 3 && 3 <= b);
  }
});

test("the shortest safe wait is just over 2 eps, by trying every pair of clock errors", () => {
  for (const eps of [1, 4, 7]) {
    for (let wait = 0; wait <= 3 * eps; wait++) {
      let worst = Infinity;
      for (let a = -eps; a <= eps; a++) for (let b = -eps; b <= eps; b++) {
        const p = pair(wait, a, b, eps);
        worst = Math.min(worst, p.s2 - p.s1);
      }
      assert.equal(worst > 0, wait > 2 * eps);
      const drawn = pair(wait, eps, -eps, eps);
      assert.equal(drawn.s2 - drawn.s1, worst);
    }
  }
});

test("Spanner's own rule, wait until earliest > s, is safe whatever the errors, and here is just over 2 eps too", () => {
  for (let a = -EPS; a <= EPS; a++) {
    const s = interval(0, a)[1];
    let wait = 0;
    while (interval(wait, a)[0] <= s) wait += 0.5;
    assert.equal(wait, 2 * EPS + 0.5);
  }
});
