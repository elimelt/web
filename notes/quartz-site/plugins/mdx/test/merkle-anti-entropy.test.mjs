// Checks the Merkle anti-entropy figure: the keys the descent finds equal the
// brute-force set difference of the two replicas; the number of hashes
// compared equals a separate breadth-first implementation over explicitly
// built trees; and the larger-range counts equal a full comparison of real
// 2^10-key trees with the same keys changed.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/merkle-anti-entropy/model.ts");
const r = await load("components/merkle-anti-entropy/render.ts");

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

/** A separate Merkle tree over any number of leaves, with SHA-256, compared breadth first. */
function bfsCompare(a, b) {
  const n = a.length;
  const build = (vals) => {
    const t = new Array(2 * n);
    vals.forEach((v, i) => (t[n + i] = createHash("sha256").update(`${i}=${v}`).digest("hex")));
    for (let i = n - 1; i >= 1; i--) t[i] = createHash("sha256").update(t[2 * i] + t[2 * i + 1]).digest("hex");
    return t;
  };
  const ta = build(a);
  const tb = build(b);
  let compared = 0;
  const keys = [];
  const queue = [1];
  while (queue.length) {
    const i = queue.shift();
    compared++;
    if (ta[i] === tb[i]) continue;
    if (i >= n) keys.push(i - n);
    else queue.push(2 * i, 2 * i + 1);
  }
  return { compared, keys: keys.sort((x, y) => x - y) };
}

test("2,000 random replica pairs: found keys are the set difference, hash counts match a breadth-first SHA-256 implementation", () => {
  const R = rng(4);
  for (let trial = 0; trial < 2000; trial++) {
    const a = Array.from({ length: m.N }, () => Math.floor(R() * 10));
    const b = a.map((v) => (R() < R() * 0.5 ? (v + 1 + Math.floor(R() * 9)) % 10 : v));
    const c = m.compare(a, b);
    const brute = a.map((v, i) => (v !== b[i] ? i : -1)).filter((i) => i >= 0);
    assert.deepEqual([...c.keys].sort((x, y) => x - y), brute);
    const ref = bfsCompare(a, b);
    assert.equal(c.compared.length, ref.compared);
    assert.deepEqual(ref.keys, brute);
  }
});

test("counts for larger ranges equal a full comparison of 2^10-key trees", () => {
  const R = rng(9);
  for (let trial = 0; trial < 60; trial++) {
    const keys = [...new Set(Array.from({ length: 1 + Math.floor(R() * 6) }, () => Math.floor(R() * m.N)))];
    const a = new Array(1024).fill(0);
    const b = [...a];
    for (const k of keys) b[k * 64] = 1;
    assert.equal(m.comparedInRange(keys, 10), bfsCompare(a, b).compared);
    assert.equal(m.comparedInRange(keys, 4), m.compare(new Array(16).fill(0), Array.from({ length: 16 }, (_, i) => (keys.includes(i) ? 1 : 0))).compared.length);
  }
  // One differing key costs 1 + 2 per level below the root.
  assert.equal(m.comparedInRange([5], 20), 1 + 2 * 20);
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="merkle-anti-entropy"/);
  assert.equal((html.match(/class="merkle-anti-entropy-key"/g) || []).length, 32);
  assert.ok(!/<(button|input|select)(?![^>]*disabled)[^>]*>/.test(html), "every control is disabled at build time");
  assert.match(html, /9 hashes<\/strong> compared to find 1 key out of sync \(f\)/);
});
