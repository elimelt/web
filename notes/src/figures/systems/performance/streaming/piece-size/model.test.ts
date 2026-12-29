import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BYTES, FIRST, GIB, LAST, MEASURED, PER_CALL, bytes, calls, modelTime, place, time } from "./model.ts";

const raw = readFileSync(new URL("../../../../../../content/systems/performance/streaming-experiments/iopath-results.jsonl", import.meta.url), "utf8")
  .trim().split("\n").map((l) => JSON.parse(l)).filter((r) => r.mode === "read");

test("the points are the medians and ranges of the raw runs", () => {
  assert.equal(MEASURED.length, 8);
  for (const m of MEASURED) {
    const ms = raw.filter((r) => Number(r.arg) === m.size).map((r) => r.sec * 1e3).sort((a, b) => a - b);
    assert.equal(ms.length, 9);
    assert.ok(Math.abs(ms[4] - m.ms) < 0.06 && Math.abs(ms[0] - m.min) < 0.06 && Math.abs(ms[8] - m.max) < 0.06);
  }
});

test("calls per GiB are the counted ones, less the four that aren't full reads", () => {
  for (const r of raw) assert.equal(r.syscalls, calls(Number(r.arg)) + 4);
});

test("two prices predict every size up to 1 MiB within its measured range, and not the two above", () => {
  for (const m of MEASURED) {
    const inside = modelTime(m.size) >= m.min && modelTime(m.size) <= m.max;
    assert.equal(inside, m.size <= 2 ** 20, bytes(m.size));
  }
  assert.ok(Math.abs(PER_CALL * 1e3 - 0.11) < 0.005, "about 0.11 microseconds a call");
  assert.ok(Math.abs(BYTES - 135) < 1);
});

test("times are given only where there is a reason for them", () => {
  assert.equal(time(4096)?.from, "measured");
  assert.equal(time(1024)?.from, "model");
  for (let k = 21; k <= LAST; k++) assert.equal(time(2 ** k)?.from ?? null, k === 22 || k === 23 ? "measured" : null);
});

test("axis and sizes", () => {
  assert.equal(place(2 ** FIRST), 0);
  assert.equal(place(GIB), 1);
  assert.equal(bytes(20 * 65536), "1.25 MiB");
  assert.equal(bytes(20 * 4096), "80 KiB");
  assert.equal(bytes(2048), "2 KiB");
  assert.equal(bytes(20 * GIB), "20 GiB");
  assert.equal(bytes(200 * 65536), "12.5 MiB");
});
