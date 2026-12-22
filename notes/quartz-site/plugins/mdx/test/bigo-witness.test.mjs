// Checks the big-O witness model against closed forms and brute force: the
// quadratic formula for the note's f(n) = 3n^2 + 10n + 5 against n^2, the
// note's witnesses (4, 11) and (18, 1), linear pairs, and random polynomial
// pairs scanned n by n far past every root.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/bigo-witness/model.ts");
const r = await load("components/bigo-witness/render.ts");

const F = [5, 10, 3, 0];
const G = [0, 0, 1, 0];
// Exact integer check of 10 f(n) <= cT g(n) (c = cT / 10), independent of the model.
const holds = (f, g, cT, n) => {
  const N = BigInt(n);
  const ev = (p) => p.reduceRight((acc, a) => acc * N + BigInt(a), 0n);
  return ev(f) >= 0n && 10n * ev(f) <= BigInt(cT) * ev(g);
};

test("the note's worked example: (4, 11) and (18, 1) are minimal, and n = 10 fails for c = 4", () => {
  assert.equal(m.threshold(F, G, 40), 11);
  assert.equal(m.threshold(F, G, 180), 1);
  assert.equal(m.firstFailure(F, G, 40, 10), 10);
  assert.equal(m.firstFailure(F, G, 40, 11), null);
  assert.equal(m.firstFailure(F, G, 180, 1), null);
  assert.equal(m.limit(F, G), 3);
  // c = 3, the leading coefficient itself, never works: 3n^2 < 3n^2 + 10n + 5.
  assert.equal(m.threshold(F, G, 30), Infinity);
  assert.equal(m.firstFailure(F, G, 30, 500), 500);
});

test("thresholds for 3n^2 + 10n + 5 against n^2 match the quadratic formula", () => {
  for (let cT = 31; cT <= 200; cT++) {
    const a = cT / 10 - 3;
    const root = (10 + Math.sqrt(100 + 20 * a)) / (2 * a); // largest root of a n^2 - 10 n - 5
    let n = Math.max(1, Math.ceil(root - 1e-9));
    // The float root can sit a hair off an integer; settle it exactly.
    if (n > 1 && holds(F, G, cT, n - 1)) n -= 1;
    if (!holds(F, G, cT, n)) n += 1;
    assert.equal(m.threshold(F, G, cT), n, `c = ${cT / 10}`);
  }
});

test("linear pairs: a n + b against n has threshold ceil(b / (c - a))", () => {
  for (let a = 1; a <= 5; a++) {
    for (let b = 0; b <= 40; b += 7) {
      for (let cT = 10 * a + 1; cT <= 200; cT += 3) {
        const expected = Math.max(1, Math.ceil((10 * b) / (cT - 10 * a)));
        assert.equal(m.threshold([b, a, 0, 0], [0, 1, 0, 0], cT), expected, `${a}n + ${b}, c = ${cT / 10}`);
      }
    }
  }
});

test("n^2 against n has no witness for any c", () => {
  const f = [0, 0, 1, 0];
  const g = [0, 1, 0, 0];
  assert.equal(m.limit(f, g), Infinity);
  for (let cT = 1; cT <= 200; cT++) {
    assert.equal(m.threshold(f, g, cT), Infinity);
    // n^2 > c n exactly when n > c.
    assert.equal(m.firstFailure(f, g, cT, 1), Math.floor(cT / 10) + 1);
  }
  const pl = m.plane(f, g);
  assert.ok(pl.thresholds.every((t) => t === Infinity));
});

function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

test("random polynomial pairs agree with a brute-force scan", () => {
  const rand = rng(7);
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  const LIMIT = 4000;
  let finite = 0;
  for (let trial = 0; trial < 300; trial++) {
    const df = int(0, 3);
    const dg = int(df === 0 ? 0 : df - 1, 3);
    const poly = (d) => [0, 1, 2, 3].map((i) => (i > d ? 0 : i === d ? int(1, 6) : int(-20, 20)));
    const f = poly(df);
    const g = poly(dg);
    const cT = int(1, 200);
    // Reference: the last failing n up to LIMIT, which is past every root for these sizes.
    let last = 0;
    for (let n = 1; n <= LIMIT; n++) if (!holds(f, g, cT, n)) last = n;
    const t = m.threshold(f, g, cT);
    if (last === LIMIT) {
      assert.equal(t, Infinity, `f=${f} g=${g} c=${cT / 10}`);
    } else {
      assert.equal(t, last + 1, `f=${f} g=${g} c=${cT / 10}`);
      finite++;
    }
    for (const n0 of [1, 2, 5, 17, 60]) {
      let first = null;
      for (let n = n0; n <= LIMIT; n++) {
        if (!holds(f, g, cT, n)) {
          first = n;
          break;
        }
      }
      assert.equal(m.firstFailure(f, g, cT, n0), first, `f=${f} g=${g} c=${cT / 10} n0=${n0}`);
    }
  }
  assert.ok(finite > 50, `${finite} pairs with a finite threshold`);
});

test("the exact sign survives values past 2^53", () => {
  // 4n^3 - K with K = 4 * 130000^3 - 1: at n = 130000 the terms reach 1.8e16,
  // past 2^53, while the value is exactly 1, so the BigInt path decides.
  const K = 4 * 130000 ** 3 - 1;
  assert.ok(Number.isSafeInteger(K));
  const p = [-K, 0, 0, 4];
  assert.equal(m.sign(p, 130000), 1);
  assert.equal(m.sign(p, 129999), -1);
  assert.equal(m.sign([-1, 100, 0, 1], 1), 1);
});

test("parse reads the expression set and rejects what it can't", () => {
  assert.deepEqual(m.parse("3n^2 + 10n + 5").poly, F);
  assert.deepEqual(m.parse("n²").poly, G);
  assert.deepEqual(m.parse("2*n - 1").poly, [-1, 2, 0, 0]);
  assert.deepEqual(m.parse("n^3 − 4n^3 + 4n^3").poly, [0, 0, 0, 1]);
  assert.equal(m.format(F), "3n² + 10n + 5");
  for (const bad of ["", "n^4", "-n^2", "2^n", "n log n", "101n", "3n 2", "0"]) assert.equal(m.parse(bad).ok, false, bad);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="bigo-witness"/);
  const inputs = html.match(/<input\b[^>]*>/g);
  assert.equal(inputs.length, 2);
  for (const i of inputs) assert.match(i, /\bdisabled\b/);
  assert.match(html, /fails at n = 10:<\/strong> f\(10\) = 405 &gt; 4·g\(10\) = 400/);
  assert.match(html, /smallest n₀ is 11/);
  assert.match(html, /class="bigo-witness-region"/);
  assert.match(html, /\(18, 1\)/);
  assert.doesNotMatch(html, /undefined|NaN/);
  const other = r.render({ f: "n^2", g: "n" });
  assert.match(other, /grows without bound/);
});
