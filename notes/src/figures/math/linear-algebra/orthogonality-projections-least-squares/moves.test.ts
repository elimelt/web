// The moves against exact fractions (least-squares-accuracy/check_fit.py --moves > moves.json).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { angle, B, errors, improve, inPlane, inTurn, movesNeeded, squares, values, type Vec } from "./moves.ts";

const exact = JSON.parse(readFileSync(new URL("./moves.json", import.meta.url), "utf8")) as Record<string, { cos2: number; needed: number; moves: number[][] }>;
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("every pivot the slider can take gives the exact moves", () => {
  assert.equal(Object.keys(exact).length, 17);
  for (const [key, want] of Object.entries(exact)) {
    const p = Number(key);
    inTurn(p, 10).forEach((l, i) => {
      near(l.h, want.moves[i][0]);
      near(l.s, want.moves[i][1]);
      near(squares(l), want.moves[i][2]);
    });
    assert.equal(movesNeeded(p), want.needed);
    near(Math.cos((angle(p) * Math.PI) / 180) ** 2, want.cos2);
  }
});

test("the numbers the text gives", () => {
  assert.equal(movesNeeded(0), 20);
  assert.equal(movesNeeded(1), 2);
  assert.equal(movesNeeded(3), 60);
  assert.equal(angle(0).toFixed(0), "39");
  assert.equal(inTurn(0, 10)[10].s.toFixed(2), "-2.77");
  assert.equal(inTurn(0, 10)[10].h.toFixed(2), "4.61");
});

test("the same move twice changes nothing", () => {
  for (const kind of ["height", "slope"] as const) {
    const once = improve({ h: 0.7, s: 2, p: 0 }, kind);
    const twice = improve(once, kind);
    near(once.h, twice.h);
    near(once.s, twice.s);
  }
});

test("coordinates in the plane keep lengths, and every line lies in it", () => {
  const len = (v: Vec) => Math.hypot(...v);
  for (const l of inTurn(0.25, 5)) {
    near(len(inPlane(values(l))), len(values(l)));
    near(inPlane(values(l))[2], 0);
    near(errors(l).reduce((s, e) => s + e * e, 0), squares(l));
  }
  const foot = inPlane([5, 2, -1]), b = inPlane(B as Vec);
  near(foot[0], b[0]);
  near(foot[1], b[1]);
});
