import assert from "node:assert/strict";
import { test } from "node:test";
import { GOAL, LOG_PHI, START, parse, psi, run } from "./model.ts";

// Python's fractions, from content/math/linear-algebra/power-iteration/checks.py
const TURNS = [5, 8, 11, 11, 13, 20, 20, 22, 24, 25, 32, 32, 36, 35, 38, 39, 44, 45, 49, 49, 52, 56, 58, 60, 61, 63, 67, 68, 72, 74, 77, 80, 83, 83, 86, 88, 91, 95, 95, 99, 102, 103, 106, 110, 110, 113, 114, 118, 120, 121, 124, 126, 129, 133, 133, 136, 139, 141, 144, 146];

test("the turn for 1 to 60 digits agrees with Python's exact fractions", () => {
  assert.deepEqual(TURNS.map((_, i) => run(psi(i + 1))!.turn), TURNS);
  assert.equal(psi(0), "-1");
  assert.equal(TURNS.findIndex((t) => t >= GOAL) + 1, 41);
});

test("the opening number turns at step 40, near a billionth", () => {
  const r = run(START)!;
  assert.equal(r.turn, 40);
  assert.ok(Math.abs(10 ** r.terms[40].log - 9.3e-10) < 1e-11);
});

test("terms agree with the Fibonacci form a_k = F(k-1) + b F(k)", () => {
  for (const b of [0.25, -0.6, 3, -7.5]) {
    const r = run(String(b))!;
    let [f, g] = [0, 1]; // F(1 - 1), F(1)
    for (let k = 1; k < 40; k++) {
      const want = f + b * g;
      const got = r.terms[k].log === -Infinity ? 0 : 10 ** r.terms[k].log * (r.terms[k].negative ? -1 : 1);
      assert.ok(Math.abs(got - want) <= 1e-9 * Math.max(1, Math.abs(want)), `${b} at ${k}`);
      [f, g] = [g, f + g];
    }
  }
});

test("the two pieces add up to the run, and cross where it turns", () => {
  for (const n of [3, 10, 16, 25, 41]) {
    const r = run(psi(n))!;
    for (const k of [0, 5, r.turn - 8, r.turn + 8]) {
      if (k < 0) continue;
      const [g, s] = [r.growing + k * LOG_PHI, r.shrinking - k * LOG_PHI];
      const top = Math.max(g, s), low = Math.min(g, s);
      assert.ok(10 ** (r.terms[k].log - top) <= 1 + 10 ** (low - top) + 1e-9);
      assert.ok(10 ** (r.terms[k].log - top) >= 1 - 10 ** (low - top) - 1e-9);
    }
    assert.ok(Math.abs((r.shrinking - r.growing) / (2 * LOG_PHI) - r.turn) <= 2);
  }
});

test("a term can be exactly 0, and the run grows all the same", () => {
  const r = run("-0.6")!;
  assert.equal(r.turn, 5);
  assert.equal(r.terms[5].log, -Infinity);
  assert.ok(r.terms[60].log > 5);
});

test("reads decimals and nothing else", () => {
  assert.deepEqual(parse("\u22120.50"), { whole: -50n, digits: 2 });
  assert.deepEqual(parse("3"), { whole: 3n, digits: 0 });
  assert.deepEqual(parse("-.5"), { whole: -5n, digits: 1 });
  for (const bad of ["", "-", ".", "1e5", "a", "1/3", "0." + "6".repeat(200)]) assert.equal(run(bad), null);
  for (const odd of ["0", "1", "-1", "0.0", "9".repeat(120), "-0." + "9".repeat(120)]) assert.ok(run(odd));
});
