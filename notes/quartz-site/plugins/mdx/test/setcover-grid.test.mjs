// Checks the set cover grid against independent references: a separate
// brute-force optimum (depth-first search over sets), the greedy rule
// re-checked pick by pick, the charging identities of the note's proof on
// random instances, and the two-row example against the note's Python run
// (approximation-experiments/results.json).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/setcover-grid/model.ts");
const r = await load("components/setcover-grid/render.ts");
const results = JSON.parse(readFileSync(new URL("../../../../content/algorithms/optimization/approximation-experiments/results.json", import.meta.url), "utf8"));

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

function randomInstance(seed) {
  const r = rng(seed);
  const n = 1 + Math.floor(r() * m.MAX_ELEMENTS);
  const k = 1 + Math.floor(r() * m.MAX_SETS);
  const density = 0.1 + r() * 0.5;
  const sets = Array.from({ length: k }, () => {
    let s = 0;
    for (let j = 0; j < n; j++) if (r() < density) s |= 1 << j;
    return s;
  });
  return { n, sets };
}

/** Smallest cover size by depth-first search: branch on the sets that hold the lowest uncovered element. */
function bruteForce(inst) {
  const target = inst.sets.reduce((u, s) => u | s, 0);
  let best = Infinity;
  const go = (covered, used) => {
    if (used >= best) return;
    if (covered === target) return void (best = used);
    const low = target & ~covered & -(target & ~covered);
    for (const s of inst.sets) if (s & low) go(covered | s, used + 1);
  };
  go(0, 0);
  return best;
}

const insts = Array.from({ length: 3000 }, (_, i) => randomInstance(i + 1));

test("the optimum matches a separate brute-force search and is a cover", () => {
  for (const inst of insts) {
    const opt = m.optimum(inst);
    assert.equal(opt.length, bruteForce(inst));
    assert.equal(opt.reduce((u, i) => u | inst.sets[i], 0), m.universe(inst));
  }
});

test("every greedy pick covers the most uncovered elements, lowest index on ties", () => {
  for (const inst of insts) {
    let covered = 0;
    for (const p of m.greedy(inst)) {
      const gains = inst.sets.map((s) => m.popcount(s & ~covered));
      const max = Math.max(...gains);
      assert.equal(p.f, max);
      assert.equal(p.set, gains.indexOf(max));
      covered |= inst.sets[p.set];
    }
    assert.equal(covered, m.universe(inst));
  }
});

test("prices sum to greedy's count, optimal sets are charged at most H_|S|, and greedy <= H_d OPT", () => {
  for (const inst of insts) {
    const s = m.solve(inst);
    const sum = s.price.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - s.picks.length) < 1e-9);
    for (const i of s.opt) assert.ok(m.charge(inst, s.price, i) <= m.harmonic(m.popcount(inst.sets[i])) + 1e-9);
    assert.ok(s.picks.length <= s.bound + 1e-9);
    assert.ok(s.opt.length <= s.picks.length);
  }
});

test("the two-row example matches the note's Python run", () => {
  const row = results.set_cover.two_rows.find((x) => x.m === 3);
  const s = m.solve(m.twoRows(3));
  assert.equal(s.picks.length, row.greedy);
  assert.equal(s.opt.length, row.opt);
  assert.deepEqual(s.opt, [0, 1]);
  assert.ok(Math.abs(s.bound - row.bound_Hd_k) < 1e-3);
  assert.deepEqual(s.picks.map((p) => p.f), [8, 4, 2]);
  assert.ok(Math.abs(m.charge(m.twoRows(3), s.price, 0) - 1.5) < 1e-12);
});

test("encode and decode round-trip, and bad input falls back to the example", () => {
  for (const inst of insts.slice(0, 200)) assert.deepEqual(m.decode(m.encode(inst)), inst);
  assert.equal(m.decode("99:1"), null);
  assert.match(r.render({ instance: "nonsense" }), /data-instance="14:/);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="scg"/);
  const buttons = html.match(/<button[^>]*>/g);
  assert.equal(buttons.length, 5 * 14 + 4 + 2);
  for (const b of buttons) assert.match(b, /disabled/);
  assert.match(html, /<b>Greedy<\/b>: 3 sets \(S3, S4, S5/);
  assert.match(html, /<b>Optimum<\/b>: 2 sets \(S1, S2\)/);
  assert.equal((html.match(/class="scg-badge"/g) ?? []).length, 3);
});
