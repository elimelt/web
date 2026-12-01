// Checks the K-map figure's minimizer against an independent reference: a
// memoized search over subsets of the 1s that may use any implicant, prime or
// not, so it shares no prime-implicant or branching logic with the model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";
const { mulberry32 } = await load("shared/random.ts");

const m = await load("components/kmap-groups/model.ts");
const r = await load("components/kmap-groups/render.ts");

// All 81 cubes as 16-bit cell sets, with literal counts, built from scratch.
const cubes = [];
for (let t = 0; t < 81; t++) {
  // Each variable is 0, 1 or free ("-").
  const digits = [0, 1, 2, 3].map((i) => Math.floor(t / 3 ** i) % 3);
  let set = 0;
  for (let x = 0; x < 16; x++) if (digits.every((d, i) => d === 2 || ((x >> i) & 1) === d)) set |= 1 << x;
  cubes.push({ set, lits: digits.filter((d) => d !== 2).length });
}

function reference(f) {
  const ones = f.reduce((s, v, x) => (v === 1 ? s | (1 << x) : s), 0);
  const zeros = f.reduce((s, v, x) => (v === 0 ? s | (1 << x) : s), 0);
  const imps = cubes.filter((c) => (c.set & zeros) === 0 && (c.set & ones) !== 0);
  const memo = new Map([[0, [0, 0]]]);
  const best = (left) => {
    if (memo.has(left)) return memo.get(left);
    const low = left & -left;
    let out = [Infinity, Infinity];
    for (const c of imps) {
      if (!(c.set & low)) continue;
      const [n, l] = best(left & ~c.set);
      if (n + 1 < out[0] || (n + 1 === out[0] && l + c.lits < out[1])) out = [n + 1, l + c.lits];
    }
    memo.set(left, out);
    return out;
  };
  return best(ones);
}

function check(f) {
  const { terms } = m.minimize(f);
  for (let x = 0; x < 16; x++) if (f[x] !== "x") assert.equal(m.evaluate(terms, x), f[x], `minterm ${x} of ${f.join("")}`);
  const lits = terms.reduce((s, c) => s + m.literals(c), 0);
  assert.deepEqual([terms.length, lits], reference(f), `cost of ${m.formula(terms)} for ${f.join("")}`);
  for (const c of terms) assert.ok(m.primes(f).includes(c) || m.primes(f).some((p) => p.mask === c.mask && p.value === c.value));
}

test("the presets give the minimal covers quoted in the note", () => {
  const f = (id) => m.formula(m.minimize(m.presetById(id).f).terms);
  assert.equal(f("example"), "B'C' + B'D' + A'C'D");
  assert.equal(f("quad"), "ABC' + A'BC + ACD + A'C'D");
  assert.equal(f("segment"), "A + C + BD + B'D'");
  assert.equal(m.minimize(m.presetById("xor").f).terms.length, 8);
  for (const p of m.PRESETS) check(p.f);
});

test("matches the subset search on 600 random functions with don't-cares", () => {
  const rand = mulberry32(369);
  for (let i = 0; i < 600; i++) {
    const p1 = rand(), px = rand() * 0.4;
    check(Array.from({ length: 16 }, () => { const u = rand(); return u < px ? "x" : u < px + (1 - px) * p1 ? 1 : 0; }));
  }
});

test("constant functions", () => {
  assert.equal(m.formula(m.minimize(Array(16).fill(0)).terms), "0");
  assert.equal(m.formula(m.minimize(Array(16).fill(1)).terms), "1");
  assert.equal(m.formula(m.minimize(Array(16).fill("x")).terms), "0");
});

test("group outlines wrap: the four corners draw as four pieces, a middle quad as one", () => {
  assert.equal(r.pieces({ mask: 0b0101, value: 0 }).length, 4);
  assert.equal(r.pieces({ mask: 0b0101, value: 0b0101 }).length, 1);
  assert.equal(r.pieces({ mask: 0, value: 0 }).length, 1);
});
