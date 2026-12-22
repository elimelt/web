// Checks the divide-and-conquer closest pair against brute force on random,
// clustered, lattice and duplicate point sets, and checks the packing bound:
// no strip point, at any level, is compared with more than 7 later points,
// including on point sets a hill climb arranges to maximize that number.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/closest-pair-strip/model.ts");
const r = await load("components/closest-pair-strip/render.ts");

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sets = [];
for (let seed = 1; seed <= 400; seed++) {
  const rand = rng(seed);
  const n = 2 + Math.floor(rand() * 60);
  const kind = seed % 4;
  const pts = Array.from({ length: n }, (_, i) => {
    if (kind === 0) return { id: i + 1, x: rand() * 100, y: rand() * 60 };
    if (kind === 1) return { id: i + 1, x: 50 + (rand() - 0.5) * 4, y: rand() * 60 }; // crowded at the line
    if (kind === 2) return { id: i + 1, x: Math.floor(rand() * 8), y: Math.floor(rand() * 8) }; // lattice, ties and duplicates
    return { id: i + 1, ...m.clampPt(rand() * 100, rand() * 60) };
  });
  sets.push(pts);
}

test("closest distance equals brute force", () => {
  for (const pts of sets) {
    const res = m.closestPair(pts);
    assert.ok(Math.abs(res.best.d - m.bruteForce(pts)) < 1e-12, `n=${pts.length}`);
    assert.ok(Math.abs(m.dist(res.best.a, res.best.b) - res.best.d) < 1e-12);
  }
});

test("no strip point is compared with more than 7 later points", () => {
  for (const pts of sets) assert.ok(m.closestPair(pts).maxPerPoint <= 7);
});

test("total comparisons grow like n log n, not n^2", () => {
  const rand = rng(99);
  const pts = Array.from({ length: 4000 }, (_, i) => ({ id: i, x: rand() * 1000, y: rand() * 1000 }));
  const res = m.closestPair(pts);
  assert.ok(Math.abs(res.best.d - m.bruteForce(pts)) < 1e-12);
  assert.ok(res.comparisons < 8 * 4000 * Math.log2(4000), `${res.comparisons}`);
});

test("a hill climb that maximizes comparisons per strip point stays at or under 7", () => {
  let worst = 0;
  for (let seed = 1; seed <= 25; seed++) {
    const rand = rng(1000 + seed);
    let pts = Array.from({ length: 16 }, (_, i) => ({ id: i + 1, x: 45 + rand() * 10, y: rand() * 20 }));
    let score = m.closestPair(pts).maxPerPoint;
    for (let step = 0; step < 1500; step++) {
      const i = Math.floor(rand() * pts.length);
      const cand = pts.map((p, j) => (j === i ? { ...p, x: p.x + (rand() - 0.5) * 2, y: p.y + (rand() - 0.5) * 2 } : p));
      const s = m.closestPair(cand).maxPerPoint;
      if (s >= score) {
        pts = cand;
        score = s;
      }
    }
    assert.ok(score <= 7, `seed ${seed}: ${score}`);
    worst = Math.max(worst, score);
  }
  console.log("hill-climb worst", worst);
  assert.ok(worst >= 3, `the climb should find crowded strips, found ${worst}`);
});

test("top level: strip is exactly the points within delta of L, and delta is the smaller side minimum", () => {
  for (const pts of sets) {
    if (pts.length < 4) continue;
    const t = m.closestPair(pts).top;
    const dl = t.bestLeft ? t.bestLeft.d : Infinity;
    const dr = t.bestRight ? t.bestRight.d : Infinity;
    assert.equal(t.delta, Math.min(dl, dr));
    assert.ok(Math.abs(dl - (t.left.length > 1 ? m.bruteForce(t.left) : Infinity)) < 1e-12 || dl === Infinity);
    const expected = pts.filter((p) => Math.abs(p.x - t.L) < t.delta).map((p) => p.id).sort((a, b) => a - b);
    assert.deepEqual(t.strip.map((s) => s.p.id).sort((a, b) => a - b), expected);
    for (const p of t.left) assert.ok(p.x <= t.L);
    for (const p of t.right) assert.ok(p.x >= t.L);
  }
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="closest-pair-strip" data-seed="9">/);
  for (const name of ["add", "scatter", "clear"]) assert.match(html, new RegExp(`name="${name}" disabled`));
  assert.equal((html.match(/class="closest-pair-strip-pt/g) ?? []).length, 12);
  assert.doesNotMatch(html, /tabindex="0"/);
  assert.match(html, /Top level/);
  assert.match(html, /closest-pair-strip-best/);
});
