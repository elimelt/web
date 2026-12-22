// Checks the Thevenin probe against the note's worked example in closed form,
// and on random networks of resistors and voltage and current sources checks
// the theorem's claim: for every pair of terminals and any load, the
// equivalent built from the open-circuit and short-circuit measurements gives
// the same load voltage and current as a full nodal solve with the load.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/thevenin-probe/model.ts");
const r = await load("components/thevenin-probe/render.ts");

const near = (x, y, tol = 1e-9) => assert.ok(Math.abs(x - y) <= tol * Math.max(1, Math.abs(y)), `${x} vs ${y}`);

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

const seg = [{ x: 0, y: 0 }, { x: 1, y: 0 }];
function network(seed) {
  const R = rng(seed);
  const n = 3 + Math.floor(R() * 4);
  const ids = Array.from({ length: n }, (_, i) => `n${i}`);
  const elems = [];
  let k = 0;
  const add = (kind, a, b, value) => elems.push({ id: `${kind}${++k}`, kind, a, b, value, body: seg, leads: [] });
  for (let i = 1; i < n; i++) add("R", ids[Math.floor(R() * i)], ids[i], 100 + R() * 9900);
  for (let e = Math.floor(R() * n); e > 0; e--) {
    const a = Math.floor(R() * n);
    const b = (a + 1 + Math.floor(R() * (n - 1))) % n;
    add("R", ids[a], ids[b], 100 + R() * 9900);
  }
  const pairs = new Set();
  for (let v = 1 + Math.floor(R() * 2); v > 0; v--) {
    const a = Math.floor(R() * n);
    const b = (a + 1 + Math.floor(R() * (n - 1))) % n;
    const key = [a, b].sort().join();
    if (pairs.has(key)) continue;
    pairs.add(key);
    add("V", ids[a], ids[b], Math.round((R() * 2 - 1) * 240) / 10);
  }
  for (let c = Math.floor(R() * 3); c > 0; c--) {
    const a = Math.floor(R() * n);
    const b = (a + 1 + Math.floor(R() * (n - 1))) % n;
    add("I", ids[a], ids[b], (R() * 2 - 1) * 0.005);
  }
  return { ground: "n0", nodes: ids.map((id) => ({ id, at: seg[0], wires: [] })), elems };
}

test("the worked example: V_th 9 V, R_th 3 kΩ, I_no 3 mA, 6 V across a 6 kΩ load", () => {
  const net = m.presets.divider.net;
  const p = m.probe(net, "m", "g");
  near(p.voc, 9);
  near(p.rth, 3000);
  near(p.isc, 0.003);
  near(m.loaded(net, "m", "g", 6000).v, 6);
  near(m.thevenin(p, 6000).v, 6);
});

test("other terminal pairs of the divider, in closed form", () => {
  const net = m.presets.divider.net;
  const tm = m.probe(net, "t", "m");
  near(tm.voc, 3);
  near(tm.rth, 3000);
  near(tm.isc, 0.001);
  const tg = m.probe(net, "t", "g");
  near(tg.voc, 12);
  near(tg.rth, 0);
  assert.equal(tg.isc, Infinity, "a short across an ideal voltage source has no solution");
  const gm = m.probe(net, "g", "m");
  near(gm.voc, -9);
  near(gm.isc, -0.003);
});

test("on random networks the equivalent reproduces the full solve for every pair and load", () => {
  let pairs = 0;
  for (let s = 1; s <= 150; s++) {
    const net = network(s);
    const R = rng(1000 + s);
    const ids = net.nodes.map((x) => x.id);
    for (const a of ids) for (const b of ids) {
      if (a === b) continue;
      const p = m.probe(net, a, b);
      if (!Number.isFinite(p.isc)) {
        // Only an ideal voltage source (or a chain of them) directly across the terminals makes the short unsolvable.
        near(p.rth, 0, 1e-9);
        continue;
      }
      if (p.rth > 1e-9 && Math.abs(p.isc) > 1e-9) near(p.voc / p.isc, p.rth, 1e-6);
      for (let t = 0; t < 3; t++) {
        const rl = 10 ** (1 + R() * 4);
        const full = m.loaded(net, a, b, rl);
        const eq = m.thevenin(p, rl);
        near(eq.v, full.v, 1e-7);
        near(eq.i, full.i, 1e-7);
      }
      pairs++;
    }
  }
  assert.ok(pairs > 1500, `${pairs} pairs`);
});

test("the second preset is consistent for every pair", () => {
  const net = m.presets.network.net;
  const ids = net.nodes.map((x) => x.id);
  for (const a of ids) for (const b of ids) {
    if (a === b) continue;
    const p = m.probe(net, a, b);
    const full = m.loaded(net, a, b, 2000);
    if (Number.isFinite(p.isc)) near(m.thevenin(p, 2000).v, full.v, 1e-9);
    else near(full.v, p.voc, 1e-9);
  }
});

test("render returns the finished figure with its controls disabled", () => {
  for (const preset of ["divider", "network"]) {
    const html = r.render({ preset });
    assert.match(html, /^<figure class="thevenin-probe"/);
    assert.match(html, /<input type="number" name="rl"[^>]* disabled>/);
    assert.match(html, /<select name="preset" disabled>/);
    assert.equal((html.match(/class="tp-node/g) || []).length, m.presets[preset].net.nodes.length);
  }
  assert.match(r.render({}), /V<sub>th<\/sub> = V<sub>oc<\/sub> = 9 V/);
});
