import assert from "node:assert/strict";
import { test } from "node:test";
import { cost } from "./cost.ts";
import { Caller, MOST } from "./run.ts";
import { runs } from "./recorded.ts";
import { replay } from "./replay.ts";

for (const run of runs("74").filter((r) => r.rows.length))
  test(`the model takes the kernel's path: ${run.name}`, () => {
    const { cache, pairs } = replay(run);
    pairs.forEach(({ step, row, samePage }, i) => {
      const { slabs, partial, main, spare, full, empty } = step;
      assert.deepEqual([slabs, partial, main, spare, full, empty], row.state, `call ${i}`);
      assert.ok(samePage, `page of call ${i}`);
    });
    // what slabinfo calls active is what the caller holds and what waits in arrays
    const kept = run.shape.keep ? Math.ceil(run.shape.n / run.shape.keep) : 0;
    assert.equal(run.after[0][0], cache.waiting() + kept);
  });

test("the costs in the figure are the recorded ones, the fitted ones within 1% in all", () => {
  const all = runs("74").filter((r) => r.shape.size === 192).flatMap((r) => replay(r).pairs).filter((p) => !p.row.interrupted);
  let fitted = 0;
  let counted = 0;
  for (const { kind, step, row } of all) {
    const c = cost(kind, step);
    if (step.path !== "slabs") assert.ok(Math.abs(c - row.cost) <= 1, `${kind} ${step.path}: ${c} and ${row.cost}`);
    else {
      fitted += c;
      counted += row.cost;
      assert.ok(Math.abs(c / row.cost - 1) <= 0.5, `${kind}: ${c} and ${row.cost}`);
    }
  }
  assert.ok(Math.abs(fitted / counted - 1) < 0.01);
});

test("the caller holds what it should, and every place is counted once", () => {
  const c = new Caller();
  for (const [n, order] of [[900, "oldest"], [-300, "random"], [5000, "oldest"], [-700, "newest"], [-9000, "random"]] as const) {
    c.go(n, order);
    assert.ok(c.held.length <= MOST);
    const pages = c.pages();
    assert.equal(pages.reduce((t, p) => t + p.held, 0), c.held.length);
    assert.equal(pages.reduce((t, p) => t + p.waiting, 0), c.cache.waiting());
    assert.ok(pages.every((p) => p.held + p.waiting <= 21));
  }
  assert.equal(c.held.length, 0);
});

test("numbers in the text", () => {
  const after = (script: string) => {
    const c = new Caller();
    c.script(script);
    return c;
  };
  const all = after("+600 -600oldest");
  assert.deepEqual([all.cache.slabs.size, all.cache.waiting(), all.calls.some((q) => q.step.returned > 0)], [29, 600, false]);
  const big = after("+2000 -2000random");
  assert.equal(big.cache.waiting(), 720);
  assert.ok(big.cache.slabs.size >= 95 && big.cache.slabs.size <= 96);
});

test("no pattern of calls leaves the two arrays more than once in 60", () => {
  // shortest way, over every pattern, from the state after one trip out to the next trip
  const M = 60;
  const step = (a: number, b: number, d: 1 | -1): [number, number, boolean] => {
    if (d > 0) return a < M ? [a + 1, b, false] : b < M ? [b + 1, a, false] : [1, M, true];
    return a > 0 ? [a - 1, b, false] : b > 0 ? [b - 1, a, false] : [M - 1, 0, true];
  };
  for (const start of [[1, M], [M - 1, 0]]) {
    const seen = new Set([start.join()]);
    let edge = [start];
    let calls = 0;
    for (let found = false; !found; calls++) {
      const next: number[][] = [];
      for (const [a, b] of edge)
        for (const d of [1, -1] as const) {
          const [x, y, out] = step(a, b, d);
          found ||= out;
          if (seen.has(`${x},${y}`)) continue;
          seen.add(`${x},${y}`);
          next.push([x, y]);
        }
      edge = next;
    }
    assert.equal(calls, M);
  }
});
