import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MAX_RATE, MIN_RATE, places, ticks } from "./model.ts";

const recorded = readFileSync(new URL("../../../../../../content/systems/performance/profiling-tracing-flame-graphs-experiments/aliasing.txt", import.meta.url), "utf8");

test("the recorded five-second runs, sample for sample at 100 Hz and within signal delay at 99", () => {
  const rows = [...recorded.matchAll(/periodic rate=(\d+) offset_ms=([\d.]+) samples=(\d+) phase_a=(\d+)/g)].map((m) => m.slice(1).map(Number));
  assert.equal(rows.length, 10);
  for (const [rate, start, samples, a] of rows) {
    const t = ticks(rate, start, 5);
    const inA = t.filter((x) => x.inA).length;
    assert.equal(t.length, samples);
    if (rate === 100) assert.equal(inA, a);
    else assert.ok(Math.abs(inA - a) <= 5, `${start}: ${inA} against ${a}`);
  }
});

test("the number of places is what a count finds", () => {
  for (let rate = MIN_RATE; rate <= MAX_RATE; rate++) {
    const seen = new Set(ticks(rate, 0, 60).map((t) => t.at.toFixed(9)));
    assert.equal(seen.size, places(rate), String(rate));
  }
});

test("what the note says of particular rates", () => {
  const share = (rate: number, start: number) => {
    const t = ticks(rate, start);
    return t.filter((x) => x.inA).length / t.length;
  };
  const starts = Array.from({ length: 100 }, (_, i) => i / 10);
  const range = (rate: number) => [...new Set(starts.map((s) => Math.round(100 * share(rate, s))))].sort((a, b) => a - b);
  assert.deepEqual(range(100), [0, 100]);
  assert.deepEqual(range(50), [0, 100]);
  assert.deepEqual(range(200).map((x) => 10 * Math.round(x / 10)).filter((x, i, a) => a.indexOf(x) === i), [0, 50]);
  for (const x of [...range(99), ...range(101)]) assert.ok(x >= 18 && x <= 21, String(x));
  assert.deepEqual([places(99), places(100), places(125), places(200)], [99, 1, 5, 2]);
});
