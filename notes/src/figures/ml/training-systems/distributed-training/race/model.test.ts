import assert from "node:assert/strict";
import { test } from "node:test";
import reference from "./reference.json" with { type: "json" };
import { WORKERS, at, run, total, type Algo } from "./model.ts";

const REF = reference as Record<string, Record<Algo, number[][][]>>;

test("every state is the one ring_reference.py reaches", () => {
  for (const n of WORKERS) for (const algo of ["ring", "ps"] as const) assert.deepEqual(run(algo, n).map((s) => s.value), REF[n][algo]);
});

test("total times are 2(N-1)/N for the ring and 2(N-1) for one server", () => {
  for (const n of WORKERS) {
    assert.ok(Math.abs(total("ring", n) - (2 * (n - 1)) / n) < 1e-9);
    assert.ok(Math.abs(total("ps", n) - 2 * (n - 1)) < 1e-9);
  }
});

test("at the end everyone holds the sum, and both ways have moved the same bytes", () => {
  for (const n of WORKERS) {
    for (const algo of ["ring", "ps"] as const) {
      const end = at(algo, n, total(algo, n));
      assert.ok(end.done && end.level.flat().every((x) => x === 1));
      const moved = end.sent.reduce((a, b) => a + b);
      assert.ok(Math.abs(moved - 2 * (n - 1)) < 1e-9);
      assert.ok(!at(algo, n, total(algo, n) - 0.01).done);
    }
  }
});

test("no port ever moves more than its bandwidth, and levels never fall", () => {
  const dt = 0.05;
  for (const n of WORKERS) {
    for (const algo of ["ring", "ps"] as const) {
      let last = at(algo, n, 0);
      for (let t = dt; t <= 10; t += dt) {
        const now = at(algo, n, t);
        for (let w = 0; w < n; w++) {
          assert.ok(now.got[w] - last.got[w] <= dt + 1e-9 && now.sent[w] - last.sent[w] <= dt + 1e-9);
          now.level[w].forEach((x, c) => assert.ok(x >= last.level[w][c] - 1e-9));
        }
        last = now;
      }
    }
  }
});
