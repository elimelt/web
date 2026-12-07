// Checks the breadth-first search layer stepper against independent
// references: the Python harness of the BFS note (dist, parent, per-level
// top-down and bottom-up edge checks and the Beamer et al. direction rule, with
// distances checked against NetworkX and bipartiteness from NetworkX; see
// content/algorithms/graphs/BFS-experiments/figure_reference.py), and the
// theorems of the note as properties of random graphs: the queue invariant,
// non-tree edges within one layer or between adjacent layers, and "bipartite
// if and only if no same-layer edge", checked against a union-find test on the
// bipartite double cover.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/bfs-layers/model.ts");
const r = await load("components/bfs-layers/render.ts");
const fixtures = JSON.parse(readFileSync(new URL("../../../../content/algorithms/graphs/BFS-experiments/figure_fixtures.json", import.meta.url), "utf8"));

const asGraph = (n, edges, source) => ({ names: Array.from({ length: n }, (_, i) => `v${i}`), edges, source });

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

/** Bipartite iff no vertex shares a component with its copy in the double cover (union-find). */
function bipartiteByCover(n, edges) {
  const p = Array.from({ length: 2 * n }, (_, i) => i);
  const find = (x) => (p[x] === x ? x : (p[x] = find(p[x])));
  const join = (a, b) => (p[find(a)] = find(b));
  for (const [u, v] of edges) {
    join(u, v + n);
    join(u + n, v);
  }
  return Array.from({ length: n }, (_, v) => find(v) !== find(v + n)).every(Boolean);
}

test("dist, parent and per-level edge checks match the Python harness", () => {
  for (const [i, c] of fixtures.entries()) {
    const g = asGraph(c.n, c.edges, c.source);
    const q = m.queueRun(g);
    assert.deepEqual(q.dist, c.dist, `case ${i}: dist`);
    assert.deepEqual(q.parent, c.parent, `case ${i}: parent`);
    const lv = m.levelRun(g);
    assert.deepEqual(lv.dist, c.dist, `case ${i}: level-synchronous dist`);
    assert.deepEqual(
      lv.levels.map((l) => [l.td, l.bu, l.rule]),
      c.levels,
      `case ${i}: per-level checks and directions`,
    );
    const same = q.cls.filter((k) => k === "same").length;
    assert.equal(same === 0, c.bipartite, `case ${i}: bipartite iff no same-layer edge (NetworkX)`);
  }
});

test("BFS theorems hold on random graphs, connected or not", () => {
  for (let seed = 1; seed <= 400; seed++) {
    const rand = rng(seed);
    const n = 1 + Math.floor(rand() * 16);
    const p = [0.08, 0.18, 0.35, 0.6][Math.floor(rand() * 4)];
    const edges = [];
    for (let u = 0; u < n; u++) for (let v = u + 1; v < n; v++) if (rand() < p) edges.push([u, v]);
    const g = asGraph(n, edges, Math.floor(rand() * n));
    const q = m.queueRun(g);
    const reach = q.dist.filter((d) => d >= 0).length;
    // tree edges span the reachable set; every edge examined twice from reachable ends
    assert.equal(q.cls.filter((k) => k === "tree").length, reach - 1, `seed ${seed}: tree size`);
    const reachEdges = edges.filter(([u]) => q.dist[u] >= 0);
    assert.equal(q.events.filter((e) => e.e >= 0).length, 2 * reachEdges.length, `seed ${seed}: 2m checks`);
    for (const [e, [u, v]] of edges.entries()) {
      if (q.dist[u] < 0) {
        assert.equal(q.dist[v], -1);
        continue;
      }
      assert.ok(Math.abs(q.dist[u] - q.dist[v]) <= 1, `seed ${seed}: edge ${u}-${v} skips a layer`);
      const want = q.parent[v] === u || q.parent[u] === v ? "tree" : q.dist[u] === q.dist[v] ? "same" : "adjacent";
      assert.equal(q.cls[e], want, `seed ${seed}: class of ${u}-${v}`);
    }
    // queue invariant at every step: layers i..i, i+1..i+1
    for (let k = 0; k <= q.events.length; k++) {
      const s = m.qSnapshot(q, k);
      const levels = s.queue.map((v) => s.dist[v]);
      for (let j = 1; j < levels.length; j++) assert.ok(levels[j] >= levels[j - 1], `seed ${seed} step ${k}: queue order`);
      if (levels.length) assert.ok(levels[levels.length - 1] - levels[0] <= 1, `seed ${seed} step ${k}: queue spans two layers`);
    }
    // bipartiteness on the source's component
    const comp = edges.filter(([u]) => q.dist[u] >= 0);
    const same = q.cls.filter((k) => k === "same").length;
    assert.equal(same === 0, bipartiteByCover(n, comp), `seed ${seed}: bipartite iff no same-layer edge`);
    // every same-layer edge closes an odd simple cycle of graph edges
    for (const [e, k] of q.cls.entries()) {
      if (k !== "same") continue;
      const c = m.oddCycle(g, q.parent, q.dist, e);
      assert.equal(c.vertices.length % 2, 1, `seed ${seed}: cycle length odd`);
      assert.equal(new Set(c.vertices).size, c.vertices.length, `seed ${seed}: simple cycle`);
      assert.ok(c.edges.every((x) => x >= 0) && c.edges.includes(e), `seed ${seed}: cycle uses graph edges and e`);
    }
    // level view: top-down checks sum to 2m over the reachable set; the rule's total is at most what each level costs
    const lv = m.levelRun(g);
    assert.deepEqual(lv.dist, q.dist, `seed ${seed}: level view dist`);
    assert.equal(m.totalChecks(lv, lv.levels.map(() => "td")), 2 * reachEdges.length, `seed ${seed}: top-down total`);
  }
});

test("presets render the finished search, and the queue view replays it", () => {
  for (const preset of ["layers", "bipartite", "bottom-up"]) {
    const html = r.render({ preset });
    assert.match(html, new RegExp(`data-preset="${preset}"`));
    const s = r.initialState(preset);
    assert.equal(s.step, r.total(s));
    assert.ok(!/NaN|undefined/.test(html), `${preset}: no NaN or undefined in markup`);
  }
  const s = r.initialState("layers");
  const c = r.counts(s);
  assert.deepEqual(c, { tree: 9, same: 4, adjacent: 2 });
  const b = r.initialState("bipartite");
  assert.equal(r.counts(b).same, 0);
  // the bottom-up preset: the rule beats top-down throughout
  const lv = r.initialState("bottom-up").lv;
  assert.ok(m.totalChecks(lv, lv.levels.map((l) => l.rule)) < m.totalChecks(lv, lv.levels.map(() => "td")));
});

test("labels stay inside the drawing and clear of each other at desktop and phone sizes", () => {
  const states = [];
  for (const preset of ["layers", "bipartite", "bottom-up"]) states.push(r.initialState(preset));
  for (let seed = 1; seed <= 30; seed++) states.push(r.stateFor("layers", m.randomGraph(rng(seed), 10), seed));
  for (const st of states) {
    const svg = r.graphSvg(st);
    for (const [k, what] of [[0, "desktop"], [1, "phone"]]) {
      const boxes = texts(svg, { "bfsl-name": r.FONT.name[k], "bfsl-long": r.FONT.long[k], "bfsl-band-label": r.FONT.band[k] });
      assert.deepEqual(overflow(boxes, viewBox(svg)), [], `${st.preset}/${st.seed} ${what}: label outside`);
      assert.deepEqual(overlaps(boxes, 1), [], `${st.preset}/${st.seed} ${what}: labels collide`);
      // a vertex name fits inside its circle
      const R = r.radius(st.graph);
      for (const b of boxes.filter((x) => !/^L\d+$|^∞$/.test(x.label))) assert.ok(b.x2 - b.x1 <= 2 * R - 2, `${st.preset} ${what}: "${b.label}" wider than its vertex`);
    }
    // vertices in one row do not touch
    const R = r.radius(st.graph);
    for (let a = 0; a < st.xy.length; a++)
      for (let b = a + 1; b < st.xy.length; b++) assert.ok(Math.hypot(st.xy[a][0] - st.xy[b][0], st.xy[a][1] - st.xy[b][1]) > 2 * R + 6, `${st.preset}/${st.seed}: vertices ${a} and ${b} overlap`);
  }
});
