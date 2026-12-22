// Checks the compute-allocation figure against the values tabled in the note
// (modeling-architecture-and-data) and against brute-force minimization of
// the same surface, written here independently of model.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/compute-allocation/model.ts");

// Besiroglu et al. (2024), Table 1.
const E = 1.8172, A = 482.01, B = 2085.43, al = 0.3478, be = 0.3658;
const L = (n, d) => E + A / n ** al + B / d ** be;

test("loss matches the note's tables", () => {
  const C = 1e23;
  const at = (n) => m.loss(n, C / 6 / n).toFixed(3);
  // The table rounds N; the rows are the optimum, half of it and twice it.
  const opt = m.optimalN(C);
  assert.equal((opt / 1e9).toFixed(0), "29");
  assert.equal(at(opt), "2.032");
  assert.equal(at(opt / 2), "2.039");
  assert.equal(at(opt * 2), "2.039");
  assert.equal(at(280e9), "2.106");
  assert.equal(m.loss(70e9, 1.4e12).toFixed(3), "1.974"); // Chinchilla
  assert.equal(m.loss(280e9, 300e9).toFixed(3), "2.000"); // Gopher
  assert.equal(m.loss(7e9, 1e12).toFixed(3), "2.084"); // LLaMA-7B
  // The same compute allocated optimally, "about 19B parameters and 370B tokens".
  const c7 = 6 * 7e9 * 1e12;
  assert.equal(m.optimalLoss(c7).toFixed(3), "2.068");
  assert.ok(Math.abs(m.optimalN(c7) / 1e9 - 19) < 0.7, `${m.optimalN(c7)}`);
  assert.ok(Math.abs(m.optimalD(c7) / 1e9 - 370) < 15, `${m.optimalD(c7)}`);
  // "between 17 and 22 tokens per parameter from 1e21 to 1e25 FLOPs"
  for (const c of [1e21, 1e22, 1e23, 1e24, 1e25]) {
    const r = m.optimalD(c) / m.optimalN(c);
    assert.ok(r >= 17 && r <= 22, `${c}: ${r}`);
  }
});

test("the closed-form optimum agrees with a brute-force minimizer", () => {
  for (const c of [1e19, 1e21, 5.76e23, 1e25, 1e27]) {
    let best = Infinity;
    let bestN = 0;
    for (let u = 6; u <= 14; u += 1e-4) {
      const n = 10 ** u;
      const l = L(n, c / 6 / n);
      if (l < best) {
        best = l;
        bestN = n;
      }
    }
    assert.ok(Math.abs(Math.log10(m.optimalN(c) / bestN)) < 2e-4, `${c}: ${m.optimalN(c)} vs ${bestN}`);
    assert.ok(Math.abs(m.optimalLoss(c) - best) < 1e-9);
  }
});

test("cheapest total compute for a loss agrees with a brute-force search", () => {
  for (const l of [1.95, 2.05, 2.3]) {
    for (const s of [0, 1e11, 2e12, 1e14]) {
      const a = m.cheapestFor(l, s);
      // Brute force: walk N, solve the contour for D directly.
      let best = Infinity;
      for (let u = 6; u <= 15; u += 2e-4) {
        const n = 10 ** u;
        const room = l - E - A / n ** al;
        if (room <= 0) continue;
        const d = (B / room) ** (1 / be);
        best = Math.min(best, 6 * n * d + 2 * n * s);
      }
      assert.ok(Math.abs(a.total / best - 1) < 1e-6, `l=${l} s=${s}: ${a.total} vs ${best}`);
      assert.ok(Math.abs(L(a.n, a.d) - l) < 1e-9);
    }
  }
});

test("with nothing served, the cheapest allocation for a loss is the compute-optimal one", () => {
  for (const c of [1e20, 1e23, 1e26]) {
    const a = m.cheapestFor(m.optimalLoss(c), 0);
    assert.ok(Math.abs(Math.log10(a.n / m.optimalN(c))) < 1e-4);
    assert.ok(Math.abs(a.train / c - 1) < 1e-6);
  }
});

test("serving moves the cheapest allocation toward smaller, longer-trained models", () => {
  const l = m.loss(7e9, 1e12);
  let prev = Infinity;
  for (const s of [0, 1e11, 1e12, 1e13, 1e14]) {
    const a = m.cheapestFor(l, s);
    assert.ok(a.n < prev);
    prev = a.n;
  }
});

test("at its break-even serving volume a model is the cheapest way to its own loss", () => {
  for (const p of m.PUBLISHED) {
    const s = m.breakEvenServed(p.n, p.d);
    if (s <= 0) {
      // Larger than compute-optimal: GPT-3 and Gopher.
      assert.ok(p.n > m.optimalN(6 * p.n * p.d), p.id);
      continue;
    }
    const a = m.cheapestFor(m.loss(p.n, p.d), s);
    assert.ok(Math.abs(Math.log10(a.n / p.n)) < 1e-3, `${p.id}: ${a.n} vs ${p.n}`);
  }
  assert.ok(m.breakEvenServed(175e9, 300e9) < 0);
  assert.ok(m.breakEvenServed(7e9, 1e12) > 0);
});

test("render returns the finished figure with its controls disabled", async () => {
  const { render } = await load("components/compute-allocation/render.ts");
  const html = render({});
  assert.match(html, /^<figure class="compute-allocation" data-n="7000000000" data-d="1000000000000" data-served="0">/);
  assert.equal((html.match(/class="compute-allocation-svg /g) ?? []).length, 2);
  assert.equal((html.match(/class="compute-allocation-pub"/g) ?? []).length, 10);
  assert.ok(html.includes('name="served"') && /name="served"[^>]*disabled/.test(html));
  assert.ok(html.includes(">2.084"));
  assert.ok(html.includes(">2.068<"));
  assert.ok(!/\$/.test(html.replace(/\$\{/g, "")));
  const served = render({ pin: "chinchilla", served: "1e13" });
  assert.ok(served.includes("compute-allocation-serve-ridge"));
  assert.ok(served.includes("least total compute"));
});
