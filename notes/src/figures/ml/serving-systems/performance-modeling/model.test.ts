// The figures' numbers against floors.json, which floor.py wrote, and the
// formulas against counting every operation and byte of a small product.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { H100, HAND, LLAMA_N, NUMPY, XEON, XEON_N, flops, floor, intensity, longest, moved, ridgeRows, step } from "./model.ts";

const want = JSON.parse(readFileSync(new URL("../../../../../content/ml/serving-systems/performance-modeling/floors.json", import.meta.url), "utf8"));
const near = (a: number, b: number) => assert.ok(Math.abs(a / b - 1) < 1e-9, `${a} is not ${b}`);

test("runs and floors on the CPU", () => {
  for (const w of want.cpu) {
    near(1e3 * floor(w.rows, XEON_N, 4, XEON), w.floor);
    near(NUMPY.find((r) => r.rows === w.rows)!.ms, w.numpy);
    if (w.hand) near(HAND.find((r) => r.rows === w.rows)!.ms, w.hand);
  }
});

test("floors on the H100", () => {
  for (const w of want.gpu) {
    near(1e6 * floor(w.tokens, LLAMA_N, 2, H100), w.us);
    near(intensity(w.tokens, LLAMA_N, 2), w.intensity);
  }
  near(ridgeRows(LLAMA_N, 2, H100), want.ridge_rows.h100);
  near(ridgeRows(XEON_N, 4, XEON), want.ridge_rows.xeon);
});

test("serving steps", () => {
  for (const w of want.steps.filter((s: { peak: number }) => s.peak === 280)) {
    const s = step(w.tokens, w.link === "nic" ? "card" : "nvlink");
    for (const k of ["memory", "compute", "network"] as const) near(1e3 * s[k], w[k]);
    near(w.tokens / s[longest(s)] / 8, w.rate);
  }
});

test("operations and bytes, counted one at a time", () => {
  const [rows, n, size] = [3, 5, 4];
  let ops = 0;
  const touched = new Set<string>();
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < n; j++) {
      touched.add(`y${i},${j}`);
      for (let k = 0; k < n; k++) {
        touched.add(`x${i},${k}`).add(`w${k},${j}`);
        ops += 2;
      }
    }
  assert.equal(flops(rows, n), ops);
  assert.equal(moved(rows, n, size), touched.size * size);
});

test("the marked crossing of memory and arithmetic", () => {
  const s = step(640, "nvlink");
  near(s.memory, s.compute);
  near(want.break_even["280"], 640);
});
