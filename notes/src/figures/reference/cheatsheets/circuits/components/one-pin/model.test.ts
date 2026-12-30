import assert from "node:assert/strict";
import { test } from "node:test";
import { drain, loadLine, nmos, npn } from "./model.ts";
import { panels } from "./render.ts";

const near = (a: number, b: number, by: number): void => assert.ok(Math.abs(a - b) <= by, `${a} is not within ${by} of ${b}`);
/** Where a current that grows with v crosses the load line, found by halving. */
const cross = (f: (v: number) => number): number => {
  let [lo, hi] = [0, 5];
  for (let n = 0; n < 80; n++) {
    const m = (lo + hi) / 2;
    if (f(m) > loadLine(m)) hi = m;
    else lo = m;
  }
  return lo;
};

test("the NMOS formula lands where bisection does", () => {
  for (let pin = 1.05; pin <= 5; pin += 0.05) near(nmos(pin).v, cross((v) => drain(pin, v)), 1e-6);
});

test("the NPN hand model stays near a transport model", () => {
  const VT = 0.02585;
  const collector = (ib: number) => (v: number): number => {
    const e = Math.exp(-v / VT);
    return (ib / (1 / 100 + e / 5)) * (1 - e - e / 5);
  };
  for (let pin = 0.8; pin <= 5; pin += 0.1) near(npn(pin).i, collector(pin - 0.7)(cross(collector(pin - 0.7))), 2);
});

test("the numbers the note prints", () => {
  near(npn(3.3).i, 48, 1e-9);
  near(npn(3.3).heat, 9.6, 1e-9);
  near(nmos(3.3).i, 47.8, 0.05);
  near(nmos(3.3).v, 0.218, 0.0005);
  near(nmos(3.3).heat, 10.4, 0.05);
  near(nmos(1.8).i, 32, 1e-9);
  near(nmos(1.8).v, 1.8, 1e-9);
  near(nmos(1.8).heat, 57.6, 1e-9);
  assert.equal(npn(1.8).region, "saturation");
  assert.equal(nmos(1.8).region, "saturation");
  assert.equal(nmos(3.3).region, "triode");
  // The edges: 1.18 V for the NPN, 1.905 V for the NMOS.
  assert.equal(npn(1.179).region, "active");
  assert.equal(npn(1.181).region, "saturation");
  assert.equal(nmos(1.904).region, "saturation");
  assert.equal(nmos(1.906).region, "triode");
});

test("every position of the slider draws", () => {
  for (let n = 0; n <= 50; n++) assert.doesNotMatch(panels(n / 10), /NaN|undefined/);
});
