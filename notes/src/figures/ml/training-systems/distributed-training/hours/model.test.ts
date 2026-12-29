import assert from "node:assert/strict";
import { test } from "node:test";
import { EXAMPLE, LLAMA, estimate, llama, valid } from "./model.ts";

const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);

test("the three parts of 30.84 million GPU-hours are those run_account.py prints", () => {
  const b = llama();
  near(b.arithmetic, 10.67, 0.01);
  near(b.inside, 15.72, 0.01);
  near(b.around, 4.45, 0.01);
});

test("a run pays for its FLOPs at the rate it gets", () => {
  for (const r of [EXAMPLE, LLAMA, { params: 7, tokens: 0.5, gpus: 8, mfu: 100, goodput: 100 }]) {
    const e = estimate(r);
    // Seconds of training times tokens a second must give back the tokens.
    near((e.days * 86400 * (r.goodput / 100) * e.rate) / (r.tokens * 1e12), 1, 1e-9);
    near((e.arithmetic + e.inside + e.around) / e.hours, 1, 1e-12);
  }
  near(estimate(EXAMPLE).days, 127, 0.5);
  near(estimate({ ...EXAMPLE, mfu: 40 }).days, 79, 0.5);
  near(estimate(LLAMA).hours, 30.84, 0.3);
});

test("empty or absurd input is refused", () => {
  assert.ok(valid(EXAMPLE));
  assert.ok(!valid({ ...EXAMPLE, gpus: Number.NaN }));
  assert.ok(!valid({ ...EXAMPLE, mfu: 0 }));
  assert.ok(!valid({ ...EXAMPLE, mfu: 140 }));
});
