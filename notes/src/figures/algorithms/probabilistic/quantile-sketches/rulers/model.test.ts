// The marks again, from the values themselves, against what rulers.py wrote.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { MARKS, answer, askFor, at, data } from "./model.ts";
import { draw } from "./render.ts";

const raw = gunzipSync(readFileSync(new URL("../../../../../../content/algorithms/probabilistic/quantile-experiments/stream.u16.gz", import.meta.url)));
const sorted = Array.from({ length: raw.length / 2 }, (_, i) => raw.readUInt16LE(2 * i)).sort((a, b) => a - b);
const n = sorted.length;

test("marks by position are the middles of sixty equal shares", () => {
  assert.deepEqual(data.position.map((m) => m[0]), Array.from({ length: MARKS }, (_, i) => sorted[Math.ceil(((i + 0.5) * n) / MARKS) - 1]));
});

test("every mark knows how many values are below it and at or below it", () => {
  for (const [v, below, upto] of [...data.position, ...data.value]) {
    assert.equal(below, sorted.filter((x) => x < v).length);
    assert.equal(upto, sorted.filter((x) => x <= v).length);
  }
});

test("bars count each stretch by value once", () => {
  const bars = new Array(MARKS).fill(0);
  for (const x of sorted) bars[Math.max(0, Math.ceil(at(x) * MARKS - 1e-9) - 1)]++;
  assert.deepEqual(data.bars, bars);
});

test("every question is one its value answers", () => {
  for (const [v, q] of data.asks) assert.equal(sorted[q - 1], v);
  for (const p of [10, 50, 90, 99, 99.5, 99.9]) assert.equal(data.asks[askFor(p)][1], p * 1000);
});

test("both promises hold at every question", () => {
  for (const ask of data.asks) {
    assert.ok(Math.abs(answer("position", ask).inPosition) <= 0.5 / MARKS + 1e-5);
    assert.ok(Math.abs(answer("value", ask).inValue) <= data.alpha + 1e-5);
  }
});

test("what the text says about the figure", () => {
  const reads = (p: number, ruler: "position" | "value") => draw(askFor(p)).rulers[ruler];
  assert.equal(reads(99.5, "position").answer, "9,334");
  assert.equal(reads(99.9, "position").answer, "9,334");
  assert.equal(draw(0).rulers.value.answer, "1.1"); // 8.6% above 1, so not "1"
  assert.equal(reads(99.5, "value").inValue, "2.0% too high");
  assert.equal(sorted[Math.ceil((59 * n) / MARKS)], 6266);
  const marks = (ruler: "position" | "value", from: number, to: number) => data[ruler].filter(([v]) => v >= from && v <= to).length;
  assert.deepEqual([marks("position", 8000, 30000), marks("value", 8000, 30000)], [1, 8]);
  const quarter = (k: number) => sorted[(k * n) / 4 - 1];
  assert.deepEqual([marks("position", quarter(1), quarter(3)), marks("value", quarter(1), quarter(3))], [30, 10]);
  const miss = (ruler: "position" | "value") => {
    let sum = 0;
    for (let q = n / 4; q <= (3 * n) / 4; q++) sum += Math.abs(answer(ruler, [sorted[q - 1], q]).inValue);
    return (100 * sum) / (n / 2 + 1);
  };
  assert.equal(miss("position").toFixed(1), "1.4");
  assert.equal(miss("value").toFixed(1), "4.4");
});
