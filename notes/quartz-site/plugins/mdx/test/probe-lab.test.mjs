// The probe figure's tables against independent references: a JS Map under
// random insert/delete sequences for every scheme, the Robin Hood ordering
// invariant, brute-force search costs, and Knuth's and the uniform-hashing
// formulas over many random fills of a large table.

import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/probe-lab/model.ts");
const r = await load("components/probe-lab/render.ts");
const { mulberry32 } = await load("shared/random.ts");

const CONFIGS = [
  ["linear", "tomb"],
  ["linear", "shift"],
  ["robin", "shift"],
  ["double", "tomb"],
];

function robinInvariant(t) {
  // Every key's displacement is at most one more than its predecessor's, and
  // the keys of a run are in order of home slot (cyclically from the run's start).
  for (let i = 0; i < t.m; i++) {
    const v = t.slot[i];
    const w = t.slot[(i + 1) & t.mask];
    if (w < 0) continue;
    const dw = t.disp(w, (i + 1) & t.mask);
    if (v < 0) assert.equal(dw, 0, `slot ${(i + 1) & t.mask} follows an empty slot but is displaced`);
    else assert.ok(dw <= t.disp(v, i) + 1, `displacement jumps at slot ${(i + 1) & t.mask}`);
  }
}

for (const [scheme, mode] of CONFIGS) {
  test(`${scheme}/${mode}: lookups agree with a Map under random inserts and deletes`, () => {
    for (const lg of [5, 8]) {
      for (let seed = 1; seed <= 25; seed++) {
        const rnd = mulberry32(seed * 101 + lg);
        const t = new m.Table(lg, scheme, mode, seed * 7919);
        const ref = new Map();
        const cap = Math.floor(t.m * (0.5 + 0.45 * rnd()));
        for (let op = 0; op < 3000; op++) {
          const k = Math.floor(rnd() * 3 * t.m);
          if (rnd() < 0.55 && ref.size < cap) {
            assert.ok(t.insert(k));
            ref.set(k, true);
          } else {
            assert.equal(t.erase(k), ref.has(k), `erase ${k}`);
            ref.delete(k);
          }
          // With tombstones and no rebuild, a table can run out of empty
          // slots; lookups must still terminate and be correct.
          if (op % 37 === 0 || op > 2950) {
            for (let q = 0; q < 3 * t.m; q++) assert.equal(t.find(q).found, ref.has(q), `find ${q} after op ${op}`);
            assert.equal(t.n, ref.size);
            assert.deepEqual(t.keys().sort((a, b) => a - b), [...ref.keys()].sort((a, b) => a - b));
            if (scheme === "robin") robinInvariant(t);
            if (mode === "shift") assert.ok(!t.slot.includes(m.TOMB), "backward shift left a tombstone");
          }
        }
      }
    }
  });
}

test("Robin Hood backward shift keeps the total displacement of a fresh insertion of the survivors", () => {
  // The total displacement of a linear-probing table depends only on its key
  // set, not on insertion order or deletion history, so a correct backward
  // shift must leave exactly the total that a fresh build gives.
  for (let seed = 1; seed <= 20; seed++) {
    const t = m.filled(8, "robin", "shift", seed, 200);
    const keys = t.keys();
    const rnd = mulberry32(seed);
    for (let i = 0; i < 80; i++) t.erase(keys[Math.floor(rnd() * keys.length)]);
    const fresh = new m.Table(8, "robin", "shift", seed);
    for (const k of t.keys()) fresh.insert(k);
    const total = (x) => x.keys().reduce((s, k) => s + x.disp(k, x.slot.indexOf(k)), 0);
    assert.equal(total(t), total(fresh));
    assert.deepEqual(t.keys().sort((a, b) => a - b), fresh.keys().sort((a, b) => a - b));
  }
});

test("stats() matches brute-force searches", () => {
  for (const [scheme, mode] of CONFIGS) {
    const t = m.filled(6, scheme, mode, 3, 50);
    for (const k of t.keys().slice(0, 10)) t.erase(k);
    const s = m.stats(t);
    let hs = 0;
    for (const k of t.keys()) hs += t.find(k).path.length;
    assert.ok(Math.abs(s.hitMean - hs / t.n) < 1e-12, `${scheme} hit mean`);
    // Unsuccessful: search for absent keys grouped by (home, step) and compare.
    const want = new Map();
    for (let k = 100000; want.size < (scheme === "double" ? t.m * (t.m / 2) : t.m) && k < 3e6; k++) {
      const key = `${t.home(k)},${t.step(k)}`;
      if (!want.has(key)) want.set(key, t.find(k).path.length);
    }
    const ms = [...want.values()].reduce((a, b) => a + b, 0) / want.size;
    assert.ok(Math.abs(s.missMean - ms) < 1e-12, `${scheme} miss mean ${s.missMean} vs ${ms}`);
  }
});

test("linear probing matches Knuth's formulas on large random fills", () => {
  const sim = m.simulate(14, "linear", 6, 99, mulberry32);
  for (const p of sim) {
    if (p.alpha > 0.9) continue; // finite-size bias grows near alpha = 1
    const tolHit = 0.02 * m.knuthHit(p.alpha);
    const tolMiss = (p.alpha >= 0.85 ? 0.08 : 0.04) * m.knuthMiss(p.alpha);
    assert.ok(Math.abs(p.hit - m.knuthHit(p.alpha)) < tolHit, `hit at ${p.alpha}: ${p.hit} vs ${m.knuthHit(p.alpha)}`);
    assert.ok(Math.abs(p.miss - m.knuthMiss(p.alpha)) < tolMiss, `miss at ${p.alpha}: ${p.miss} vs ${m.knuthMiss(p.alpha)}`);
  }
});

test("Robin Hood has linear probing's mean hit cost and a far smaller miss cost", () => {
  const lin = m.simulate(13, "linear", 3, 5, mulberry32);
  const rh = m.simulate(13, "robin", 3, 5, mulberry32);
  for (let i = 0; i < lin.length; i++) {
    assert.ok(Math.abs(lin[i].hit - rh[i].hit) < 1e-9, `same keys, same total displacement at ${lin[i].alpha}`);
    if (lin[i].alpha >= 0.5) assert.ok(rh[i].miss < lin[i].miss);
  }
  const at9 = rh.find((p) => p.alpha === 0.9);
  assert.ok(at9.miss < 8, `Robin Hood miss at 0.9: ${at9.miss}`);
});

test("double hashing matches the uniform-hashing formulas", () => {
  const sim = m.simulate(13, "double", 4, 17, mulberry32);
  for (const p of sim) {
    if (p.alpha > 0.9) continue;
    assert.ok(Math.abs(p.hit - m.uniformHit(p.alpha)) < 0.03 * m.uniformHit(p.alpha), `hit at ${p.alpha}`);
    assert.ok(Math.abs(p.miss - m.uniformMiss(p.alpha)) < 0.06 * m.uniformMiss(p.alpha), `miss at ${p.alpha}`);
  }
});

test("render() produces a disabled, complete figure, and two copies coexist", () => {
  const a = r.render({ scheme: "linear", n: 20, seed: 1 });
  const b = r.render({ scheme: "robin", mode: "tomb", n: 28, seed: 4 });
  for (const html of [a, b]) {
    assert.match(html, /<figure class="htl"/);
    assert.equal((html.match(/class="htl-cell/g) || []).length, 32);
    assert.ok(!/<(button|input)(?![^>]*disabled)[^>]*>/.test(html), "every control rendered disabled");
    assert.ok(!/\bid="/.test(html), "no page-global ids");
  }
  assert.match(b, /data-mode="tomb"/); // the requested mode is kept for switching back to linear
  assert.match(b, /aria-pressed="true" disabled>Backward shift/); // Robin Hood shows its own deletion method
});
