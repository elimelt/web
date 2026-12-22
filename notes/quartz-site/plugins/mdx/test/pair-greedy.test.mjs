// Checks the pairing figure: the optimum against an independent brute force
// over permutations, the greedy pairing against that optimum (the note's
// claim), and the exchange step against the properties the proof uses.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/pair-greedy/model.ts");
const { render } = await load("components/pair-greedy/component.ts");
const { mulberry32 } = await load("shared/random.ts");

/** Minimum over all permutations of the largest sum of consecutive pairs: a different enumeration from the model's. */
function permOptimum(values) {
  const n = values.length;
  let best = Infinity;
  const perm = [];
  const used = new Array(n).fill(false);
  const go = () => {
    if (perm.length === n) {
      let mx = -Infinity;
      for (let i = 0; i < n; i += 2) mx = Math.max(mx, values[perm[i]] + values[perm[i + 1]]);
      best = Math.min(best, mx);
      return;
    }
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      used[i] = true;
      perm.push(i);
      go();
      perm.pop();
      used[i] = false;
    }
  };
  go();
  return best;
}

const doubleFactorial = (n) => (n <= 1 ? 1 : (n - 1) * doubleFactorial(n - 2));

test("brute force matches an enumeration of permutations and counts (n-1)!! pairings", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const n = 2 + 2 * (seed % 4); // up to 8; 8! permutations
    const values = m.randomValues(n, seed);
    const bf = m.bruteForce(values);
    assert.equal(bf.best, permOptimum(values));
    assert.equal(bf.pairings, doubleFactorial(n));
  }
});

test("the smallest-with-largest pairing attains the optimum, n up to 10", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const n = 2 + 2 * (seed % 5);
    const r = mulberry32(seed);
    const values = Array.from({ length: n }, () => Math.floor(r() * 50) - 10).sort((a, b) => a - b);
    assert.equal(m.largest(values, m.greedy(n)).max, m.bruteForce(values).best, `values ${values}`);
  }
});

test("an exchange never raises the largest sum and always raises the sum of squared spans", () => {
  for (let seed = 1; seed <= 300; seed++) {
    const n = 4 + 2 * (seed % 4);
    const values = m.randomValues(n, seed);
    const p = m.randomPairing(n, seed);
    for (const [a, b] of m.exchangeable(p)) {
      const q = m.exchange(p, a, b);
      assert.ok(m.isPerfect(q));
      assert.ok(m.largest(values, q).max <= m.largest(values, p).max);
      assert.ok(m.spread(q) > m.spread(p));
      const after = m.arcs(q).filter(([i]) => [...a, ...b].includes(i));
      assert.equal(after.length, 2);
      assert.equal(m.relation(after[0], after[1]), "nested");
    }
  }
});

test("random exchanges always end at the greedy pairing, the only one with every pair of arcs nested", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const n = 4 + 2 * (seed % 4);
    const r = mulberry32(seed * 31);
    let p = m.randomPairing(n, seed);
    for (let steps = 0; steps < 1000; steps++) {
      const ex = m.exchangeable(p);
      if (!ex.length) break;
      const [a, b] = ex[Math.floor(r() * ex.length)];
      p = m.exchange(p, a, b);
    }
    assert.deepEqual(p, m.greedy(n));
  }
});

test("relation and join", () => {
  assert.equal(m.relation([0, 3], [1, 2]), "nested");
  assert.equal(m.relation([0, 2], [1, 3]), "crossing");
  assert.equal(m.relation([0, 1], [2, 3]), "disjoint");
  assert.equal(m.relation([2, 3], [0, 1]), "disjoint");
  assert.deepEqual(m.join([1, 0, 3, 2], 0, 2), [2, -1, 0, -1]);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = render({ n: 8 });
  assert.match(html, /^<figure class="pair-greedy"/);
  assert.equal((html.match(/class="pair-greedy-svg/g) ?? []).length, 2);
  assert.equal((html.match(/data-pt="/g) ?? []).length, 16);
  const buttons = html.match(/<button[^>]*>/g);
  assert.equal(buttons.length, 2);
  for (const b of buttons) assert.match(b, /disabled/);
  assert.match(html, /Best of all 105 pairings, by brute force/);
});
