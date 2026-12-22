// Checks the breadth-first search figures against independent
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

/**
 * An independent hybrid search: expands level by level in the given
 * directions, discovering vertices as it goes, and counts every adjacency
 * entry it reads. Top-down reads each frontier vertex's whole list; bottom-up
 * has each unvisited vertex read its list up to its first frontier neighbour.
 */
function hybrid(n, edges, source, dirs) {
  const adj = Array.from({ length: n }, () => []);
  for (const [u, v] of edges) {
    adj[u].push(v);
    adj[v].push(u);
  }
  for (const a of adj) a.sort((x, y) => x - y);
  const dist = new Array(n).fill(-1);
  dist[source] = 0;
  let frontier = [source];
  let checks = 0;
  for (let i = 0; frontier.length; i++) {
    const next = [];
    if ((dirs[i] ?? "td") === "td") {
      for (const u of frontier)
        for (const v of adj[u]) {
          checks++;
          if (dist[v] < 0) {
            dist[v] = i + 1;
            next.push(v);
          }
        }
    } else {
      for (let v = 0; v < n; v++) {
        if (dist[v] >= 0) continue;
        for (const w of adj[v]) {
          checks++;
          if (dist[w] === i) {
            next.push(v);
            break;
          }
        }
      }
      for (const v of next) dist[v] = i + 1;
    }
    frontier = next;
  }
  return { dist, checks };
}

test("any choice of directions costs what a separate hybrid search counts", () => {
  for (let seed = 1; seed <= 150; seed++) {
    const rand = rng(1000 + seed);
    const n = 2 + Math.floor(rand() * 18);
    const g = m.randomGraph(rand, n, [0.1, 0.2, 0.4][seed % 3]);
    const lv = m.levelRun(g);
    const L = lv.levels.length;
    // every assignment for short searches, 40 random ones otherwise
    const assignments = [];
    if (L <= 6) for (let mask = 0; mask < 1 << L; mask++) assignments.push(lv.levels.map((_, i) => (mask >> i) & 1 ? "bu" : "td"));
    else for (let k = 0; k < 40; k++) assignments.push(lv.levels.map(() => (rand() < 0.5 ? "bu" : "td")));
    let best = Infinity;
    for (const dirs of assignments) {
      const h = hybrid(n, g.edges, g.source, dirs);
      assert.deepEqual(h.dist, lv.dist, `seed ${seed}: distances do not depend on direction`);
      assert.equal(m.totalChecks(lv, dirs), h.checks, `seed ${seed} ${dirs.join(",")}: total checks`);
      best = Math.min(best, h.checks);
    }
    if (L <= 6) assert.equal(m.totalChecks(lv, m.cheapestDirs(lv)), best, `seed ${seed}: cheapest per level is the minimum`);
  }
});

test("the trace table replays the queue: every vertex dequeued once, queue spans at most two layers", () => {
  for (let seed = 1; seed <= 100; seed++) {
    const rand = rng(5000 + seed);
    const g = m.randomGraph(rand, 2 + Math.floor(rand() * 14), 0.2);
    const q = m.queueRun(g);
    const rows = m.traceRows(q);
    assert.deepEqual(rows.map((x) => x.u), q.order, `seed ${seed}: dequeue order`);
    const found = rows.flatMap((x) => x.scan.filter((y) => y.found).map((y) => y.v));
    assert.deepEqual(found.sort((a, b) => a - b), q.dist.map((_, v) => v).filter((v) => v !== g.source).sort((a, b) => a - b), `seed ${seed}: each vertex discovered once`);
    for (const x of rows) {
      const ls = x.queue.map((v) => q.dist[v]);
      if (ls.length) assert.ok(ls[ls.length - 1] - ls[0] <= 1 && ls.every((l, i) => !i || l >= ls[i - 1]), `seed ${seed}: queue after ${x.u}`);
      assert.equal(x.scan.length, m.adjacency(g)[x.u].length, `seed ${seed}: ${x.u} scans its whole list`);
    }
  }
});

test("static presets draw the finished search; the chooser has one row of two buttons per level", () => {
  for (const preset of ["layers", "bipartite", "bottom-up"]) {
    const html = r.render({ preset });
    assert.match(html, new RegExp(`data-preset="${preset}"`));
    assert.ok(!/NaN|undefined/.test(html), `${preset}: no NaN or undefined in markup`);
  }
  const layers = r.render({ preset: "layers" });
  const s = r.initialState("layers");
  assert.deepEqual(r.counts(s), { tree: 9, same: 4, adjacent: 2 });
  assert.equal((layers.match(/<tr><td>/g) ?? []).length, s.graph.names.length, "one trace row per vertex");
  assert.equal((layers.match(/class="bfsl-halo"/g) ?? []).length > 2, true, "an odd cycle is drawn");
  assert.ok(!/<button/.test(layers), "the static figure has no controls");
  const cube = r.render({ preset: "bipartite" });
  assert.equal(r.counts(r.initialState("bipartite")).same, 0);
  assert.match(cube, /\{000, 011, 101, 110\} and \{001, 010, 100, 111\} is a bipartition/);
  assert.ok(!/<button/.test(cube));
  // the chooser: the note's numbers, and every control disabled until the script runs
  const st = r.initialState("bottom-up");
  assert.deepEqual(r.totals(st), { chosen: 62, td: 62, bu: 67, rule: 26, cheapest: 24 });
  const html = r.render({ preset: "bottom-up" });
  const buttons = html.match(/<button[^>]*>/g) ?? [];
  assert.equal(buttons.filter((b) => /bfsl-opt/.test(b)).length, 2 * st.lv.levels.length);
  assert.ok(buttons.every((b) => / disabled/.test(b)), "controls disabled at build time");
  assert.equal((html.match(/class="bfsl-rule"/g) ?? []).length, st.lv.levels.length, "one rule mark per level");
});

test("labels stay inside the drawing and clear of each other at desktop and phone sizes", () => {
  const states = [];
  for (const preset of ["layers", "bipartite", "bottom-up"]) states.push(r.initialState(preset));
  for (let seed = 1; seed <= 30; seed++) states.push(r.stateFor("layers", m.randomGraph(rng(seed), 10), seed));
  for (let seed = 1; seed <= 30; seed++) states.push(r.stateFor("bottom-up", m.randomGraph(rng(100 + seed), 20, 0.15), seed));
  for (const st of states) {
    const svgs = st.view === "level" ? st.lv.levels.map((_, k) => r.levelSvg({ ...st, focus: k })) : [r.finishedSvg(st)];
    assert.equal(new Set(st.graph.names).size, st.graph.names.length, "vertex names are distinct");
    for (const svg of svgs)
      for (const [k, what] of [[0, "desktop"], [1, "phone"]]) {
        const boxes = texts(svg, { "bfsl-name": r.FONT.name[k], "bfsl-long": r.FONT.long[k], "bfsl-small": r.FONT.small[k], "bfsl-band-label": r.FONT.band[k] });
        assert.deepEqual(overflow(boxes, viewBox(svg)), [], `${st.preset}/${st.seed} ${what}: label outside`);
        assert.deepEqual(overlaps(boxes, 1), [], `${st.preset}/${st.seed} ${what}: labels collide`);
        // a vertex name fits inside its circle
        for (const b of boxes.filter((x) => !/^L\d+$|^∞$/.test(x.label))) assert.ok(b.x2 - b.x1 <= 2 * st.R - 2, `${st.preset} ${what}: "${b.label}" wider than its vertex`);
      }
    // vertices do not touch
    for (let a = 0; a < st.xy.length; a++)
      for (let b = a + 1; b < st.xy.length; b++) assert.ok(Math.hypot(st.xy[a][0] - st.xy[b][0], st.xy[a][1] - st.xy[b][1]) > 2 * st.R + 6, `${st.preset}/${st.seed}: vertices ${a} and ${b} overlap`);
  }
});
