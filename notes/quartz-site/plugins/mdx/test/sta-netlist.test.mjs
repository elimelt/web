// Checks the static timing analysis figure. The model's block-based analysis
// (one forward pass for arrival times, one backward pass for required times)
// must agree with brute-force enumeration of every register-to-register
// path, written independently here, on the figure's netlist and on random
// netlists. Further tests pin the worked example the note quotes, and check
// that the drawing's labels fit their boxes at desktop and phone font sizes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";
import { overflow, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/sta-netlist/model.ts");
const r = await load("components/sta-netlist/render.ts");

/** Every path from a launch register to a capture register, as a list of node ids. */
function allPaths(nodes) {
  const out = [];
  const fanout = {};
  for (const n of nodes) fanout[n.id] = [];
  for (const n of nodes) for (const f of n.fanin) fanout[f].push(n.id);
  const kind = Object.fromEntries(nodes.map((n) => [n.id, n.kind]));
  const walk = (id, path) => {
    if (kind[id] === "capture") return void out.push(path);
    for (const g of fanout[id]) walk(g, [...path, g]);
  };
  for (const n of nodes) if (n.kind === "launch") walk(n.id, [n.id]);
  return out;
}

/** Per-node worst setup and hold slack, as the minimum over the paths through the node. */
function bruteForce(nodes, p) {
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const setup = {};
  const hold = {};
  let longest = -Infinity;
  for (const path of allPaths(nodes)) {
    const dmax = path.reduce((s, id) => s + byId[id].dmax, 0);
    const dmin = path.reduce((s, id) => s + byId[id].dmin, 0);
    longest = Math.max(longest, dmax);
    const s = p.period + p.skew - p.setup - (p.tco + dmax);
    const h = p.tco + dmin - (p.skew + p.hold);
    for (const id of path) {
      setup[id] = Math.min(setup[id] ?? Infinity, s);
      hold[id] = Math.min(hold[id] ?? Infinity, h);
    }
  }
  return { setup, hold, minPeriod: p.tco + longest + p.setup - p.skew };
}

const close = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} vs ${b}`);

function agree(nodes, p) {
  const a = m.analyze(nodes, p);
  const b = bruteForce(nodes, p);
  for (const n of nodes) {
    if (!(n.id in b.setup)) continue; // on no register-to-register path
    close(a.timing[n.id].setupSlack, b.setup[n.id], `setup slack ${n.id}`);
    close(a.timing[n.id].holdSlack, b.hold[n.id], `hold slack ${n.id}`);
  }
  close(a.minPeriod, b.minPeriod, "minimum period");
  // The traced critical paths are real paths whose slack is the worst slack.
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const paths = allPaths(nodes).map((x) => x.join(">"));
  assert.ok(paths.includes(a.setupPath.join(">")), `setup path ${a.setupPath}`);
  assert.ok(paths.includes(a.holdPath.join(">")), `hold path ${a.holdPath}`);
  const dmax = a.setupPath.reduce((s, id) => s + byId[id].dmax, 0);
  const dmin = a.holdPath.reduce((s, id) => s + byId[id].dmin, 0);
  close(p.period + p.skew - p.setup - (p.tco + dmax), a.worstSetup.slack, "setup path slack");
  close(p.tco + dmin - (p.skew + p.hold), a.worstHold.slack, "hold path slack");
  close(Math.min(...Object.values(b.setup)), a.worstSetup.slack, "worst setup slack");
  close(Math.min(...Object.values(b.hold)), a.worstHold.slack, "worst hold slack");
}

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

/** A random layered netlist: launch registers, gates that read earlier nodes, capture registers. */
function randomNetlist(rand) {
  const nodes = [];
  const nl = 1 + Math.floor(rand() * 4);
  for (let i = 0; i < nl; i++) nodes.push({ id: `L${i}`, label: "", kind: "launch", fanin: [], dmax: 0, dmin: 0, col: 0, y: 0 });
  const ng = 1 + Math.floor(rand() * 12);
  for (let i = 0; i < ng; i++) {
    const k = 1 + Math.floor(rand() * 3);
    const fanin = new Set();
    for (let j = 0; j < k; j++) fanin.add(nodes[Math.floor(rand() * nodes.length)].id);
    const dmax = Math.round(rand() * 30) / 10;
    nodes.push({ id: `G${i}`, label: "", kind: "gate", fanin: [...fanin], dmax, dmin: Math.round(dmax * rand() * 10) / 10, col: 1, y: 0 });
  }
  const nc = 1 + Math.floor(rand() * 4);
  const drivers = nodes.slice();
  for (let i = 0; i < nc; i++) {
    nodes.push({ id: `C${i}`, label: "", kind: "capture", fanin: [drivers[Math.floor(rand() * drivers.length)].id], dmax: 0, dmin: 0, col: 4, y: 0 });
  }
  return nodes;
}

test("the figure's netlist matches brute-force path enumeration over a grid of settings", () => {
  for (const period of [4, 7.3, 10, 14])
    for (const skew of [-2, -0.4, 0, 0.6, 2])
      for (const setup of [0, 1.1, 3])
        for (const hold of [0, 1.5, 3]) agree(m.NETLIST, { period, skew, setup, hold, tco: m.TCO });
});

test("random netlists match brute-force path enumeration", () => {
  const rand = rng(7);
  for (let i = 0; i < 400; i++) {
    const nodes = randomNetlist(rand);
    const p = { period: 2 + rand() * 10, skew: rand() * 4 - 2, setup: rand() * 2, hold: rand() * 2, tco: rand() * 1.5 };
    agree(nodes, p);
  }
});

test("the netlist reproduces the note's worked example", () => {
  const paths = allPaths(m.NETLIST);
  const byId = Object.fromEntries(m.NETLIST.map((n) => [n.id, n]));
  const sum = (path, k) => path.reduce((s, id) => s + byId[id][k], 0);
  close(Math.max(...paths.map((x) => sum(x, "dmax"))), 6, "longest combinational delay");
  close(Math.min(...paths.map((x) => sum(x, "dmin"))), 0.3, "shortest combinational delay");
  assert.equal(paths.length, 8);
  const a = m.analyze(m.NETLIST, m.PRESETS.example.params);
  assert.deepEqual(a.setupPath, ["R2", "g2", "g3", "g4", "Q1"]);
  assert.deepEqual(a.holdPath, ["R3", "b1", "Q3"]);
  close(a.worstSetup.slack, 1, "setup slack");
  close(a.worstHold.slack, -0.2, "hold slack");
  close(a.minPeriod, 9, "minimum period");
  assert.match(r.summary(a), /111 MHz/);
});

test("the skew preset matches the clock skew paragraph", () => {
  const p = m.PRESETS.skew.params;
  const at = (skew) => m.analyze(m.NETLIST, { ...p, skew });
  close(at(0).worstSetup.slack, -0.5, "setup slack without skew");
  close(at(0.6).worstSetup.slack, 0.1, "setup slack at +0.6");
  close(at(0.6).worstHold.slack, 0.2, "hold slack at +0.6");
  close(at(0.8).worstHold.slack, 0, "hold slack at +0.8");
  assert.ok(at(0.9).worstHold.slack < 0);
});

test("a cycle is rejected", () => {
  const nodes = [
    { id: "a", kind: "gate", fanin: ["b"], dmax: 1, dmin: 1 },
    { id: "b", kind: "gate", fanin: ["a"], dmax: 1, dmin: 1 },
  ];
  assert.throws(() => m.topoOrder(nodes), /cycle/);
});

test("the build renders a finished figure with disabled controls for each preset", () => {
  for (const preset of ["example", "skew", "bogus"]) {
    const html = r.render({ preset });
    assert.ok(!/NaN|undefined|Infinity/.test(html), preset);
    assert.equal((html.match(/<input type="range"[^>]* disabled>/g) ?? []).length, 4);
    assert.equal((html.match(/data-node=/g) ?? []).length, m.NETLIST.length);
    assert.ok(!/\sid="/.test(html), "no page-global ids");
  }
  assert.match(r.render({ preset: "example" }), /Worst setup slack <b class="sta-pos">\+1\.0<\/b> ns at Q1/);
  assert.match(r.render({ preset: "example" }), /Worst hold slack <b class="sta-neg">−0\.2<\/b> ns at Q3/);
});

test("node labels fit their boxes at desktop and phone sizes", () => {
  for (const preset of ["example", "skew"]) {
    for (const skew of [-2, 0, 1.9]) {
      const p = { ...m.PRESETS[preset].params, skew };
      const svg = r.graph(m.analyze(m.NETLIST, p), p, "Q1");
      for (const sizes of [{ "sta-name": 15, "sta-sub": 13 }, { "sta-name": 23, "sta-sub": 21 }]) {
        const boxes = texts(svg, sizes);
        assert.equal(boxes.length, 2 * m.NETLIST.length);
        assert.deepEqual(overflow(boxes, viewBox(svg)), []);
        for (const n of m.NETLIST) {
          const x = r.colX(n.col);
          const mine = boxes.filter((b) => Math.abs((b.x1 + b.x2) / 2 - x) < 1 && b.y1 > n.y - r.BOX.h / 2 - 1 && b.y2 < n.y + r.BOX.h / 2 + 1);
          assert.equal(mine.length, 2, `${n.id} at ${sizes["sta-name"]}px`);
          for (const b of mine) assert.ok(b.x2 - b.x1 < r.BOX.w - 6, `${b.label} too wide`);
        }
      }
    }
  }
});

test("no two node boxes overlap", () => {
  const rects = m.NETLIST.map((n) => ({ id: n.id, x: r.colX(n.col), y: n.y }));
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      const apart = Math.abs(a.x - b.x) >= r.BOX.w + 4 || Math.abs(a.y - b.y) >= r.BOX.h + 4;
      assert.ok(apart, `${a.id} and ${b.id}`);
    }
  for (const n of m.NETLIST) assert.ok(n.y - r.BOX.h / 2 >= 0 && n.y + r.BOX.h / 2 <= r.H, n.id);
});

test("the derivation shows each node's forward and backward step", () => {
  const p = { ...m.PRESETS.example.params, period: 7 };
  const a = m.analyze(m.NETLIST, p);
  const text = (id) => r.derivation(a, p, id).replace(/<[^>]*>/g, "");
  assert.match(text("g3"), /max\(g1: 2\.5, g2: 3\.0\) \+ 1\.5 = 4\.5/);
  assert.match(text("g3"), /g4: 5\.0 − 2\.5 = 2\.5/);
  assert.match(text("g3"), /3\.0 − \(−0\.3\) = \+3\.3/);
  assert.match(text("g2"), /min\(g3: 2\.5 − 1\.5, Q2: 5\.0 − 0\.0\) = 1\.0/);
  for (const n of m.NETLIST) {
    for (const skew of [-1.5, 0, 1.5]) {
      const q = { ...p, skew };
      const s = r.derivation(m.analyze(m.NETLIST, q), q, n.id);
      assert.ok(!/− −|\+ −|NaN|Infinity/.test(s), `${n.id}: ${s}`);
    }
  }
});
