import assert from "node:assert/strict";
import { test } from "node:test";
import { AMP_HOURS, START, VOLTS, WATTS, WIRINGS, change, pack, shorted, type State } from "./model.ts";
import { render } from "./render.ts";

const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-5 * Math.max(1e-3, Math.abs(b)), `${a} is not ${b}`);
const states: State[] = Array.from({ length: 16 }, (_, i) => ({ top: !!(i & 1), bottom: !!(i & 2), slant: !!(i & 4), turned: !!(i & 8) }));

test("series adds the volts, parallel adds the amp-hours, and the days are the same", () => {
  const [s, p] = [pack(WIRINGS.series), pack(WIRINGS.parallel)];
  near(s.volts, 2 * VOLTS);
  near(s.ampHours, AMP_HOURS);
  near(p.volts, VOLTS);
  near(p.ampHours, 2 * AMP_HOURS);
  for (const x of [s, p]) {
    near(x.wattHours, 2 * AMP_HOURS * VOLTS);
    near(x.hours, 32 * 24);
    // The reason: a cell gives the same current either way.
    for (const i of x.cells) near(i, WATTS / (2 * VOLTS));
  }
});

test("one cell alone lasts 16 days, whichever it is", () => {
  for (const only of ["top", "bottom"] as const) near(pack({ ...START, slant: false, [only]: true }).hours, 16 * 24);
});

test("two cells against each other give nothing", () => {
  assert.equal(pack(WIRINGS.opposed).volts, 0);
  assert.equal(pack(WIRINGS.opposed).runs, false);
});

// By hand, without the solver: walk the loop that the jumpers close.
function byHand(s: State): { volts: number; shorts: boolean } {
  const c1 = s.turned ? -VOLTS : VOLTS;
  const shorts = s.slant ? s.top || s.bottom : s.top && s.bottom && s.turned;
  const volts = s.slant ? c1 + VOLTS : s.bottom ? VOLTS : s.top ? c1 : 0;
  return { volts, shorts };
}
test("all sixteen wirings agree with the loops walked by hand", () => {
  for (const s of states) {
    const hand = byHand(s);
    assert.equal(shorted(s).length > 0, hand.shorts, JSON.stringify(s));
    if (!hand.shorts) near(pack(s).volts, hand.volts);
  }
});

test("a change that shorts a cell is refused", () => {
  const { state, shorts } = change(WIRINGS.series, "top");
  assert.deepEqual([state, shorts], [WIRINGS.series, [2]]);
  assert.deepEqual(change(WIRINGS.series, "bottom").shorts, [1]);
  assert.deepEqual(change(WIRINGS.parallel, "turned").shorts, [1, 2]);
});

test("the numbers printed in the note, and every state draws", () => {
  const [s, p] = [pack(WIRINGS.series), pack(WIRINGS.parallel)];
  assert.deepEqual([s.amps, p.amps, s.cells[0]].map((a) => (a * 1e3).toFixed(2)), ["3.78", "7.55", "3.78"]);
  assert.equal((WATTS * 1e3).toFixed(1), "28.7");
  assert.equal(s.wattHours.toFixed(1), "22.0");
  for (const x of states) if (!shorted(x).length) assert.doesNotMatch(render(x), /NaN|undefined|Infinity/);
});
