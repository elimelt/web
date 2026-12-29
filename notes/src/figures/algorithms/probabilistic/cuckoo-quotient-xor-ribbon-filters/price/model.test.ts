import assert from "node:assert/strict";
import test from "node:test";
import { bloom, crossing, cuckoo, fuse, lg, quotient, ribbon, xor } from "./model.ts";

const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

// Printed by filter-experiments/price.py.
test("bits per key at 1% and 0.01%", () => {
  const at = (rate: number) => [bloom, cuckoo, quotient, xor, fuse, ribbon].map((f) => f(lg(1 / rate)));
  [9.59, 10.07, 10.55, 8.17, 7.47, 7.11].forEach((v, i) => near(at(0.01)[i], v, 0.006));
  [19.17, 17.07, 17.93, 16.34, 14.95, 14.22].forEach((v, i) => near(at(1e-4)[i], v, 0.006));
});

test("crossings", () => {
  near(2 ** -crossing(cuckoo, bloom), 0.0042, 0.00005);
  near(2 ** -crossing(quotient, bloom), 0.00137, 0.00002);
});

// Recorded with real keys: F.txt and G.txt, mean false positives of three builds.
test("the formulas give the recorded sizes at the recorded rates", () => {
  near(cuckoo(lg(1 / 1.8542e-3)), 12.632, 0.02);
  near(quotient(lg(1 / 3.5162e-3)), 12.222, 0.02);
  near(xor(lg(1 / 3.9017e-3)), 9.84, 0.02);
  near(fuse(lg(1 / 3.9081e-3)), 9.018, 0.03);
  near(ribbon(lg(1 / 3.9148e-3)), 8.56, 0.02);
});
