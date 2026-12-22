// Checks the RNA fold against two independent references: brute-force
// enumeration of every valid non-crossing pairing for strings of up to 14
// bases, and the ssi() function printed in dynamic-programming.mdx, run by
// rna-fold.gen.py through the note's harness on longer strings
// (rna-fold.fixture.json). Also checks that the traceback is a valid
// structure of size OPT and that each pair's recorded cell chose it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/rna-fold/model.ts");
const r = await load("components/rna-fold/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./rna-fold.fixture.json", import.meta.url), "utf8"));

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
const randomSeq = (rand, n) => Array.from({ length: n }, () => "ACGU"[Math.floor(rand() * 4)]).join("");

/** Largest valid pairing by exhaustive search: base k is unpaired, or pairs with some later l that is allowed. */
function brute(seq) {
  const n = seq.length;
  let best = 0;
  const used = [];
  const ok = (t, j) => j - t > 4 && m.pairs(seq[t], seq[j]) && used.every(([a, b]) => !(a < t && t < b && b < j) && !(t < a && a < j && j < b));
  const go = (k, taken, count) => {
    if (count > best) best = count;
    if (k >= n) return;
    if (taken.has(k)) return go(k + 1, taken, count);
    go(k + 1, taken, count);
    for (let l = k + 5; l < n; l++) {
      if (taken.has(l) || !ok(k, l)) continue;
      taken.add(l);
      used.push([k, l]);
      go(k + 1, taken, count + 1);
      used.pop();
      taken.delete(l);
    }
  };
  go(0, new Set(), 0);
  return best;
}

function checkStructure(seq, ps) {
  for (const p of ps) {
    assert.ok(p.j - p.t > 4, "no sharp turn");
    assert.ok(m.pairs(seq[p.t], seq[p.j]), "Watson-Crick pair");
  }
  const bases = ps.flatMap((p) => [p.t, p.j]);
  assert.equal(new Set(bases).size, bases.length, "each base in at most one pair");
  for (const a of ps) for (const b of ps) assert.ok(!(a.t < b.t && b.t < a.j && a.j < b.j), "no crossing");
}

test("OPT(1, n) equals brute force on every string up to 14 bases tried", () => {
  const rand = rng(7);
  let nonzero = 0;
  for (let trial = 0; trial < 400; trial++) {
    const n = 1 + Math.floor(rand() * 14);
    const seq = trial < 50 ? randomSeq(rand, n).replace(/[AU]/g, (c) => (rand() < 0.5 ? "G" : "C")) : randomSeq(rand, n);
    const f = m.fold(seq);
    const want = brute(seq);
    assert.equal(n ? f.opt[0][n - 1] : 0, want, seq);
    if (want > 0) nonzero++;
  }
  assert.ok(nonzero > 100, `${nonzero} strings with a pair`);
});

test("OPT matches the note's ssi() on the fixture, including the 76-base tRNA", () => {
  assert.ok(fixture.cases.length >= 60);
  for (const { seq, opt } of fixture.cases) {
    // The fixture includes strings longer than the figure takes; the model has no length limit.
    const f = m.fold(seq);
    assert.equal(f.opt[0][seq.length - 1], opt, seq);
  }
  assert.equal(fixture.cases.at(-1).opt, 25, "the note's table: 25 pairs for tRNA-Phe");
});

test("traceback is a valid structure of OPT pairs, and each pair's cell chose it", () => {
  const rand = rng(21);
  const seqs = [...fixture.cases.map((c) => c.seq), ...Array.from({ length: 200 }, () => randomSeq(rand, 6 + Math.floor(rand() * 25)))];
  for (const seq of seqs) {
    const f = m.fold(seq);
    const ps = m.traceback(f);
    assert.equal(ps.length, f.opt[0][f.n - 1]);
    checkStructure(seq, ps);
    for (const p of ps) {
      assert.equal(f.choice[p.cell.i][p.cell.j], p.t);
      assert.equal(p.cell.j, p.j);
      assert.deepEqual(p.path[0], { i: 0, j: f.n - 1 });
      assert.deepEqual(p.path.at(-1), p.cell);
    }
    // Every cell's own traceback is a valid optimum over its interval.
    for (let k = 0; k < 5; k++) {
      const i = Math.floor(rand() * f.n);
      const j = i + Math.floor(rand() * (f.n - i));
      const sub = m.traceback(f, i, j);
      assert.equal(sub.length, f.opt[i][j]);
      checkStructure(seq, sub);
      for (const p of sub) assert.ok(p.t >= i && p.j <= j);
    }
  }
});

test("sanitize keeps A, C, G, U, reads T as U and caps the length", () => {
  assert.equal(m.sanitize("acg t-u x"), "ACGUU");
  assert.equal(m.sanitize("A".repeat(50)).length, m.MAX_LEN);
});

test("render returns the default fold with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="rna-fold" data-seq="GCGGAUUUAGCUCAGUUGGGAGAGCGCCAG">/);
  assert.match(html, /<input type="text" name="seq" value="GCGGAUUUAGCUCAGUUGGGAGAGCGCCAG"[^>]* disabled>/);
  assert.match(html, /name="restore" disabled/);
  assert.doesNotMatch(html, /tabindex="0"/);
  const f = m.fold(m.DEFAULT_SEQ);
  assert.match(html, new RegExp(`OPT\\(1, 30\\) = ${f.opt[0][29]}</strong>`));
  assert.equal((html.match(/class="rna-fold-arc[^"]*" data-t/g) ?? []).length, f.opt[0][29]);
  assert.equal((html.match(/class="rna-fold-cell/g) ?? []).length, (30 * 31) / 2);
});
