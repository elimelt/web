// Checks the LpmTrie figure's model against an independent Python reference
// (content/systems/networks/3-network/internetworking-experiments/figure_reference.py),
// which finds the longest match by linear scan with the ipaddress module and
// counts the nodes a binary and a path-compressed trie lookup visit from
// closed-form descriptions of those tries, for 414 addresses; then against a
// linear scan on random addresses and random tables.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/lpm-trie/model.ts");
const r = await load("components/lpm-trie/render.ts");
const { mulberry32 } = await load("shared/random.ts");
const fixture = JSON.parse(readFileSync(new URL("./lpm-trie.fixture.json", import.meta.url)));

const table = m.parseTable();
const trie = m.compressedTrie(table);
const bt = m.binaryTrie(table);
const name = (i) => (i < 0 ? null : m.formatPrefix(table[i].net, table[i].len));

test("the table is the one the reference used", () => {
  assert.deepEqual(table.map((x) => m.formatPrefix(x.net, x.len)), fixture.table);
});

test("the path-compressed trie has the reference's nodes, in preorder", () => {
  assert.deepEqual(trie.map((n) => m.formatPrefix(n.key, n.len)), fixture.pcNodes);
  for (const n of trie) {
    if (n.parent >= 0) assert.equal(trie[n.parent].depth + 1, n.depth);
    // every node holds a route or branches two ways
    assert.ok(n.route >= 0 || (n.ch[0] >= 0 && n.ch[1] >= 0), m.formatPrefix(n.key, n.len));
  }
});

test("every lookup matches the reference: winner, candidates and nodes visited", () => {
  assert.ok(fixture.cases.length > 400);
  for (const c of fixture.cases) {
    const a = m.parseIPv4(c.addr);
    const L = m.lookup(table, trie, bt, a);
    assert.equal(name(L.route), c.match, c.addr);
    assert.deepEqual(L.candidates.map(name), c.candidates, c.addr);
    assert.equal(L.steps.length, c.pcVisits, c.addr);
    assert.equal(L.binaryVisits, c.binaryVisits, c.addr);
  }
});

test("steps chain: each node covers the bits after its parent's, and only the last step stops", () => {
  for (const c of fixture.cases) {
    const L = m.lookup(table, trie, bt, m.parseIPv4(c.addr));
    let prevTo = 0;
    L.steps.forEach((s, k) => {
      assert.equal(s.from, prevTo, c.addr);
      assert.equal(s.to, trie[s.node].len, c.addr);
      assert.equal(s.stop !== null, k === L.steps.length - 1, c.addr);
      if (s.mismatch >= 0) assert.ok(s.mismatch > s.from && s.mismatch < s.to, c.addr);
      prevTo = s.to;
    });
    assert.equal(L.steps[L.steps.length - 1].best, L.route);
  }
});

test("random tables: trie lookups equal a linear scan", () => {
  const rnd = mulberry32(791);
  for (let t = 0; t < 40; t++) {
    const src = [];
    const seen = new Set();
    for (let i = 0; i < 1 + Math.floor(rnd() * 60); i++) {
      const len = Math.floor(rnd() * 33);
      const net = ((Math.floor(rnd() * 2 ** 32) & m.mask(len)) >>> 0) >>> 0;
      const p = m.formatPrefix(net, len);
      if (!seen.has(p)) seen.add(p) && src.push([p, `r${i}`]);
    }
    const tb = m.parseTable(src);
    const pt = m.compressedTrie(tb);
    const b = m.binaryTrie(tb);
    assert.ok(pt.length <= 2 * tb.length + 1);
    for (let k = 0; k < 300; k++) {
      // half the addresses inside a table prefix, half uniform
      const base = tb[Math.floor(rnd() * tb.length)];
      const a = k % 2 ? Math.floor(rnd() * 2 ** 32) >>> 0 : (base.net | (Math.floor(rnd() * 2 ** 32) & ~m.mask(base.len))) >>> 0;
      const want = m.linearLpm(tb, a);
      assert.equal(m.lookup(tb, pt, b, a).route, want);
      assert.equal(m.binaryLookup(b, a).route, want);
    }
  }
});

test("address parsing", () => {
  assert.equal(m.parseIPv4("145.128.14.250"), 0x91800efa);
  assert.equal(m.parseIPv4(" 0.0.0.0 "), 0);
  assert.equal(m.parseIPv4("255.255.255.255"), 0xffffffff);
  for (const bad of ["256.1.1.1", "1.2.3", "1.2.3.4.5", "a.b.c.d", "", "1..2.3"]) assert.equal(m.parseIPv4(bad), null, bad);
  assert.equal(m.formatIPv4(0x91800efa), "145.128.14.250");
  assert.throws(() => m.parseTable([["10.0.0.1/8", "x"]]));
});

test("render: build-time figure at step 0 with disabled controls and every trie row", () => {
  const html = r.render({});
  assert.match(html, /<figure class="lt"/);
  assert.equal((html.match(/class="lt-row/g) || []).length, trie.length);
  assert.match(html, /name="step" type="range" min="0" max="10" step="1" value="0"/);
  for (const ctl of html.match(/<(input|select|button)[^>]*>/g)) assert.match(ctl, /disabled/);
  assert.doesNotMatch(html, /\sid="/);
  assert.match(r.render({ preset: "p0" }), /value="192\.0\.2\.1"/);
  assert.match(r.render({ preset: "nope" }), /value="145\.128\.14\.250"/);
});

test("explanations name the winner at the last step", () => {
  const M = r.makeModel();
  for (const p of m.PRESETS) {
    const L = r.run(M, m.parseIPv4(p.addr));
    const last = r.explain(M, L, L.steps.length);
    assert.match(last, new RegExp(`Longest match: ${name(L.route).replace(/\./g, "\\.")}`), p.addr);
    assert.match(r.resultHtml(M, L, L.steps.length), /lt-chip-win/);
    assert.doesNotMatch(r.resultHtml(M, L, 0), /lt-chip-win/);
  }
});

// The figure reserves a hidden row of the widest chip at each chain position,
// so that no address can make the chip row taller than the reserved one.
const covers = (ghost, cands) =>
  cands.length <= ghost.length && cands.every((p, k) => p.length <= ghost[k].length);

test("the reserved chip row is at least as wide, position by position, as every address's chips", () => {
  const ghost = m.widestChain(table);
  assert.equal(ghost.length, Math.max(...fixture.cases.map((c) => c.candidates.length)));
  for (const c of fixture.cases) assert.ok(covers(ghost, c.candidates), c.addr);
  const rnd = mulberry32(2014);
  for (let t = 0; t < 40; t++) {
    const seen = new Set();
    const src = [];
    for (let i = 0; i < 1 + Math.floor(rnd() * 40); i++) {
      const len = Math.floor(rnd() * 33);
      const p = m.formatPrefix((Math.floor(rnd() * 2 ** 32) & m.mask(len)) >>> 0, len);
      if (!seen.has(p)) seen.add(p) && src.push([p, `r${i}`]);
    }
    const tb = m.parseTable(src);
    const g = m.widestChain(tb);
    const pt = m.compressedTrie(tb);
    const b = m.binaryTrie(tb);
    for (let k = 0; k < 200; k++) {
      const base = tb[Math.floor(rnd() * tb.length)];
      const a = (base.net | (Math.floor(rnd() * 2 ** 32) & ~m.mask(base.len))) >>> 0;
      const L = m.lookup(tb, pt, b, a);
      assert.ok(covers(g, L.candidates.map((i) => m.formatPrefix(tb[i].net, tb[i].len))));
    }
  }
});

test("every step and address draws the same fixed parts: bar track and reserved chip row", () => {
  const M = r.makeModel();
  const ghostRow = (html) => html.match(/<div class="lt-cands lt-ghost"[^]*?<\/div>/)[0];
  const want = ghostRow(r.resultHtml(M, r.run(M, m.parseIPv4("145.128.14.250")), 0));
  for (const addr of [...m.PRESETS.map((p) => p.addr), "145.128.13.5", "10.0.0.1"]) {
    const L = r.run(M, m.parseIPv4(addr));
    for (let s = 0; s <= L.steps.length; s++) {
      assert.equal((r.bitsHtml(M, L, s).match(/class="lt-track"/g) || []).length, 1, `${addr} step ${s}`);
      assert.equal(ghostRow(r.resultHtml(M, L, s)), want, `${addr} step ${s}`);
    }
  }
  assert.match(r.invalidText(r.run(M, m.parseIPv4("192.0.2.1"))), /still shows the lookup of 192\.0\.2\.1\.$/);
});
