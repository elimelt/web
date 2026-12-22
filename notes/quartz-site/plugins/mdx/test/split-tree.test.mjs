// Checks the split tree against closed forms and an independent recursive
// walk: halving gives n(log2 n + 1), peeling one element per call gives
// n(n + 1)/2 - 1 + n (the n leaves cost 1 each), the total is the sum of all
// call sizes, and the depth is the longest root-to-leaf path.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/split-tree/model.ts");
const r = await load("components/split-tree/render.ts");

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

/** Independent: recursive cost and depth from the same per-node splits, by path. */
function reference(splits, lo, hi, path = "") {
  const size = hi - lo;
  if (size === 1) return { total: 1, depth: 0, sizes: [1] };
  const s = splits.get(path);
  const a = reference(splits, lo, lo + s, path + "L");
  const b = reference(splits, lo + s, hi, path + "R");
  return { total: size + a.total + b.total, depth: 1 + Math.max(a.depth, b.depth), sizes: [size, ...a.sizes, ...b.sizes] };
}

test("halving every call gives n(log2 n + 1) and depth log2 n", () => {
  const t = m.build({});
  assert.equal(t.total, 64 * 7);
  assert.equal(t.total, m.halvingTotal(64));
  assert.equal(t.depth, 6);
  assert.deepEqual(t.levelWork, [64, 64, 64, 64, 64, 64, 64]);
  for (const n of [2, 8, 1024, 1 << 20]) assert.equal(m.uniform(0.5, n).total, n * (Math.log2(n) + 1));
});

test("peeling one element per call gives n(n + 1)/2 - 1 + n and depth n - 1", () => {
  const t = m.build({ "": 1 / 64 });
  assert.equal(t.depth, 63);
  assert.equal(t.total, (64 * 65) / 2 - 1 + 64);
  assert.equal(t.total, m.peelTotal(64));
  const right = m.build({ "": 63 / 64 });
  assert.equal(right.total, m.peelTotal(64));
  for (const n of [2, 3, 10, 500]) assert.equal(m.uniform(1 / n, n).total, (n * (n + 1)) / 2 - 1 + n);
});

test("random splits: total is the sum of call sizes, depth the longest path", () => {
  const rand = rng(11);
  for (let trial = 0; trial < 300; trial++) {
    let ratios = {};
    let t = m.build(ratios);
    const edits = 1 + Math.floor(rand() * 12);
    for (let e = 0; e < edits; e++) {
      const internal = t.nodes.filter((nd) => nd.hi - nd.lo > 1);
      const nd = internal[Math.floor(rand() * internal.length)];
      ratios = m.setSplit(ratios, nd, 1 + Math.floor(rand() * (nd.hi - nd.lo - 1)));
      t = m.build(ratios);
    }
    const splits = new Map(t.nodes.map((nd) => [nd.path, nd.split]));
    const ref = reference(splits, 0, 64);
    assert.equal(t.total, ref.total);
    assert.equal(t.depth, ref.depth);
    assert.equal(t.nodes.length, 127, "a full binary tree with 64 leaves has 127 calls");
    assert.equal(t.levelWork.reduce((a, b) => a + b), ref.sizes.reduce((a, b) => a + b));
    // Every split the reader set is honoured exactly where it was set.
    for (const nd of t.nodes) if (nd.own) assert.equal(nd.split, m.splitOf(ratios[nd.path], nd.hi - nd.lo));
    // Children tile their parent.
    const byPath = new Map(t.nodes.map((nd) => [nd.path, nd]));
    for (const nd of t.nodes) {
      if (nd.hi - nd.lo < 2) continue;
      const L = byPath.get(nd.path + "L");
      const R = byPath.get(nd.path + "R");
      assert.equal(L.lo, nd.lo);
      assert.equal(L.hi, R.lo);
      assert.equal(R.hi, nd.hi);
      assert.equal(L.hi - L.lo, nd.split);
    }
  }
});

test("uniform(ratio, 64) agrees with the explicit tree for every root split", () => {
  for (let s = 1; s < 64; s++) {
    const t = m.build({ "": s / 64 });
    const u = m.uniform(s / 64, 64);
    assert.equal(u.total, t.total, `split ${s}`);
    assert.equal(u.depth, t.depth, `split ${s}`);
  }
});

test("a constant-fraction split keeps depth logarithmic at n = 2^20", () => {
  const n = 1 << 20;
  for (const ratio of [1 / 64, 1 / 8, 1 / 4]) {
    const { depth } = m.uniform(ratio, n);
    // Longest path follows the larger part, size shrinking by (1 - ratio) per level,
    // plus a tail where rounding gives 1 | m - 1 below about 1 / (2 ratio).
    const bound = Math.log(n) / -Math.log(1 - ratio) + 1 / ratio + 2;
    assert.ok(depth < bound, `ratio ${ratio}: depth ${depth} vs ${bound}`);
    assert.ok(depth < n / 500);
  }
});

test("render returns the finished halving tree with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="split-tree">/);
  assert.match(html, /<button type="button" name="reset" disabled>/);
  assert.equal((html.match(/class="split-tree-div/g) ?? []).length, 63);
  assert.equal((html.match(/tabindex="-1"/g) ?? []).length, 63);
  assert.equal((html.match(/aria-disabled="true"/g) ?? []).length, 63);
  assert.match(html, /Depth <strong>6<\/strong>/);
  assert.match(html, /Work <strong>448<\/strong>/);
  assert.doesNotMatch(html, /tabindex="0"/);
});
