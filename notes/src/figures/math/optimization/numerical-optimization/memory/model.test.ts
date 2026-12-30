import assert from "node:assert/strict";
import { test } from "node:test";
import { CURVATURES, KEEPS, OPENING, PLAIN, SIZES, errors, parse, stepsNeeded, type State } from "./model.ts";
import { chart, render } from "./render.ts";

const grid = function* (): Generator<State> {
  for (let a = SIZES.from; a <= SIZES.to; a++) for (let b = KEEPS.from; b <= KEEPS.to; b++) yield { size: a / 1000, keep: b / 100 };
};

// Without the velocity: the error obeys x'' = (1 + b - a h) x' - b x, whose
// solution is a sum of powers of the two roots of r^2 - (1 + b - a h) r + b.
function closedForm({ size: a, keep: b }: State, h: number, k: number): number {
  const p = 1 + b - a * h, d = p * p - 4 * b, x1 = 1 - a * h;
  if (d < 0) {
    const r = Math.sqrt(b), t = Math.acos(p / (2 * r));
    return r ** k * (Math.cos(k * t) + ((x1 / r - Math.cos(t)) / Math.sin(t)) * Math.sin(k * t));
  }
  const r = (p + Math.sqrt(d)) / 2, q = (p - Math.sqrt(d)) / 2;
  return ((x1 - q) * r ** k - (x1 - r) * q ** k) / (r - q);
}

test("the errors follow the closed form", () => {
  for (const s of [parse("0.02,0.4"), PLAIN, parse("0.033,0.67"), parse("0.01,0.9"), parse("0.03,0.2")]) for (const h of CURVATURES) {
    const e = errors(s, h, 60);
    for (const k of [0, 1, 2, 7, 30, 60]) {
      const want = closedForm(s, h, k);
      assert.ok(Math.abs(e[k] - want) < 1e-9 * Math.max(1, Math.abs(want)), `${s.size} ${s.keep} ${h} ${k}`);
    }
  }
});

test("the step may be as long as 2 (1 + memory) / 100, and no longer", () => {
  for (const s of grid()) {
    const slack = (2 * (1 + s.keep)) / 100 - s.size;
    if (slack > 1e-9) assert.equal(typeof stepsNeeded(s), "number", JSON.stringify(s));
    if (slack < -1e-9) assert.equal(stepsNeeded(s), "grows", JSON.stringify(s));
  }
});

test("the numbers in the text", () => {
  assert.equal(stepsNeeded(PLAIN), 691);
  assert.equal(stepsNeeded(parse("0.02,0")), "never");
  assert.equal(stepsNeeded(parse("0.02,0.4")), 389);
  assert.deepEqual(OPENING, parse("0.033,0.67"));
  assert.equal(stepsNeeded(parse("0.02,0.95")), 457);
  assert.equal(stepsNeeded(parse("0.033,0.67")), 84);
  assert.equal(stepsNeeded({ size: 4 / 121, keep: 81 / 121 }), 93);
  const under = [...grid()].map((s) => ({ s, n: stepsNeeded(s) })).filter(({ n }) => typeof n === "number") as { s: State; n: number }[];
  const least = Math.min(...under.map(({ n }) => n));
  assert.equal(least, 73);
  // Every one of the quickest settings uses a step above the old limit.
  for (const { s, n } of under) if (n <= 80) assert.ok(s.size > 0.02);
});

test("no setting breaks the drawing", () => {
  for (const s of [OPENING, parse("0.02,0.4"), PLAIN, parse("0.04,0"), parse("0.005,0.95"), parse("0.04,0.95"), parse("0.02,0")]) assert.ok(!/NaN|undefined|Infinity/.test(chart(s)));
  assert.ok(render().includes("84 steps"));
});
