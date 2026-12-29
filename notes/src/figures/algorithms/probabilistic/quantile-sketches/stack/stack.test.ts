// The drawn stack against the timings themselves.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { data } from "./render.ts";

const raw = gunzipSync(readFileSync(new URL("../../../../../../content/algorithms/probabilistic/quantile-experiments/stream.u16.gz", import.meta.url)));
const read = Array.from({ length: data.read }, (_, i) => raw.readUInt16LE(2 * i));

test("the counts add up to the timings read", () => {
  assert.equal(data.levels.reduce((sum, { values }, h) => sum + values.length * 2 ** h, 0), data.read);
  assert.equal(data.levels.reduce((sum, { values }) => sum + values.length, 0), 549);
});

test("every kept value was read, and every buffer fits its room", () => {
  const seen = new Set(read);
  data.levels.forEach(({ room, values }, h) => {
    assert.equal(room, Math.ceil(200 * (2 / 3) ** (data.levels.length - 1 - h)));
    assert.ok(values.length <= room && values.every((v) => seen.has(v)));
  });
});

test("counting with the kept values is off by less than 1.6%", () => {
  for (let x = 1; x <= 30000; x += 7) {
    const kept = data.levels.reduce((sum, { values }, h) => sum + values.filter((v) => v <= x).length * 2 ** h, 0);
    assert.ok(Math.abs(kept - read.filter((v) => v <= x).length) <= 0.016 * data.read);
  }
});
