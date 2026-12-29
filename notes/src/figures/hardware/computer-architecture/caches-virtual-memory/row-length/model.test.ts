import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { column, missesPerElement, occupancy } from "./model.ts";

const lab = new URL("../../../../../../content/hardware/computer-architecture/caches-experiments/", import.meta.url);
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

test("a row of r blocks sends the column to 64 / gcd(r, 64) sets, evenly", () => {
  for (let n = 64; n <= 640; n += 8) {
    const c = column(n);
    assert.equal(c.sets, Math.min(n, 64 / gcd(n / 8, 64)));
    assert.ok(c.most - c.least <= 1);
    assert.equal(occupancy(n).reduce((a, b) => a + b), n);
  }
});

test("the bars above are the C program's counts, and this model's too", () => {
  const lines = readFileSync(new URL("out/row_sweep.txt", lab), "utf8").trim().split("\n").map((l) => l.split(" "));
  const counted = new Map(lines.map((l) => [Number(l[0]), Number(l[2])]));
  data.misses.forEach((m, k) => {
    const n = data.from + k;
    assert.equal(m, counted.get(n));
    if (n % 4 === 0 || n === 225 || n === 257) assert.ok(Math.abs(missesPerElement(n) - m) < 0.0006, `${n}`);
  });
});

test("the bars below are the medians of the recorded runs", () => {
  const runs = readFileSync(new URL("out/transpose-sweep.jsonl", lab), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { n: number; ns_per_elem: number });
  data.ns.forEach((t, k) => {
    const three = runs.filter((r) => r.n === data.from + k).map((r) => r.ns_per_elem).sort((a, b) => a - b);
    assert.equal(three.length, 3);
    assert.equal(t, three[1]);
  });
});

test("a column that overflows its sets is what makes a size slow", () => {
  data.misses.forEach((m, k) => {
    const n = data.from + k;
    assert.equal(column(n).most > 12, m > 1, `${n}: misses`);
    assert.equal(column(n).most > 12, data.ns[k] > 0.6, `${n}: time`);
  });
});
