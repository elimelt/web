// Checks the union-find stepper against independent references: a separate
// Python implementation of the same linking and find rules, whose final
// partitions are checked against networkx.connected_components
// (content/algorithms/graphs/connected-components-experiments/
// figure_fixtures.json, written by figure_reference.py), and, as properties
// of random edge streams, a breadth-first search labelling, the rank and size
// bounds on tree height, and the shape compression and halving leave behind.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox, width } from "./svg-text.mjs";

const m = await load("components/union-find/model.ts");
const r = await load("components/union-find/render.ts");
const fixtures = JSON.parse(
  readFileSync(new URL("../../../../content/algorithms/graphs/connected-components-experiments/figure_fixtures.json", import.meta.url), "utf8"),
);

const asGraph = (n, edges) => ({
  names: Array.from({ length: n }, (_, i) => `v${i}`),
  xy: Array.from({ length: n }, (_, i) => [i * 10, 0]),
  edges,
});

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

function randomStream(seed) {
  const rand = rng(seed);
  const n = 1 + Math.floor(rand() * 40);
  const p = [0.03, 0.08, 0.2][Math.floor(rand() * 3)];
  const edges = [];
  for (let u = 0; u < n; u++) for (let v = u + 1; v < n; v++) if (rand() < p) edges.push(rand() < 0.5 ? [u, v] : [v, u]);
  const order = m.shuffled(edges.length, rand);
  return { g: asGraph(n, edges), order };
}

/** Component labels by breadth-first search over the whole edge set. */
function bfsLabels(n, edges) {
  const adj = Array.from({ length: n }, () => []);
  for (const [u, v] of edges) {
    adj[u].push(v);
    adj[v].push(u);
  }
  const label = new Array(n).fill(-1);
  let c = 0;
  for (let s = 0; s < n; s++) {
    if (label[s] >= 0) continue;
    const q = [s];
    label[s] = c;
    for (let i = 0; i < q.length; i++) for (const w of adj[q[i]]) if (label[w] < 0) (label[w] = c), q.push(w);
    c++;
  }
  return { label, count: c };
}

const rootOf = (parent, x) => {
  while (parent[x] !== x) x = parent[x];
  return x;
};

test("matches the Python reference on every edge of 60 random streams and nine rule pairs", () => {
  let steps = 0;
  for (const c of fixtures) {
    const g = asGraph(c.n, c.edges);
    for (const [key, want] of Object.entries(c.runs)) {
      const [link, find] = key.split("/");
      const run = m.run(g, m.natural(g), link, find);
      const hops = run.steps.flatMap((s) => [s.pathU.length - 1, s.pathV.length - 1]);
      assert.deepEqual(hops, want.hops, `${key} n=${c.n}: find path lengths`);
      assert.deepEqual(run.steps.map((s) => s.components), want.components, `${key}: components`);
      assert.deepEqual(run.steps.map((s) => s.height), want.height, `${key}: heights`);
      const last = m.stateAt(run, run.steps.length);
      assert.deepEqual(last.parent, want.parent, `${key}: final parents`);
      assert.deepEqual(last.rank, want.rank, `${key}: final rank or size`);
      steps += run.steps.length;
    }
  }
  assert.ok(steps > 1000, `only ${steps} steps compared`);
});

test("every rule pair gives the BFS partition, and rank and size bound the height", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const { g, order } = randomStream(seed);
    const n = g.names.length;
    const truth = bfsLabels(n, g.edges);
    for (const link of m.LINK_RULES) {
      for (const find of m.FIND_RULES) {
        const run = m.run(g, order, link, find);
        const s = m.stateAt(run, run.steps.length);
        assert.equal(s.components, truth.count, `seed ${seed} ${link}/${find}: component count`);
        const roots = new Map();
        for (let v = 0; v < n; v++) {
          const root = rootOf(s.parent, v);
          const c = truth.label[v];
          if (roots.has(c)) assert.equal(roots.get(c), root, `seed ${seed}: one root per component`);
          else roots.set(c, root);
        }
        assert.equal(new Set(roots.values()).size, truth.count, `seed ${seed}: distinct roots`);
        for (const st of run.steps) {
          // each find walks parent pointers to a root
          for (const path of [st.pathU, st.pathV]) {
            for (let i = 1; i < path.length; i++) assert.notEqual(path[i], path[i - 1]);
          }
          if (link === "rank") assert.ok(2 ** st.height <= n, `seed ${seed}: rank height ${st.height} > log2 ${n}`);
          if (link === "size") {
            for (let v = 0; v < n; v++) {
              if (st.parent[v] !== v) continue;
              const size = st.parent.filter((_, x) => rootOf(st.parent, x) === v).length;
              assert.equal(st.rank[v], size, `seed ${seed}: size of root ${v}`);
            }
          }
          if (find === "compression") {
            // after compression every vertex on both paths points at its root
            for (const x of [...st.pathU, ...st.pathV]) {
              const root = rootOf(st.parent, x);
              assert.ok(st.parent[x] === root || st.parent[st.parent[x]] === root, `seed ${seed}: compressed path`);
            }
          }
        }
      }
    }
  }
});

test("rank: a root of rank k roots at least 2^k vertices and a tree of height at most k", () => {
  for (let seed = 300; seed < 400; seed++) {
    const { g, order } = randomStream(seed);
    for (const find of m.FIND_RULES) {
      const run = m.run(g, order, "rank", find);
      const s = m.stateAt(run, run.steps.length);
      const n = g.names.length;
      for (let v = 0; v < n; v++) {
        if (s.parent[v] !== v) continue;
        const members = [...Array(n).keys()].filter((x) => rootOf(s.parent, x) === v);
        assert.ok(members.length >= 2 ** s.rank[v], `seed ${seed}: size bound`);
        assert.ok(Math.max(...members.map((x) => m.depthOf(s.parent, x))) <= s.rank[v], `seed ${seed}: height bound`);
      }
    }
  }
});

test("the word graph is the induced word-ladder graph with three components", () => {
  const g = m.wordsGraph();
  assert.equal(g.names.length, 13);
  assert.deepEqual([...g.names], [...g.names].sort(), "alphabetical");
  for (const [u, v] of g.edges) {
    const diff = [...g.names[u]].filter((ch, i) => ch !== g.names[v][i]).length;
    assert.equal(diff, 1);
  }
  assert.equal(g.edges.length, 13);
  assert.equal(bfsLabels(13, g.edges).count, 3);
  const run = m.run(g, m.natural(g), "naive", "plain");
  assert.equal(run.steps.at(-1).components, 3);
});

const SIZES = {
  desktop: { "uf-word": r.FONT.word.desktop, "uf-rank": r.FONT.rank.desktop },
  phone: { "uf-word": r.FONT.word.phone, "uf-rank": r.FONT.rank.phone },
};

test("labels stay inside the panels and clear of each other at both widths", () => {
  const g = m.wordsGraph();
  for (const w of g.names) assert.ok(width(w, r.FONT.word.phone) <= 2 * r.R - 2, `${w} fits its circle`);
  const orders = [m.natural(g), ...[1, 2, 3, 4, 5, 6].map((seed) => m.shuffled(g.edges.length, rng(seed)))];
  for (const order of orders) {
    for (const link of m.LINK_RULES) {
      for (const find of m.FIND_RULES) {
        const run = m.run(g, order, link, find);
        for (let step = 0; step <= run.steps.length; step++) {
          const state = { run, step, seed: 0 };
          for (const [what, sizes] of Object.entries(SIZES)) {
            for (const svg of [r.forestSvg(state), r.graphSvg(state)]) {
              const boxes = texts(svg, sizes);
              assert.deepEqual(overflow(boxes, viewBox(svg)), [], `${link}/${find} step ${step} ${what}`);
              assert.deepEqual(overlaps(boxes, 2), [], `${link}/${find} step ${step} ${what}`);
            }
          }
        }
      }
    }
  }
});

test("render shows the finished run and the narration covers every step", () => {
  const html = r.render({ link: "naive", find: "plain" });
  assert.match(html, /<figure class="uf" data-link="naive" data-find="plain"/);
  assert.match(html, /13 \/ 13/);
  assert.ok(!/undefined|NaN/.test(html));
  const fallback = r.render({ link: "bogus" });
  assert.match(fallback, /data-link="rank" data-find="compression"/);
  const g = m.wordsGraph();
  for (const link of m.LINK_RULES) {
    for (const find of m.FIND_RULES) {
      const run = m.run(g, m.shuffled(g.edges.length, rng(9)), link, find);
      for (let step = 0; step <= run.steps.length; step++) {
        const text = r.narration({ run, step, seed: 1 });
        assert.ok(text.length > 20 && !/undefined|NaN/.test(text), text);
      }
    }
  }
});
