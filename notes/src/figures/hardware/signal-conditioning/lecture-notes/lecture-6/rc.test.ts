import assert from "node:assert/strict";
import { test } from "node:test";
import { C, CUTOFF, R, arrows, lead, moment, peak } from "./rc.ts";
import { MOMENTS, render as renderMoment, shown } from "./rc-moment/render.ts";
import { corner, fromStep, pulled, render, tidy, toStep, triangle } from "./rc-triangle/render.ts";
import { O, SIZE, headingWord, now, pulled as turned, turning } from "./quarter-turn/render.ts";

const near = (a: number, b: number, by = 1e-9): void => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);

test("the solved loop agrees with 1/(1 + jωRC)", () => {
  for (const f of [30, 100, CUTOFF, 1000, 10000, 30000]) {
    const a = f / CUTOFF;
    const { c, r } = arrows(f);
    near(c.re, 1 / (1 + a * a));
    near(c.im, -a / (1 + a * a));
    near(r.re + c.re, 1);
    near(r.im + c.im, 0);
    near(lead(r) - lead(c), 90, 1e-6);
    near(peak(r) ** 2 + peak(c) ** 2, 1);
  }
});

test("and with stepping the differential equation through twenty cycles", () => {
  const f = 1000;
  const w = 2 * Math.PI * f;
  const n = 2000;
  const dt = 1 / f / n;
  const slope = (t: number, v: number): number => (Math.cos(w * t) - v) / (R * C);
  const { c, r } = arrows(f);
  let v = 0;
  for (let k = 0; k < 20 * n; k++) {
    const t = k * dt;
    const k1 = slope(t, v);
    const k2 = slope(t + dt / 2, v + (dt / 2) * k1);
    const k3 = slope(t + dt / 2, v + (dt / 2) * k2);
    const k4 = slope(t + dt, v + dt * k3);
    v += (dt / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
    if (k >= 19 * n) {
      const turn = 360 * f * (t + dt);
      near(v, moment(c, turn), 1e-6);
      near(Math.cos(w * (t + dt)) - v, moment(r, turn), 1e-6);
    }
  }
});

test("the printed numbers add up at every stop of the cursor, and stops are close together", () => {
  for (const turn of MOMENTS) {
    const v = shown(turn);
    near(v.r + v.c, v.source, 0.001);
  }
  assert.ok(MOMENTS.includes(0) && MOMENTS.includes(360) && MOMENTS.includes(90));
  assert.ok(MOMENTS.every((m, i) => !i || m - MOMENTS[i - 1] <= 12), "gaps");
  assert.deepEqual(shown(0), { source: 1, r: 0.66, c: 0.34 });
});

test("the corner stays on the half circle, and pulling it gives its frequency back", () => {
  for (const f of [30, 100, 723, 1000, 9870, 30000]) {
    const [x, y] = corner(f);
    near(Math.hypot(x - 180, y - 56), 125, 1e-6);
    near(pulled([x, y]) / f, 1, 0.006);
    near(fromStep(toStep(f)) / f, 1, 0.011);
  }
  assert.equal(pulled([200, 20]), 30);
  assert.equal(pulled([10, 100]), 30000);
});

test("every state draws", () => {
  for (const m of MOMENTS) assert.doesNotMatch(renderMoment(m), /NaN|undefined/);
  for (const f of [30, 723, 30000]) assert.doesNotMatch(render(tidy(f)), /NaN|undefined/);
  assert.match(triangle(1000), /0\.59 V[^]*0\.81 V/);
  for (let a = 0; a <= 360; a++) assert.doesNotMatch(turning(a), /NaN|undefined/);
});

test("the current's shadow is the slope of the voltage's, and the tip can be dragged anywhere", () => {
  for (let a = 0; a < 360; a++) {
    const h = 1e-4;
    near(now(a).current, (now(a + h).voltage - now(a - h).voltage) / ((2 * h * Math.PI) / 180), 1e-6);
    assert.equal(turned([O[0] + 92 * Math.cos((a * Math.PI) / 180), O[1] - 92 * Math.sin((a * Math.PI) / 180)]), a);
    const [x, y] = headingWord(a);
    assert.ok(x > 26 && x < SIZE[0] - 26 && y > 7 && y < 268, `the word leaves its place at ${a}`);
  }
  near(now(270).current, 1);
  near(now(270).voltage, 0);
});
