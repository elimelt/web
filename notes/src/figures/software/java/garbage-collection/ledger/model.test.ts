import assert from "node:assert/strict";
import { test } from "node:test";
import results from "../../../../../../content/software/java/garbage-collection-experiments/results.json" with { type: "json" };
import reference from "../../../../../../content/software/java/garbage-collection-experiments/ledger.json" with { type: "json" };
import survivors from "../../../../../../content/software/java/garbage-collection-experiments/survivors.json" with { type: "json" };
import { HEAPS, TOTAL, rows } from "./model.ts";

const KEY: Record<string, string> = { Serial: "serial", Parallel: "parallel", G1: "g1", ZGC: "zgen", Shenandoah: "shen" };

test("agrees with ledger.py for all fifteen bars", () => {
  let seen = 0;
  for (const heap of HEAPS) {
    for (const r of rows(results.runs, heap)) {
      const x = reference.find((q) => q.collector === KEY[r.name] && q.heap_mb === heap)!;
      assert.ok(Math.abs(r.stopped - x.stopped_s) < 0.006 && Math.abs(r.waiting - x.waiting_s) < 0.006 && Math.abs(r.cpu - x.gc_cpu_s) < 0.006);
      assert.equal(Math.round(r.krps), x.krps);
      assert.ok(r.stopped + r.waiting < TOTAL);
      seen++;
    }
  }
  assert.equal(seen, 15);
});

test("what the text says about the bars", () => {
  for (const heap of HEAPS) {
    const all = rows(results.runs, heap);
    const least = (f: (r: (typeof all)[number]) => number) => all.reduce((a, b) => (f(b) < f(a) ? b : a)).name;
    assert.equal(least((r) => r.stopped), "Shenandoah");
    assert.equal(least((r) => r.krps), "Shenandoah");
  }
});

test("the predicted collections and the survivors printed in the text", () => {
  const MB = 2 ** 20;
  const eden: Record<number, number> = { 300: 80, 600: 160, 1200: 320 };
  const predicted = HEAPS.map((h) => Math.round((rows(results.runs, h)[0].krps * 1000 * 3550 * 10) / (eden[h] * MB)));
  assert.deepEqual(predicted, [38, 87, 54]);
  assert.deepEqual([survivors["s600.log"], survivors["s1200.log"]].map((s) => [(s.first_time_bytes / MB).toFixed(1), Math.round(s.survivor_space_bytes / MB)]), [["1.7", 11], ["3.3", 22]]);
});
