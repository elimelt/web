// Checks the hash ring figure against independent references: Python's mmh3
// for the hash, the harmonic-number closed form for the busiest server with
// one point each, a separate Python implementation of the rebalancing loop,
// a linear-scan owner lookup for rings the reader has dragged, a second
// implementation of placement by load, and brute-force checks that adding a
// server only moves keys to it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const exp = path.join(here, "../../../../content/systems/distributed-systems/scaling/sharding-experiments");
const check = JSON.parse(readFileSync(path.join(exp, "figure-check.json"), "utf8"));
const m = await load("components/hash-ring/model.ts");
const r = await load("components/hash-ring/render.ts");

test("murmur3 matches Python's mmh3 with seeds 0 and 7", () => {
  for (const [key, [h0, h7]] of Object.entries(check.murmur)) {
    assert.equal(m.murmur3(key, 0), h0, key);
    assert.equal(m.murmur3(key, 7), h7, key);
  }
  // Tail lengths 0 to 3, against published x86_32 vectors.
  assert.equal(m.murmur3("", 0), 0);
  assert.equal(m.murmur3("", 1), 0x514e28b7);
  assert.equal(m.murmur3("a", 0), 0x3c2569b2);
  assert.equal(m.murmur3("abc", 0), 0xb3dd93fa);
  assert.equal(m.murmur3("abcd", 0), 0x43ed676a);
});

test("ring shares sum to one and match key ownership", () => {
  for (const points of [1, 4, 64]) {
    const ring = m.ringPoints(5, points, 3);
    const arcs = m.ringArcs(ring);
    const s = m.shares(arcs, 5);
    assert.ok(Math.abs(s.reduce((a, b) => a + b, 0) - 1) < 1e-9);
    // A position inside each arc belongs to that arc's server.
    for (const a of arcs) {
      if (a.to - a.from < 1e-6) continue;
      const mid = Math.floor(((a.from + a.to) / 2) * 2 ** 32);
      assert.equal(m.ringOwner(ring, mid), a.server);
    }
  }
});

test("one point each: busiest share averages H_n times the fair share", () => {
  for (const n of [4, 6]) {
    let sum = 0;
    const trials = 3000;
    for (let seed = 0; seed < trials; seed++) sum += m.peak(m.shares(m.ringArcs(m.ringPoints(n, 1, seed)), n));
    let h = 0;
    for (let i = 1; i <= n; i++) h += 1 / i;
    assert.ok(Math.abs(sum / trials - h) < 0.06, `n=${n}: ${sum / trials} vs ${h}`);
  }
});

test("adding a server moves keys only to the new server", () => {
  for (const points of [1, 16]) {
    for (let seed = 0; seed < 20; seed++) {
      const before = m.ringPoints(5, points, seed);
      const after = m.ringPoints(6, points, seed);
      for (let i = 0; i < 2000; i++) {
        const p = m.murmur3(`k${i}`);
        const a = m.ringOwner(before, p);
        const b = m.ringOwner(after, p);
        if (a !== b) assert.equal(b, 5);
      }
    }
  }
  const owners = m.roundRobin(20, 5);
  const next = m.addToTable(owners, 5);
  const changed = next.map((o, e) => (o !== owners[e] ? e : -1)).filter((e) => e >= 0);
  assert.equal(changed.length, 3);
  for (const e of changed) assert.equal(next[e], 5);
  assert.deepEqual(changed.map((e) => owners[e]).sort(), [0, 1, 2]);
});

// The owner by linear scan: the first point at or after the position, else the first point.
function naiveOwner(points, pos) {
  const sorted = [...points].sort((a, b) => a.pos - b.pos || a.server - b.server);
  for (const p of sorted) if (p.pos >= pos) return p.server;
  return sorted[0].server;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("dragged rings: owners match a linear scan, and F takes keys from one neighbor only", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const r = rng(seed);
    let s = m.ringInitial(seed % 3);
    for (let k = 0; k < 4; k++) s = m.ringAct(s, { type: "drag", server: Math.floor(r() * 5), pos: r() * 2 ** 32 });
    s = m.ringAct(s, { type: "add" });
    s = m.ringAct(s, { type: "drag", server: 5, pos: r() * 2 ** 32 });
    const ring = m.ringFor(s);
    assert.equal(ring.length, 6);
    const v = m.ringView(s);
    for (const d of v.dots) assert.equal(d.server, naiveOwner(ring, d.pos));
    // Moved keys are exactly the keys F owns, and they all came from F's successor.
    const before = m.ringFor(s, false);
    const succ = naiveOwner(before, ring.find((p) => p.server === 5).pos);
    assert.equal(v.moved, v.dots.filter((d) => d.server === 5).length);
    for (const d of v.dots.filter((x) => x.moved)) assert.equal(naiveOwner(before, d.pos), succ);
    assert.ok(v.donors.length <= 1);
    const sh = m.shares(m.ringArcs(ring), 6);
    assert.ok(Math.abs(sh.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  }
});

test("dragging applies only with one point per server and wraps around the ring", () => {
  let s = m.ringAct(m.ringInitial(), { type: "drag", server: 0, pos: 2 ** 32 + 5 });
  assert.equal(m.ringFor(s).find((p) => p.server === 0).pos, 5);
  s = m.ringAct(s, { type: "drag", server: 0, pos: -5 });
  assert.equal(m.ringFor(s).find((p) => p.server === 0).pos, 2 ** 32 - 5);
  s = m.ringAct(s, { type: "points", value: 16 });
  assert.deepEqual(m.ringAct(s, { type: "drag", server: 0, pos: 7 }), s);
  assert.deepEqual(m.ringFor(s), m.ringPoints(5, 16, 0));
  // More points: F takes a little from several servers.
  const v = m.ringView(m.ringAct(s, { type: "add" }));
  assert.ok(v.donors.length >= 3, String(v.donors));
  assert.ok(v.dots.filter((d) => d.moved).every((d) => d.server === 5));
});

test("balancing matches the Python reference move for move", () => {
  let s = m.tableInitial();
  const moves = [];
  for (let m2 = m.nextBalance(s); m2; m2 = m.nextBalance(s)) {
    moves.push([m2.entry, m2.from, m2.to]);
    s = m.tableAct(s, { type: "balance" });
  }
  assert.deepEqual(moves, check.rebalanceMoves);
  assert.deepEqual(s.owners, check.rebalanceOwners);
  assert.ok(check.rebalanceMoves.length > 0);
  assert.equal(s.moves, moves.length);
  assert.equal(s.copied, moves.reduce((n, [e]) => n + m.DATA.entryKeys[e], 0));
});

test("placement by load agrees with a second implementation and lowers the peak", () => {
  const w = m.DATA.entryRequests;
  for (const servers of [5, 6]) {
    // Repeatedly take the heaviest unplaced entry and the emptiest server.
    const left = new Set(w.map((_, e) => e));
    const load = Array(servers).fill(0);
    const owners = Array(w.length);
    while (left.size) {
      let e = -1;
      for (const x of left) if (e < 0 || w[x] > w[e] || (w[x] === w[e] && x < e)) e = x;
      const sv = load.indexOf(Math.min(...load));
      owners[e] = sv;
      load[sv] += w[e];
      left.delete(e);
    }
    assert.deepEqual(m.placeByLoad(w, servers), owners);
  }
  const start = m.tableInitial();
  const placed = m.tableAct(start, { type: "place" });
  const pStart = m.peak(m.loads(start.owners, w, 5));
  const pPlaced = m.peak(m.loads(placed.owners, w, 5));
  assert.ok(pPlaced < pStart, `${pPlaced} vs ${pStart}`);
  assert.equal(placed.moves, placed.owners.filter((o, e) => o !== start.owners[e]).length);
});

test("manual moves: pick an entry, give it to a server, and count the keys copied", () => {
  let s = m.tableInitial();
  assert.deepEqual(m.tableAct(s, { type: "assign", server: 2 }), s); // nothing picked
  s = m.tableAct(s, { type: "select", entry: 7 });
  assert.equal(s.selected, 7);
  s = m.tableAct(s, { type: "assign", server: 0 });
  assert.equal(s.owners[7], 0);
  assert.equal(s.selected, -1);
  assert.deepEqual(s.last, [7]);
  assert.equal(s.copied, m.DATA.entryKeys[7]);
  // Moving it back copies its keys again.
  s = m.tableAct(m.tableAct(s, { type: "select", entry: 7 }), { type: "assign", server: 2 });
  assert.deepEqual(s.owners, m.roundRobin(20, 5));
  assert.equal(s.moves, 2);
  assert.equal(s.copied, 2 * m.DATA.entryKeys[7]);
  // F joins once.
  const f = m.tableAct(m.tableInitial(), { type: "add" });
  assert.equal(f.servers, 6);
  assert.equal(f.moves, 3);
  assert.match(f.note, /F joined and took 3 entries, one each from A, B and C/);
  assert.deepEqual(m.tableAct(f, { type: "add" }), f);
  assert.equal(m.tableView(f).bars.length, 6);
});

test("figure data agrees with itself", () => {
  const d = m.DATA;
  assert.equal(d.entryRequests.reduce((a, b) => a + b, 0), d.requests);
  assert.equal(d.entryKeys.reduce((a, b) => a + b, 0), d.keys);
  assert.equal(d.sample.length, 60);
});

test("ring mode renders with five handles and every control disabled", () => {
  const html = r.render({});
  assert.equal(html, r.render({ mode: "ring" }));
  assert.match(html, /data-mode="ring"/);
  assert.equal((html.match(/class="hr-handle /g) || []).length, 5);
  assert.doesNotMatch(html, /tabindex/);
  assert.doesNotMatch(html, /<(button|input)(?![^>]*disabled)[^>]*>/);
  assert.doesNotMatch(html, /NaN|undefined/);
  // Live parts: five focusable sliders with one point each, none with 16.
  const live = r.ringParts(m.ringInitial(), true);
  assert.equal((live.svg.match(/role="slider"/g) || []).length, 5);
  assert.equal((r.ringParts(m.ringAct(m.ringInitial(), { type: "points", value: 16 }), true).svg.match(/role="slider"/g) || []).length, 0);
  const withF = r.ringParts(m.ringAct(m.ringInitial(), { type: "add" }), true);
  assert.equal((withF.svg.match(/role="slider"/g) || []).length, 6);
  assert.match(withF.readout, /F took \d+% of the ring/);
});

test("table mode renders one button per entry and one bar per server, all disabled", () => {
  const html = r.render({ mode: "table" });
  assert.match(html, /data-mode="table"/);
  assert.equal((html.match(/name="entry"/g) || []).length, 20);
  assert.equal((html.match(/name="assign"/g) || []).length, 5);
  assert.doesNotMatch(html, /<(button|input)(?![^>]*disabled)[^>]*>/);
  assert.doesNotMatch(html, /NaN|undefined/);
  // Server buttons are live only once an entry is picked.
  const picked = r.tableParts(m.tableAct(m.tableInitial(), { type: "select", entry: 3 }), true);
  assert.doesNotMatch(picked.bars, /disabled/);
  assert.match(picked.strip, /value="3" aria-pressed="true"/);
  assert.match(r.tableParts(m.tableInitial(), true).bars, /disabled/);
});
