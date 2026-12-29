import assert from "node:assert/strict";
import { test } from "node:test";
import { series, speed } from "./render.ts";

test("what the text says of the disk", () => {
  const micros = (bytes: number, mbs: number): number => bytes / mbs;
  const model = (bytes: number): number => 50 + bytes / 2500; // 50 microseconds, then 2.5 GB/s
  for (const [bytes, , median] of series["1"]) assert.ok(Math.abs(model(bytes) / micros(bytes, median) - 1) < 0.25, `${bytes}`);
  assert.equal(((64 * micros(32768, speed("1", 32768))) / 1000).toFixed(1), "4.0");
  assert.equal((micros(2 ** 21, speed("1", 2 ** 21)) / 1000).toFixed(1), "0.8");
  assert.ok(speed("16", 32768) > 2.5 * speed("1", 32768) && speed("16", 32768) < 0.75 * speed("16", 2 ** 21));
});
