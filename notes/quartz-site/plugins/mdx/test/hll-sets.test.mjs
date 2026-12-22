// Checks the HyperLogLog set-operations figure against a separate Python
// HyperLogLog (hll-sets.gen.py) on the same recorded hashes, and checks the
// merge, the exact counts and the estimator by their defining properties.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/hll-sets/model.ts");
const { HASHES } = await load("components/hll-sets/data.ts");
const { render } = await load("components/hll-sets/component.ts");
const fx = JSON.parse(readFileSync(new URL("./hll-sets.fixture.json", import.meta.url), "utf8"));
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.abs(b), `${what}: ${a} vs ${b}`);

test("the decoded key hashes match the Python decoding", () => {
  assert.equal(HASHES.length, fx.n);
  assert.deepEqual([...HASHES.slice(0, 3)], fx.first);
});

test("sketches and Ertl estimates match the Python reference", () => {
  for (const c of fx.cases) {
    const r = m.estimates(c.p, HASHES, c.a, c.b, c.seed);
    close(r.est.a, c.ea, `|A| p=${c.p}`);
    close(r.est.b, c.eb, `|B| p=${c.p}`);
    close(r.est.union, c.eu, `|A u B| p=${c.p}`);
    const sum = (x) => x.reduce((s, v) => s + v, 0);
    assert.deepEqual([sum(r.sa), sum(r.sb), sum(r.su)], c.regsum);
  }
});

test("the register-wise maximum is the sketch built directly from A ∪ B", () => {
  for (let t = 0; t < 40; t++) {
    const p = [8, 10, 12, 14][t % 4];
    const lo1 = (t * 997) % 15000;
    const a = [lo1, lo1 + 500 + ((t * 331) % 4000)];
    const lo2 = (t * 1543) % 16000;
    const b = [lo2, Math.min(20000, lo2 + 300 + ((t * 701) % 3500))];
    const seed = t % 3;
    const merged = m.merge(m.sketch(p, HASHES, [a], seed), m.sketch(p, HASHES, [b], seed));
    const direct = m.sketch(p, HASHES, [a, b], seed);
    assert.deepEqual([...merged], [...direct]);
  }
});

test("exact sizes follow from the ranges by counting", () => {
  for (const [a, b] of [[[0, 10], [5, 20]], [[0, 10], [10, 20]], [[3, 9], [0, 30]], [[0, 5], [8, 9]]]) {
    const A = new Set(Array.from({ length: a[1] - a[0] }, (_, i) => a[0] + i));
    const B = new Set(Array.from({ length: b[1] - b[0] }, (_, i) => b[0] + i));
    const e = m.exact(a, b);
    assert.equal(e.union, new Set([...A, ...B]).size);
    assert.equal(e.inter, [...A].filter((x) => B.has(x)).length);
  }
});

test("estimates are within a few standard errors of the truth, and the intersection's error grows with |A ∪ B| / |A ∩ B|", () => {
  const p = 12;
  const se = 1.04 / Math.sqrt(1 << p);
  const wide = m.spread(p, HASHES, [0, 12000], [8000, 20000], 40);
  const thin = m.spread(p, HASHES, [0, 10500], [9500, 20000], 40);
  for (const s of [wide, thin]) for (const k of ["a", "b", "union"]) assert.ok(s[k] < 2 * se, `${k} rms ${s[k]}`);
  assert.ok(thin.inter > 3 * wide.inter, `thin ${thin.inter} wide ${wide.inter}`);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = render({});
  assert.match(html, /^<figure class="hll-sets"/);
  assert.equal((html.match(/class="hll-sets-gridsvg"/g) ?? []).length, 3);
  for (const c of html.match(/<(button|select)[^>]*>/g)) assert.match(c, /disabled/);
  assert.match(html, /<td>±\d/);
  assert.match(html, /Over 100 hash functions the measured RMS errors/);
});
