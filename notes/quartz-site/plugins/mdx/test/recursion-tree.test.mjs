// Checks the recursion-tree figure against independent references: the
// level sums against the geometric-series closed form written out here, the
// multiplication runs against BigInt, Strassen against the triple loop, merge
// sort against Array.prototype.sort and the bounds on merge comparisons, and
// the call counts per depth against a^i. The last tests check the markup.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";
import { width } from "./svg-text.mjs";

const m = await load("components/recursion-tree/model.ts");
const r = await load("components/recursion-tree/render.ts");
const { mulberry32 } = await load("shared/random.ts");

const digitsToBig = (d) => d.reduceRight((acc, v) => acc * 10n + BigInt(v), 0n);

test("level sums match the geometric series and the master theorem case", () => {
  for (let a = 1; a <= 8; a++) {
    for (let k = 0; k <= 3; k++) {
      for (let L = 0; L <= 10; L++) {
        const levels = m.treeLevels(a, k, L);
        assert.equal(levels.length, L + 1);
        const n = 2 ** L;
        // sum_{i=0}^{L} a^i (n/2^i)^k = n^k sum (a/2^k)^i
        const ratio = a / 2 ** k;
        const expected = ratio === 1 ? n ** k * (L + 1) : (n ** k * (ratio ** (L + 1) - 1)) / (ratio - 1);
        const sum = levels.reduce((s, l) => s + l.work, 0);
        assert.ok(Math.abs(sum - expected) <= 1e-9 * expected, `${a} ${k} ${L}`);
        assert.ok(Math.abs(m.closedTotal(a, k, L) - expected) <= 1e-9 * expected);
        assert.equal(levels[L].work, a ** L, "the leaves cost T(1) = 1 each");
        for (let i = 1; i <= L; i++) assert.ok(Math.abs(levels[i].work / levels[i - 1].work - ratio) < 1e-12);
      }
      const logb = Math.log2(a);
      const want = Math.abs(logb - k) < 1e-12 ? "balanced" : logb > k ? "leaves" : "root";
      assert.equal(m.masterCase(a, k), want);
    }
  }
});

test("Karatsuba and the four-product split multiply correctly, with a^i calls at depth i", () => {
  const rand = mulberry32(42);
  for (const three of [true, false]) {
    for (let L = 0; L <= 8; L++) {
      const n = 2 ** L;
      for (let t = 0; t < (L < 6 ? 20 : 3); t++) {
        const x = m.randomDigits(n, rand);
        const y = t === 0 ? new Array(n).fill(9) : m.randomDigits(n, rand); // all-nines forces every carry
        const xx = t === 0 ? new Array(n).fill(9) : x;
        const { product, counts } = m.multiply(xx, y, three);
        assert.equal(product.length, 2 * n);
        assert.ok(product.every((v) => Number.isInteger(v) && v >= 0 && v < 10));
        assert.equal(digitsToBig(product), digitsToBig(xx) * digitsToBig(y));
        const a = three ? 3 : 4;
        assert.deepEqual(counts.calls, Array.from({ length: L + 1 }, (_, i) => a ** i));
        assert.equal(counts.ops[L], a ** L, "one digit product per leaf");
      }
    }
  }
});

test("Strassen matches the triple loop and does 18 block additions per call", () => {
  const rand = mulberry32(7);
  for (let L = 0; L <= 5; L++) {
    const n = 2 ** L;
    const A = m.randomMatrix(n, rand);
    const B = m.randomMatrix(n, rand);
    const { product, counts } = m.strassen(A, B);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        let s = 0;
        for (let q = 0; q < n; q++) s += A[i][q] * B[q][j];
        assert.equal(product[i][j], s);
      }
    for (let i = 0; i <= L; i++) {
      assert.equal(counts.calls[i], 7 ** i);
      const half = 2 ** (L - i - 1);
      assert.equal(counts.ops[i], i < L ? 7 ** i * 18 * half * half : 7 ** L);
    }
  }
});

test("merge sort sorts and its comparisons per level stay within the merge bounds", () => {
  for (let L = 0; L <= 10; L++) {
    for (const seed of [1, 2, 3]) {
      const n = 2 ** L;
      const { sorted, calls, ops } = m.mergeSort(n, seed);
      assert.deepEqual(sorted, Array.from({ length: n }, (_, i) => i));
      assert.deepEqual(calls, Array.from({ length: L + 1 }, (_, i) => 2 ** i));
      for (let i = 0; i < L; i++) {
        // 2^i merges of two runs of n/2^(i+1): each takes between n/2^(i+1) and n/2^i - 1 comparisons
        assert.ok(ops[i] >= n / 2 && ops[i] <= n - 2 ** i, `${L} ${i} ${ops[i]}`);
      }
      assert.equal(ops[L], 0);
    }
  }
});

test("binary search for an absent key makes floor(log2 n) or floor(log2 n) + 1 comparisons", () => {
  for (let L = 0; L <= 12; L++) {
    for (let seed = 1; seed <= 20; seed++) {
      const { found, ops, calls } = m.binarySearch(2 ** L, seed);
      assert.equal(found, false);
      assert.ok(ops.every((x) => x === 1) && calls.every((x) => x === 1));
      assert.ok(ops.length === L || ops.length === L + 1, `${L} ${ops.length}`);
    }
  }
});

test("every preset renders its rows and a reading that names the case", () => {
  for (const p of m.PRESETS) {
    for (const L of [1, 4, p.maxLog]) {
      const html = r.render({ preset: p.key, log: L });
      assert.equal((html.match(/class="rtree-row"/g) ?? []).length, L + 1);
      assert.match(html, new RegExp(`data-key="${p.key}" aria-pressed="true"`));
      assert.match(html, /Θ\(/);
      assert.ok(!/NaN|undefined|Infinity/.test(html), `${p.key} ${L}`);
      assert.equal(html.includes("rtree-meas"), p.algo !== "none");
    }
  }
  assert.match(r.render({ preset: "karatsuba" }), /n<sup>1\.585<\/sup>/);
  assert.match(r.render({ preset: "strassen" }), /n<sup>2\.807<\/sup>/);
  assert.match(r.render({ preset: "quadratic" }), /the root dominates/);
  assert.match(r.render({ preset: "merge-sort" }), /Θ\(n log n\)/);
  // unknown presets and out-of-range sizes fall back instead of failing
  assert.match(r.render({ preset: "nope", log: 99 }), /data-preset="merge-sort" data-log="10"/);
});

test("the build markup starts with disabled controls and no ids that could clash", () => {
  const html = r.render({ preset: "karatsuba" });
  for (const tag of html.match(/<(button|input)[^>]*>/g)) assert.match(tag, /disabled/);
  assert.ok(!/\sid="/.test(html));
});

test("row labels and values fit their columns at desktop and phone font sizes", () => {
  // columns: label 6.2rem at 0.78rem text (phone 5.4rem at 0.72rem), values 4.6rem at 0.75rem (phone 3.9rem at 0.7rem)
  const rem = 16;
  for (const p of m.PRESETS) {
    for (let L = 1; L <= p.maxLog; L++) {
      const counts = m.measure(p, L);
      const levels = m.treeLevels(p.a, p.k, L);
      levels.forEach((l, i) => {
        const shape = `${r.fmt(counts?.calls[i] ?? l.nodes)} × ${r.fmt(l.size)}`;
        // level number (1.2rem / 1rem box) + gap + text
        assert.ok(1.2 * rem + 0.45 * rem + width(shape, 0.78 * rem) <= 6.2 * rem, `${p.key} ${L} ${shape}`);
        assert.ok(1.0 * rem + 0.3 * rem + width(shape, 0.72 * rem) <= 5.4 * rem, `phone ${p.key} ${L} ${shape}`);
        for (const v of [l.work, counts?.ops[i] ?? 0]) {
          assert.ok(width(r.fmt(v), 0.75 * rem) <= 4.6 * rem);
          assert.ok(width(r.fmt(v), 0.7 * rem) <= 3.9 * rem);
        }
      });
    }
  }
});

test("fmt groups thousands and shortens millions", () => {
  assert.equal(r.fmt(0), "0");
  assert.equal(r.fmt(999), "999");
  assert.equal(r.fmt(59049), "59,049");
  assert.equal(r.fmt(302526), "302,526");
  assert.equal(r.fmt(1048576), "1.05M");
});

test("the numbers the note quotes from the figure and from the measurements", async () => {
  // Karatsuba on 64 digits: internal levels grow 1.54x, level 5 has 243 calls and 4,407 operations, leaves 729.
  const k = m.measure(m.presetFor("karatsuba"), 6);
  assert.equal(m.meanRatio(k.ops, 5).toFixed(2), "1.54");
  assert.equal(k.calls[5], 243);
  assert.equal(k.ops[5], 4407);
  assert.equal(k.ops[6], 729);
  const { readFileSync } = await import("node:fs");
  const path = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const here = path.dirname(fileURLToPath(import.meta.url));
  const s = JSON.parse(
    readFileSync(path.join(here, "../../../../content/algorithms/design-techniques/divide-and-conquer-experiments/summary.json"), "utf8"),
  );
  const kf = s.cpython.fits.karatsuba;
  assert.deepEqual([kf.exponent_median, kf.exponent_min, kf.exponent_max, kf.exponent_of_medians], [1.596, 1.595, 1.598, 1.597]);
  const sf = s.cpython.fits.schoolbook;
  assert.deepEqual([sf.exponent_median.toFixed(2), sf.exponent_min.toFixed(2), sf.exponent_max.toFixed(2)], ["2.07", "1.95", "2.66"]);
  assert.equal(s.pure_python.best_cutoff, 16);
  assert.equal(s.pure_python.speedup_best_over_school.toFixed(1), "5.5");
  assert.equal(s.pure_python.speedup_best_over_cutoff_1.toFixed(1), "4.4");
  const big = s.pure_python.sizes.find((r) => r.n === 2048);
  assert.deepEqual(big.school_over_k1, [1.191, 1.247]);
});
