import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BITS, left, ones } from "./model.ts";
import { countTop } from "./render.ts";

const runs = readFileSync(new URL("../../../../../../content/algorithms/probabilistic/bloom-experiments/A.txt", import.meta.url), "utf8")
  .split("\n")
  .filter((l) => l && !l.startsWith("#"))
  .map((l) => l.split(" ").map(Number));

test("the formula agrees with filters of 5.8 million real keys", () => {
  for (let k = 1; k <= 14; k++) {
    const mine = runs.filter((r) => r[1] === BITS && r[2] === k);
    assert.equal(mine.length, 5);
    const passed = mine.reduce((s, r) => s + r[5], 0) / mine.reduce((s, r) => s + r[6], 0);
    const full = mine.reduce((s, r) => s + r[4], 0) / mine.length;
    assert.ok(Math.abs(left(BITS, k)[k] / 1e6 / passed - 1) < 0.004, `k = ${k}`);
    assert.ok(Math.abs(ones(BITS, k) - full) < 0.0005, `k = ${k}`);
  }
});

test("with twice the keys, a filter built and queried here agrees after every probe", () => {
  let seed = 12345;
  const random = () => {
    // mulberry32
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const keys = 40000;
  for (const probes of [3, 7, 14]) {
    const array = new Uint8Array(keys * 5);
    for (let i = 0; i < keys * probes; i++) array[Math.floor(random() * array.length)] = 1;
    const seen = new Array(probes + 1).fill(0);
    for (let q = 0; q < 300000; q++) {
      seen[0]++;
      for (let i = 1; i <= probes && array[Math.floor(random() * array.length)]; i++) seen[i]++;
    }
    left(5, probes).forEach((v, i) => assert.ok(Math.abs(seen[i] / 300000 / (v / 1e6) - 1) < 0.03, `${probes} probes, after ${i}`));
  }
});

test("seven probes are best at 10 bits per key, and no other count gives half ones", () => {
  const ends = Array.from({ length: 16 }, (_, i) => left(BITS, i + 1)[i + 1]);
  assert.equal(ends.indexOf(Math.min(...ends)), 6);
  assert.ok(Math.abs(ones(BITS, 7) - 0.5) < 0.005);
  assert.equal(ones(5, 7), ones(10, 14));
});

test("the count stays inside the box and off the rules", () => {
  for (const bits of [BITS, BITS / 2])
    for (let k = 1; k <= 16; k++) {
      const top = countTop(k, bits);
      assert.ok(top > -8 && top < 95, `${bits} bits, ${k} probes: ${top}`);
      for (const t of [1e6, 1e5, 1e4]) {
        const rule = (100 * Math.log(1e6 / t)) / Math.log(1e6 / 4000);
        assert.ok(rule < top || rule > top + 6.3, `${bits} bits, ${k} probes, on the rule of ${t}`);
      }
    }
});
