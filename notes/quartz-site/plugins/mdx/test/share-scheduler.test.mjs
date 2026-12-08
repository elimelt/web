// Checks the lottery and stride figure's model against independent references:
// a separate stride implementation that compares (c_i + 1) / w_i by exact
// cross-multiplication; the pairwise error bound for stride scheduling
// (Waldspurger 1995, section 3.3.1: never more than one quantum; the invariant
// pass_i - pass_j <= stride_i gives max(w_i, w_j) / (w_i + w_j)); the
// binomial distribution of a lottery task's quanta (mean kp, variance
// kp(1 - p)); and the O(n) absolute error of basic stride on a skewed set.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/share-scheduler/model.ts");
const r = await load("components/share-scheduler/render.ts");
const rand = (await load("shared/random.ts")).mulberry32;

function referenceStride(weights, n) {
  const c = weights.map(() => 0);
  const seq = [];
  for (let k = 0; k < n; k++) {
    let best = 0;
    // pass_i = (c_i + 1) / w_i; i beats best iff (c_i + 1) w_best < (c_best + 1) w_i
    for (let i = 1; i < weights.length; i++) if ((c[i] + 1) * weights[best] < (c[best] + 1) * weights[i]) best = i;
    seq.push(best);
    c[best] += 1;
  }
  return seq;
}

function randomWeights(rng) {
  const n = 2 + Math.floor(rng() * 7);
  return Array.from({ length: n }, () => 1 + Math.floor(rng() * 20));
}

test("stride matches the cross-multiplication reference", () => {
  const rng = rand(11);
  for (const p of Object.values(m.PRESETS)) assert.deepEqual(m.strideSequence(p.weights, 600), referenceStride(p.weights, 600));
  for (let t = 0; t < 300; t++) {
    const w = randomWeights(rng);
    assert.deepEqual(m.strideSequence(w, 500), referenceStride(w, 500), String(w));
  }
});

test("stride's pairwise error stays within max(wi, wj) / (wi + wj) < 1", () => {
  const rng = rand(12);
  const sets = Object.values(m.PRESETS).map((p) => p.weights);
  for (let t = 0; t < 200; t++) sets.push(randomWeights(rng));
  sets.forEach((w, t) => {
    const tr = m.trace(w, m.strideSequence(w, 1000));
    const b = m.pairBound(w);
    assert.ok(b < 1);
    assert.ok(tr.maxPair[1000] <= b + 1e-9, `${w}: ${tr.maxPair[1000]} > ${b}`);
    // Lottery on the same weights exceeds one quantum of pairwise error.
    const lt = m.trace(w, m.lotterySequence(w, 1000, 1 + t));
    assert.ok(lt.maxPair[1000] > 1, `${w}: lottery pairwise ${lt.maxPair[1000]}`);
  });
});

test("basic stride's absolute error grows with the number of light tasks", () => {
  // One task with n tickets and n tasks with one ticket each: the heavy task
  // runs n times before any light task, so after n quanta its error is n / 2.
  for (const n of [2, 5, 10, 20]) {
    const w = [n, ...Array(n).fill(1)];
    const tr = m.trace(w, m.strideSequence(w, 8 * n));
    assert.ok(Math.abs(tr.err[n][0] - n / 2) < 1e-9, `n=${n}: ${tr.err[n][0]}`);
    assert.ok(Math.abs(tr.maxAbs[8 * n] - n / 2) < 1e-9);
    assert.ok(tr.maxPair[8 * n] <= m.pairBound(w) + 1e-9);
  }
});

test("lottery allocations follow the binomial distribution", () => {
  for (const [key, p] of Object.entries(m.PRESETS)) {
    const W = p.weights.reduce((s, x) => s + x, 0);
    const runs = 4000;
    const k = m.N;
    p.weights.forEach((wi, i) => {
      const pi = wi / W;
      const xs = [];
      for (let s = 1; s <= runs; s++) xs.push(m.lotterySequence(p.weights, k, s).filter((x) => x === i).length);
      const mean = xs.reduce((a, b) => a + b, 0) / runs;
      const v = xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (runs - 1);
      const sd = m.sigma(pi, k);
      assert.ok(Math.abs(mean - k * pi) < (4 * sd) / Math.sqrt(runs), `${key} task ${i} mean ${mean} vs ${k * pi}`);
      assert.ok(Math.abs(v / (sd * sd) - 1) < 0.1, `${key} task ${i} variance ${v} vs ${sd * sd}`);
      if (i === 0) {
        const out = xs.filter((x) => Math.abs(x - k * pi) > 2 * sd).length / runs;
        assert.ok(out > 0.02 && out < 0.08, `${key}: ${out} outside 2 sigma`);
      }
    });
  }
});

test("errors sum to zero and running maxima are consistent", () => {
  for (const key of Object.keys(m.PRESETS)) {
    const run = m.run(key, 3);
    for (const t of [run.lottery, run.stride]) {
      assert.equal(t.err.length, m.N + 1);
      for (let k = 0; k <= m.N; k++) {
        assert.ok(Math.abs(t.err[k].reduce((a, b) => a + b, 0)) < 1e-9);
        const here = Math.max(...t.err[k].map(Math.abs));
        assert.ok(t.maxAbs[k] >= here - 1e-12);
        if (k > 0) assert.ok(t.maxAbs[k] >= t.maxAbs[k - 1]);
      }
    }
  }
});

test("render shows every preset with finite numbers and disabled controls", () => {
  for (const key of Object.keys(m.PRESETS)) {
    const html = r.render({ preset: key, caption: "c" });
    assert.ok(!/NaN|undefined|Infinity/.test(html), key);
    assert.match(html, /<figure class="shs"/);
    assert.equal((html.match(/<option /g) || []).length, Object.keys(m.PRESETS).length);
    assert.ok((html.match(/disabled/g) || []).length >= 5);
    assert.match(html, /<figcaption>c<\/figcaption>/);
  }
  assert.match(r.render({ preset: "nope" }), /data-preset="3-2-1"/);
  // Six tasks: A drawn heavier, the five light tasks lighter; three tasks: plain lines.
  const six = r.chart(m.run("5-1", 1), m.N, "x");
  assert.equal((six.match(/shs-err-lead/g) || []).length, 2);
  assert.equal((six.match(/shs-err-minor/g) || []).length, 10);
  assert.ok(!/shs-err-(lead|minor)/.test(r.chart(m.run("3-2-1", 1), m.N, "x")));
  const run = m.run("3-2-1", 1);
  for (const k of [0, 1, 57, m.N]) {
    const s = r.stats(run, k);
    assert.ok(!/NaN|undefined/.test(s));
    assert.ok(!/-\d/.test(r.chart(run, k, "x").replace(/[a-z-]+="[^"]*"/g, "").replace(/points="[^"]*"/g, "")), "true minus in labels");
  }
});
