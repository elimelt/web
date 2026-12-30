import assert from "node:assert/strict";
import test from "node:test";
import { CHANGES, bounds, carriedBy, change, routes } from "../late/model.ts";
import { FALSE_ROUTE, MOST, outcome, report } from "./model.ts";
import { drawing, readout, render } from "./render.ts";

const steps = Array.from({ length: MOST * 2 + 1 }, (_, i) => i / 2);

test("the routes add up to what the block method finds", () => {
  for (const l of [0, 1.5, 3.5, 6]) {
    const sums = routes(l).map((r) => r.sum);
    assert.deepEqual({ latest: Math.max(...sums), earliest: Math.min(...sums) }, bounds(l));
  }
  assert.deepEqual(routes().filter((r) => r.sum === 8).map((r) => r.via.join(" ")), [FALSE_ROUTE]);
});

test("without the 8 ns route the report says 5, and no change with s on time is later", () => {
  assert.equal(report(0, false), 5);
  assert.equal(report(0, true), 5);
});

test("crossing out only that route is safe for every change and every lateness of s", () => {
  for (const { from, to } of CHANGES)
    for (let l = 0; l <= 10; l += 0.25) {
      const last = change(from, to, l).y.at(-1)?.t ?? 0;
      // Quiet inputs count from 0, a late s from when it changes.
      assert.ok(last <= report(l, false), `${JSON.stringify([from, to])} ${l}: ${last}`);
    }
});

test("the route opens once s is more than 3 ns late, and then s's own route ends later", () => {
  for (const l of steps) {
    const o = outcome(l, false);
    assert.equal(o.via.join(" "), l > 3 ? FALSE_ROUTE : "s m1 slow2 y", String(l));
    assert.equal(o.t, l > 3 ? 8 : 5 + l);
    assert.equal(o.says, 5 + l);
    assert.equal(o.edges.y.length, 1);
    assert.equal(outcome(l, true).says, 5);
    assert.equal(outcome(l, true).t > 5, l > 0);
    for (const d of [false, true]) assert.doesNotMatch(drawing(l, d) + readout(l, d), /NaN|undefined/);
  }
  assert.match(render(), /y moves at 8 ns, by the excluded path from a.*The report says 5, which is too early/);
  assert.deepEqual(carriedBy(change({ a: 0, b: 0, s: 0 }, { a: 1, b: 0, s: 0 })), []);
});
