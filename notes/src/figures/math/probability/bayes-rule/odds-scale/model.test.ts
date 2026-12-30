import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PIECES, SHOWN, START, weigh, type Piece } from "./model.ts";
import { SLIDERS, chanceText, oddsText, place, render, times, view } from "./render.ts";

const root = new URL("../../../../../../", import.meta.url);
const cases = JSON.parse(readFileSync(new URL("content/math/probability/bayes-rule-experiments/odds-scale.json", root), "utf8"));
const near = (a: number, b: number) => assert.ok(Math.abs(a / b - 1) < 1e-9, `${a} is not ${b}`);
const subsets = Array.from({ length: 2 ** PIECES.length }, (_, m) => PIECES.map((p) => p.id).filter((_, i) => m & (1 << i)));

const SAME: Piece[] = ["same1", "same2", "same3"];

test("agrees with the enumeration in check.py", () => {
  let compared = 0;
  for (const c of cases) {
    let same = 0;
    const seen = [...c.events].map((e: string): Piece => (e === "S" ? (`same${++same}` as Piece) : e === "O" ? "other" : "branch"));
    const w = weigh({ flaky: c.flaky, again: c.again, shared: c.shared }, seen);
    near(w.odds, c.odds);
    c.steps.forEach((x: number, i: number) => near(w.steps[i].ratio, x));
    compared++;
  }
  assert.ok(compared >= 100);
});

test("odds after n reruns: the sums the text works out", () => {
  const w = weigh(START, ["same1", "same2"]);
  near(w.steps[0].ratio, 1 / (0.2 * 1 + 0.8 * 0.1));
  near(w.steps[1].ratio, 0.28 / (0.2 + 0.8 * 0.1 ** 2));
});

test("reruns on one machine never give more than 1 / shared", () => {
  for (const shared of [0.05, 0.2, 0.6]) {
    const w = weigh({ ...START, shared }, SAME);
    assert.ok(w.odds / w.steps[0].from < 1 / shared);
  }
});

test("what the text says about the figure", () => {
  const v = view(START, SAME);
  assert.deepEqual([v.rows.same1.ratio, v.rows.same2.ratio, v.rows.same3.ratio], ["× 3.6", "× 1.35", "× 1.04"]);
  assert.equal(v.startText, "1 to 5.25");
  assert.equal(v.odds, "1 to 1.05");
  assert.equal(v.chance, "49%");
  const o = view(START, SHOWN);
  assert.equal(o.rows.other.ratio, "× 10");
  assert.equal(o.chance, "90%");
  assert.equal(view({ ...START, shared: 0 }, SAME).odds, "190 to 1");
  assert.equal(view(START, ["other"]).chance, "66%");
  const b = view(START, [...SHOWN, "branch"]);
  assert.equal(b.rows.branch.ratio, "× 0.15");
  assert.equal(b.chance, "59%");
});

test("every setting draws, and stays on the scale", () => {
  for (const f of [50, 84, 95]) for (const a of [10, 25, 50]) for (const s of [0, 20, 60]) for (const seen of subsets) {
    const v = view({ flaky: f / 100, again: a / 100, shared: s / 100 }, seen);
    assert.doesNotMatch(JSON.stringify(v), /NaN|Infinity|null/);
    for (const r of Object.values(v.rows)) assert.ok(r.left > -1e-9 && r.left + r.width < 100 + 1e-9);
  }
  near(place(1), 300 / 7);
  // Equal ratios have equal lengths, right up to the strongest setting.
  const strong = view({ flaky: 0.5, again: 0.1, shared: 0 }, SHOWN);
  for (const id of SHOWN) near(strong.rows[id].width, 100 / 7);
  assert.equal(oddsText(1), "1 to 1");
  assert.equal(times(0.15), "× 0.15");
  assert.equal(chanceText(1e6), "over 99.9%");
  for (const { name, min, max, step } of SLIDERS) assert.equal((Math.round(START[name] * 100) - min) % step, 0, `${max}`);
  assert.match(render(), /90%/);
});
