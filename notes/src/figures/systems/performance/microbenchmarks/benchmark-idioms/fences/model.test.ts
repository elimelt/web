import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { difference, EARLIER, key, MEASURED, times, WORK, type Fences } from "./model.ts";
import { places, render } from "./render.ts";

const all: Fences[] = Array.from({ length: 8 }, (_, i) => ({ a: !!(i & 1), b: !!(i & 2), c: !!(i & 4) }));
const file = "../../../../../../../content/systems/performance/microbenchmarks/benchmark-idioms-experiments/times.txt";

test("the differences are those of the recorded run", () => {
  const text = readFileSync(new URL(file, import.meta.url), "utf8");
  const run = text.split("\nfences.c\n")[1];
  for (const f of all) {
    const line = run.split("\n").find((l) => l.startsWith(`${key(f)}- `))!;
    const [, withWork, without] = line.match(/^\S+\s+(\d+) \(\d+, \d+\)\s+(\d+)/)!;
    assert.deepEqual(MEASURED[key(f)], [Number(withWork), Number(without)]);
  }
});

test("lengths of the chains", () => {
  assert.equal(EARLIER, Math.round((40 * 3) / 1.214));
  assert.equal(WORK, Math.round((30 * 3) / 1.214));
});

test("the drawn order agrees with the measured differences", () => {
  for (const f of all) {
    const t = times(f);
    if (f.a) assert.ok(t.t0 >= t.earlier[1]);
    else assert.ok(t.t0 < t.earlier[1]);
    if (f.b) assert.ok(t.work[0] >= t.t0);
    // A fence before the second reading: not until both chains are done.
    if (f.c) assert.ok(t.t1 >= t.work[1] && t.t1 >= t.earlier[1]);
    if (f.a && !f.c) assert.ok(t.t1 < t.work[1]);
    // The drawn distance is the measured one.
    assert.equal(t.t1 - t.t0, difference(f));
  }
});

test("everything stays inside the chart, and the markup is complete", () => {
  for (const f of all) for (const p of Object.values(places(f))) assert.ok(parseFloat(p.left) + parseFloat(p.width) <= 100);
  assert.match(render(), /t1 − t0 = 118 ticks/);
  assert.equal(render().match(/<button/g)!.length, 3);
});
