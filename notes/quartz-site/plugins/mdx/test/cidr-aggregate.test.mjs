// Checks the CIDR aggregation figure against brute force. Exact covers and
// minimal longest-prefix-match tables are compared with exhaustive searches
// over every subset of prefixes inside a /21 (8 blocks), and on random
// assignments of the full /18 every assigned block must reach its customer
// from the default-free zone.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/cidr-aggregate/model.ts");
const r = await load("components/cidr-aggregate/render.ts");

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

// The 15 aligned prefixes inside 198.18.0.0/21 (blocks 0 to 7).
const SMALL = [];
for (let len = 21; len <= 24; len++) for (let start = 0; start < 8; start += 1 << (24 - len)) SMALL.push({ len, start });

test("exact cover is the fewest prefixes whose union is exactly the set (all 256 subsets of a /21)", () => {
  // Brute force: smallest subset of prefixes, each inside the set, covering the set.
  const masks = SMALL.map((p) => ((1 << m.size(p)) - 1) << p.start);
  for (let set = 0; set < 256; set++) {
    let best = Infinity;
    for (let pick = 0; pick < 1 << SMALL.length; pick++) {
      let union = 0;
      let ok = true;
      let n = 0;
      for (let k = 0; k < SMALL.length && ok; k++) {
        if (!(pick >> k & 1)) continue;
        if ((masks[k] & set) !== masks[k]) ok = false;
        union |= masks[k];
        n++;
      }
      if (ok && union === set) best = Math.min(best, n);
    }
    const cells = new Set([...Array(8).keys()].filter((i) => set >> i & 1));
    const cover = m.exactCover(cells, 0, 21);
    assert.equal(cover.length, best, `set ${set.toString(2)}`);
    const got = cover.reduce((u, p) => u | (((1 << m.size(p)) - 1) << p.start), 0);
    assert.equal(got, set);
  }
});

function lpm(table, cell, inherited) {
  const hit = m.lookup(table, cell);
  return hit ? hit.to : inherited;
}

test("the provider's table is a smallest longest-prefix-match table (brute force on a /21)", () => {
  const random = rng(7);
  const pairs = (labels) => SMALL.flatMap((p) => [...new Set(labels)].map((to) => ({ ...p, to })));
  for (let trial = 0; trial < 60; trial++) {
    const k = 2 + Math.floor(random() * 3);
    const labels = Array.from({ length: 8 }, () => Math.floor(random() * k) - 1);
    const table = m.minimalTable(labels, m.NONE, 0, 21);
    for (let c = 0; c < 8; c++) assert.equal(lpm(table, c, m.NONE), labels[c]);
    // No table with one route fewer forwards every block correctly.
    const all = pairs(labels);
    const target = table.length - 1;
    const choose = (from, left, picked) => {
      if (left === 0) {
        for (let c = 0; c < 8; c++) {
          // Equal-length duplicates covering the same block make the table ambiguous; skip those.
          if (lpm(picked, c, m.NONE) !== labels[c]) return false;
        }
        const keys = new Set(picked.map((p) => `${p.start}/${p.len}`));
        return keys.size === picked.length;
      }
      for (let i = from; i <= all.length - left; i++) if (choose(i + 1, left - 1, [...picked, all[i]])) return true;
      return false;
    };
    if (target >= 0) assert.equal(choose(0, target, []), false, `labels ${labels} admit ${target} routes`);
  }
});

function randomAssignment(random) {
  const labels = new Array(64).fill(m.NONE);
  // Customers get runs of blocks, some aligned and some not, plus strays.
  for (let c = 0; c < m.CUSTOMERS.length; c++) {
    const start = Math.floor(random() * 64);
    const n = 1 + Math.floor(random() * 16);
    for (let i = start; i < Math.min(64, start + n); i++) labels[i] = c;
    for (let s = 0; s < 3; s++) if (random() < 0.5) labels[Math.floor(random() * 64)] = c;
  }
  const multihomed = m.CUSTOMERS.map(() => random() < 0.4);
  return { labels, multihomed };
}

test("from the default-free zone every assigned block reaches its customer and no other", () => {
  const random = rng(461);
  for (let trial = 0; trial < 400; trial++) {
    const { labels, multihomed } = randomAssignment(random);
    const res = m.analyze(labels, multihomed);
    for (let c = 0; c < 64; c++) assert.equal(m.deliver(labels, res, c), labels[c], `block ${c}`);
    // The provider's own table forwards every block correctly on its own too.
    for (let c = 0; c < 64; c++) assert.equal(lpm(res.internal, c, m.NONE), labels[c]);
    // The DFZ carries the /18 plus each multihomed customer's exact cover, and no more.
    const expected = 1 + multihomed.reduce((n, mh, c) => n + (mh ? m.exactCover(new Set(labels.flatMap((l, i) => (l === c ? [i] : [])))).length : 0), 0);
    assert.equal(res.dfz.length, expected);
    // A more-specific never covers a block of another customer.
    for (const a of res.dfz) if (a.origin !== null) for (let c = a.start; c < a.start + m.size(a); c++) assert.equal(labels[c], a.origin);
    // Aggregation never needs more routes than one per block.
    assert.ok(res.internal.length <= res.assigned + 1);
  }
});

test("64 single-homed customers with one /24 each cost the default-free zone one route", () => {
  const labels = Array.from({ length: 64 }, (_, i) => i % m.CUSTOMERS.length);
  const res = m.analyze(labels, m.CUSTOMERS.map(() => false));
  assert.equal(res.dfz.length, 1);
  assert.equal(m.text(res.dfz[0]), "198.18.0.0/18");
  assert.equal(res.assigned, 64);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render();
  assert.match(html, /^<figure class="cidr-aggregate">/);
  assert.equal((html.match(/data-cell="/g) || []).length, 64);
  for (const b of html.match(/<(button|input)[^>]*>/g)) assert.match(b, /disabled/);
  assert.match(html, /Default-free zone: <strong>4<\/strong> routes/);
  assert.match(html, /198\.18\.24\.0\/22/);
});
