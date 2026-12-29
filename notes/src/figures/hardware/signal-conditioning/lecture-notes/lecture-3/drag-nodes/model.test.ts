import assert from "node:assert/strict";
import { test } from "node:test";
import { AREA, LAYOUTS, NETS, drop, joins, ohms, type Layout } from "./model.ts";
import { render, scene } from "./render.ts";

const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-9 * Math.max(1, b), `${a} is not ${b}`);
const par = (...r: number[]): number => 1 / r.reduce((s, x) => s + 1 / x, 0);
const { chain, bridge } = NETS;

test("the row of three is a three-way parallel, and dots of one node may meet", () => {
  near(ohms(chain, LAYOUTS.chain.row), par(100, 300, 150));
  for (const l of ["row", "rails", "merged"]) near(ohms(chain, LAYOUTS.chain[l]), 50);
  assert.equal(ohms(chain, LAYOUTS.chain.short), 0);
  assert.deepEqual(["row", "merged", "short"].map((l) => joins(chain, LAYOUTS.chain[l])), ["none", "same", "different"]);
});

// The bridge without the solver: turn the triangle A-p-q into a star, then only series and parallel are left.
function byStar(ap: number, pb: number, aq: number, qb: number, pq: number): number {
  const sum = ap + aq + pq;
  return (ap * aq) / sum + par((ap * pq) / sum + pb, (aq * pq) / sum + qb);
}
test("the bridge agrees with the triangle-to-star sum and lies between its two bounds", () => {
  const r = ohms(bridge, LAYOUTS.bridge.diamond);
  near(r, 1200 / 7);
  near(r, byStar(100, 300, 300, 100, 150));
  near(ohms(bridge, LAYOUTS.bridge.joined), 150);
  near(ohms({ ...bridge, resistors: bridge.resistors.slice(0, 4) }, LAYOUTS.bridge.diamond), 200);
});

test("no layout changes the reading, and every layout draws", () => {
  let seed = 7;
  const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const name of ["chain", "bridge"] as const) {
    const right = ohms(NETS[name], Object.values(LAYOUTS[name])[0]);
    for (let i = 0; i < 300; i++) {
      const l: Layout = Object.fromEntries(NETS[name].dots.map((d) => [d.id, [AREA.left + random() * 312, AREA.top + random() * 166]]));
      if (joins(NETS[name], l) !== "none") continue;
      near(ohms(NETS[name], l), right);
      assert.doesNotMatch(scene(name, l, true), /NaN|undefined/);
    }
    for (const l of Object.values(LAYOUTS[name])) assert.doesNotMatch(scene(name, l, true), /NaN|undefined/);
    assert.match(render(name), /svg/);
  }
});

test("a dot let go near another snaps onto it, and one let go elsewhere stays", () => {
  const l: Layout = { ...LAYOUTS.chain.row, n3: [60, 110] };
  assert.deepEqual(drop(l, "n3").n3, l.n1);
  assert.deepEqual(drop({ ...l, n3: [100, 160] }, "n3").n3, [100, 160]);
});
