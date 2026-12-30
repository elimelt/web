import assert from "node:assert/strict";
import { test } from "node:test";
import { series, speed } from "./render.ts";

test("what the text says of the disk", () => {
  const micros = (bytes: number): number => bytes / speed(bytes);
  const model = (bytes: number): number => 50 + bytes / 2500; // 50 microseconds, then 2.5 GB/s
  for (const [bytes] of series) assert.ok(Math.abs(model(bytes) / micros(bytes) - 1) < 0.25, `${bytes}`);
  assert.equal((2 ** 15 / 2500).toFixed(0), "13");
  assert.equal(((64 * micros(2 ** 15)) / 1000).toFixed(1), "4.0");
  assert.equal((micros(2 ** 21) / 1000).toFixed(1), "0.8");
});
