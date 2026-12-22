// Checks the series-parallel reduction figure. The final equivalent is checked
// against an independent relaxation solve of Kirchhoff's current law, and the
// topological series and parallel tests are checked against brute force: a
// replacement is legal exactly when it leaves the effective resistance between
// every pair of remaining nodes unchanged.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/series-parallel-reduce/model.ts");
const r = await load("components/series-parallel-reduce/render.ts");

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

const P = { x: 0, y: 0 };
const seg = [P, { x: 100, y: 0 }];
const mkRes = (id, a, b, ohms) => ({ id, a, b, ohms, segs: [seg], bodies: [seg], expr: { kind: "leaf", name: id } });
const mkNode = (id) => ({ id, label: id, wires: [], at: P });

/** A random ladder: series arms, shunts to B, some arms split in two and some branches doubled. */
function ladder(seed) {
  const R = rng(seed);
  const val = () => Math.round(10 + R() * 990);
  const nodes = [mkNode("A"), mkNode("B")];
  const res = [];
  let k = 0;
  let prev = "A";
  const rungs = 2 + Math.floor(R() * 4);
  for (let i = 0; i < rungs; i++) {
    let from = prev;
    if (R() < 0.4) {
      const mid = `m${i}`;
      nodes.push(mkNode(mid));
      res.push(mkRes(`R${++k}`, from, mid, val()));
      from = mid;
    }
    const n = `n${i}`;
    nodes.push(mkNode(n));
    res.push(mkRes(`R${++k}`, from, n, val()));
    if (R() < 0.3) res.push(mkRes(`R${++k}`, from, n, val()));
    res.push(mkRes(`R${++k}`, n, "B", val()));
    if (R() < 0.3) res.push(mkRes(`R${++k}`, n, "B", val()));
    prev = n;
  }
  return { nodes, res, terminals: ["A", "B"], next: k + 1 };
}

/** A random connected graph, which may hold bridges. */
function graph(seed) {
  const R = rng(seed);
  const n = 4 + Math.floor(R() * 4);
  const ids = ["A", "B", ...Array.from({ length: n - 2 }, (_, i) => `n${i}`)];
  const res = [];
  let k = 0;
  for (let i = 1; i < n; i++) res.push(mkRes(`R${++k}`, ids[Math.floor(R() * i)], ids[i], Math.round(10 + R() * 990)));
  const extra = 1 + Math.floor(R() * n);
  for (let e = 0; e < extra; e++) {
    const a = Math.floor(R() * n);
    let b = Math.floor(R() * n);
    if (a === b) b = (b + 1) % n;
    res.push(mkRes(`R${++k}`, ids[a], ids[b], Math.round(10 + R() * 990)));
  }
  return { nodes: ids.map(mkNode), res, terminals: ["A", "B"], next: k + 1 };
}

/** Effective resistance between A and B by Gauss-Seidel relaxation of KCL with V(A)=1, V(B)=0. */
function relaxation(net) {
  const v = new Map(net.nodes.map((x) => [x.id, 0.5]));
  v.set("A", 1);
  v.set("B", 0);
  for (let it = 0; it < 20000; it++) {
    let delta = 0;
    for (const x of net.nodes) {
      if (x.id === "A" || x.id === "B") continue;
      let gs = 0;
      let gv = 0;
      for (const e of net.res) {
        if (e.a === x.id && e.b !== x.id) (gs += 1 / e.ohms), (gv += v.get(e.b) / e.ohms);
        if (e.b === x.id && e.a !== x.id) (gs += 1 / e.ohms), (gv += v.get(e.a) / e.ohms);
      }
      if (!gs) continue;
      const nv = gv / gs;
      delta = Math.max(delta, Math.abs(nv - v.get(x.id)));
      v.set(x.id, nv);
    }
    if (delta < 1e-14) break;
  }
  let current = 0;
  for (const e of net.res) {
    if (e.a === "A") current += (1 - v.get(e.b)) / e.ohms;
    if (e.b === "A") current += (1 - v.get(e.a)) / e.ohms;
  }
  return 1 / current;
}

/** Effective resistance between every pair of the given nodes, from the grounded Laplacian's inverse. */
function pairwise(net, keep) {
  const ids = net.nodes.map((x) => x.id).filter((id) => net.res.some((e) => e.a === id || e.b === id));
  if (keep.some((k) => !ids.includes(k))) return null; // a kept node lost its last branch
  const ground = ids[0];
  const rest = ids.slice(1);
  const ix = new Map(rest.map((id, i) => [id, i]));
  const n = rest.length;
  const L = Array.from({ length: n }, () => new Array(n).fill(0));
  for (const e of net.res) {
    const i = ix.get(e.a);
    const j = ix.get(e.b);
    const g = 1 / e.ohms;
    if (i !== undefined) L[i][i] += g;
    if (j !== undefined) L[j][j] += g;
    if (i !== undefined && j !== undefined) (L[i][j] -= g), (L[j][i] -= g);
  }
  // Gauss-Jordan inverse.
  const A = L.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let q = c + 1; q < n; q++) if (Math.abs(A[q][c]) > Math.abs(A[p][c])) p = q;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]];
    const d = A[c][c];
    for (let k = 0; k < 2 * n; k++) A[c][k] /= d;
    for (let q = 0; q < n; q++) {
      if (q === c || !A[q][c]) continue;
      const f = A[q][c];
      for (let k = 0; k < 2 * n; k++) A[q][k] -= f * A[c][k];
    }
  }
  const inv = (a, b) => (a === ground || b === ground ? 0 : A[ix.get(a)][n + ix.get(b)]);
  const out = [];
  for (let i = 0; i < keep.length; i++) for (let j = i + 1; j < keep.length; j++) {
    const [a, b] = [keep[i], keep[j]];
    out.push(inv(a, a) + inv(b, b) - 2 * inv(a, b));
  }
  return out;
}

const close = (x, y) => Math.abs(x - y) <= 1e-10 * Math.max(1, Math.abs(y));
const sameAll = (xs, ys) => Boolean(xs) && Boolean(ys) && xs.length === ys.length && xs.every((x, i) => close(x, ys[i]));

/** Forces a series replacement: drop both, join their far ends with the sum. */
function forceSeries(net, ra, rb, n) {
  const p = ra.a === n ? ra.b : ra.a;
  const q = rb.a === n ? rb.b : rb.a;
  return { ...net, res: [...net.res.filter((x) => x !== ra && x !== rb), mkRes("X", p, q, ra.ohms + rb.ohms)] };
}
function forceParallel(net, ra, rb) {
  return { ...net, res: [...net.res.filter((x) => x !== ra && x !== rb), mkRes("X", ra.a, ra.b, (ra.ohms * rb.ohms) / (ra.ohms + rb.ohms))] };
}

const networks = [
  ...Array.from({ length: 150 }, (_, i) => ladder(i + 1)),
  ...Array.from({ length: 150 }, (_, i) => graph(1000 + i)),
];

test("series and parallel legality match brute-force electrical equivalence", () => {
  let legalSeries = 0;
  let legalParallel = 0;
  let checked = 0;
  for (const net of networks) {
    for (let i = 0; i < net.res.length; i++) for (let j = i + 1; j < net.res.length; j++) {
      const ra = net.res[i];
      const rb = net.res[j];
      const common = [ra.a, ra.b].filter((x) => x === rb.a || x === rb.b);
      const sc = m.seriesCheck(net, ra, rb).ok;
      if (common.length === 1 && !net.terminals.includes(common[0])) {
        const n = common[0];
        const keep = net.nodes.map((x) => x.id).filter((x) => x !== n);
        const before = pairwise(net, keep);
        const after = pairwise({ ...forceSeries(net, ra, rb, n), nodes: net.nodes }, keep);
        assert.equal(sc, sameAll(before, after), `series ${ra.id},${rb.id} in net with ${net.res.length} resistors`);
        checked++;
      } else {
        // Sharing no node, both nodes, or a terminal: never series by definition.
        assert.equal(sc, false);
      }
      if (sc) legalSeries++;
      const pc = m.parallelCheck(net, ra, rb).ok;
      const keep = net.nodes.map((x) => x.id);
      assert.equal(pc, sameAll(pairwise(net, keep), pairwise(forceParallel(net, ra, rb), keep)), `parallel ${ra.id},${rb.id}`);
      if (pc) legalParallel++;
    }
  }
  assert.ok(legalSeries > 50 && legalParallel > 50 && checked > 300, `${legalSeries} series, ${legalParallel} parallel, ${checked} checked`);
});

test("reducing a ladder to one resistor gives the nodal-analysis equivalent", () => {
  for (let i = 0; i < 150; i++) {
    let net = ladder(i + 1);
    const want = relaxation(net);
    assert.ok(close(m.equivalent(net), want), `MNA ${m.equivalent(net)} vs relaxation ${want}`);
    const R = rng(77 + i);
    for (let moves = m.legalMoves(net); moves.length; moves = m.legalMoves(net)) {
      const mv = moves[Math.floor(R() * moves.length)];
      net = m.combine(net, mv.r, mv.s, mv.kind).net;
      assert.ok(close(m.equivalent(net), want));
    }
    assert.equal(net.res.length, 1, "a ladder always reduces to one resistor");
    assert.ok(close(net.res[0].ohms, want));
  }
});

test("the presets: the ladder reduces fully, the bridge gets stuck after one step", () => {
  let net = m.presets.ladder.net;
  while (m.legalMoves(net).length) {
    const mv = m.legalMoves(net)[0];
    net = m.combine(net, mv.r, mv.s, mv.kind).net;
  }
  assert.equal(net.res.length, 1);
  assert.ok(close(net.res[0].ohms, relaxation(m.presets.ladder.net)));
  const bridge = m.presets.bridge.net;
  const first = m.legalMoves(bridge);
  assert.deepEqual(first.map((x) => [x.r, x.s, x.kind]), [["R4", "R6", "parallel"]]);
  const after = m.combine(bridge, "R4", "R6", "parallel").net;
  assert.equal(m.legalMoves(after).length, 0);
  assert.ok(close(m.equivalent(after), relaxation(bridge)));
  // An illegal request changes nothing.
  assert.equal(m.combine(m.presets.ladder.net, "R1", "R3", "series"), null);
});

test("render returns the finished figure with its controls disabled", () => {
  for (const preset of ["ladder", "bridge"]) {
    const html = r.render({ preset });
    assert.match(html, /^<figure class="series-parallel-reduce"/);
    for (const name of ["series", "parallel", "undo", "restart"]) assert.match(html, new RegExp(`<button type="button" name="${name}" disabled>`));
    assert.match(html, /<select name="preset" disabled>/);
    assert.equal((html.match(/class="spr-res[ "]/g) || []).length, m.presets[preset].net.res.length);
    assert.match(html, /R<sub>AB<\/sub> = /);
  }
});
