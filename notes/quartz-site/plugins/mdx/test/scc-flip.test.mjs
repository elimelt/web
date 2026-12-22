// Checks the SCC flip model: Tarjan's components against Kosaraju's
// two-pass algorithm written here, on random graphs and on every single-edge
// reversal of the figure's graph; the condensation is acyclic and its layers
// put every edge's head to the right of its tail; and Tarjan emits components
// in reverse topological order.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/scc-flip/model.ts");
const r = await load("components/scc-flip/render.ts");

function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

// Reference: Kosaraju-Sharir, recursive, on adjacency sets.
function kosaraju(n, edges) {
  const fwd = Array.from({ length: n }, () => []);
  const rev = Array.from({ length: n }, () => []);
  for (const [u, v] of edges) {
    fwd[u].push(v);
    rev[v].push(u);
  }
  const seen = new Array(n).fill(false);
  const order = [];
  const dfs1 = (v) => {
    seen[v] = true;
    for (const w of fwd[v]) if (!seen[w]) dfs1(w);
    order.push(v);
  };
  for (let v = 0; v < n; v++) if (!seen[v]) dfs1(v);
  const comp = new Array(n).fill(-1);
  let k = 0;
  const dfs2 = (v) => {
    comp[v] = k;
    for (const w of rev[v]) if (comp[w] < 0) dfs2(w);
  };
  for (let i = n - 1; i >= 0; i--) if (comp[order[i]] < 0) dfs2(order[i]), k++;
  return comp;
}

// Two labellings describe the same partition when they agree on every pair.
function samePartition(a, b) {
  for (let i = 0; i < a.length; i++) for (let j = 0; j < a.length; j++) if ((a[i] === a[j]) !== (b[i] === b[j])) return false;
  return true;
}

function checkDag(s, edges) {
  const cd = m.condense(s, edges);
  for (const [a, b] of cd.edges) {
    assert.notEqual(a, b);
    assert.ok(cd.layer[b] > cd.layer[a], "layers increase along every condensation edge");
    assert.ok(a > b, "Tarjan numbers a component after every component it reaches");
  }
  // Kahn's algorithm consumes every node exactly when the graph is acyclic.
  const k = s.members.length;
  const indeg = new Array(k).fill(0);
  for (const [, b] of cd.edges) indeg[b]++;
  const queue = [...Array(k).keys()].filter((c) => indeg[c] === 0);
  let seen = 0;
  while (queue.length) {
    const c = queue.pop();
    seen++;
    for (const [a, b] of cd.edges) if (a === c && --indeg[b] === 0) queue.push(b);
  }
  assert.equal(seen, k, "condensation is a DAG");
}

test("Tarjan agrees with Kosaraju on random graphs, and the condensation is a DAG", () => {
  const rand = rng(3);
  for (let t = 0; t < 600; t++) {
    const n = 1 + Math.floor(rand() * 14);
    const p = rand() * 0.35;
    const edges = [];
    for (let u = 0; u < n; u++) for (let v = 0; v < n; v++) if (u !== v && rand() < p) edges.push([u, v]);
    const s = m.tarjan(n, edges);
    assert.ok(samePartition(s.comp, kosaraju(n, edges)), `n=${n} edges=${JSON.stringify(edges)}`);
    assert.equal(s.members.flat().length, n);
    checkDag(s, edges);
  }
});

test("every reversal of one or two edges of the figure's graph", () => {
  const g = m.GRAPH;
  const n = g.names.length;
  const s0 = m.tarjan(n, g.edges);
  assert.deepEqual(m.nontrivial(s0).map((x) => x.map((v) => g.names[v]).join("")).sort(), ["abc", "def", "ghi"]);
  for (let i = 0; i < g.edges.length; i++) {
    const once = m.flip(g.edges, i);
    const s1 = m.tarjan(n, once);
    assert.ok(samePartition(s1.comp, kosaraju(n, once)));
    checkDag(s1, once);
    const { merged, split } = m.change(s0, s1);
    // A reversal either merges, splits or does nothing, and the reference partitions say which.
    const before = new Set(s0.members.map((x) => x.join()));
    const after = new Set(s1.members.map((x) => x.join()));
    if (!merged.length && !split.length) assert.deepEqual([...before].sort(), [...after].sort());
    for (let j = i + 1; j < g.edges.length; j++) {
      const twice = m.flip(once, j);
      const s2 = m.tarjan(n, twice);
      assert.ok(samePartition(s2.comp, kosaraju(n, twice)));
      checkDag(s2, twice);
    }
  }
  // c -> d reversed joins the first two triangles through b -> e -> f -> d -> c.
  const cd = g.edges.findIndex(([u, v]) => g.names[u] === "c" && g.names[v] === "d");
  const merged = m.tarjan(n, m.flip(g.edges, cd));
  assert.deepEqual(m.nontrivial(merged).map((x) => x.length).sort(), [3, 6]);
  // Reversing a triangle edge splits that triangle into single vertices.
  const ab = g.edges.findIndex(([u, v]) => g.names[u] === "a" && g.names[v] === "b");
  const split = m.change(s0, m.tarjan(n, m.flip(g.edges, ab)));
  assert.deepEqual(split.split.map((x) => x.map((v) => g.names[v]).join("")), ["abc"]);
});

test("colours stay with the components that keep most of their vertices", () => {
  const g = m.GRAPH;
  const n = g.names.length;
  const s0 = m.tarjan(n, g.edges);
  const c0 = r.colours(s0);
  const prev = r.vertexColours(s0, c0);
  const named = (s, col) => Object.fromEntries(s.members.map((mm, i) => [mm.map((v) => g.names[v]).join(""), col[i]]));
  assert.deepEqual(named(s0, c0), { abc: "blue", def: "orange", ghi: "green" });
  const ab = g.edges.findIndex(([u, v]) => g.names[u] === "a" && g.names[v] === "b");
  const s1 = m.tarjan(n, m.flip(g.edges, ab));
  const c1 = named(s1, r.colours(s1, prev));
  assert.equal(c1.def, "orange");
  assert.equal(c1.ghi, "green");
  assert.equal(c1.a, null);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="scc-flip"/);
  assert.equal((html.match(/data-edge="/g) || []).length, m.GRAPH.edges.length);
  assert.doesNotMatch(html, /tabindex/, "edges become focusable only once the script runs");
  assert.match(html, /3 components: \{a, b, c\}, \{d, e, f\}, \{g, h, i\}/);
  assert.match(html, /2 edges, all pointing right/);
  assert.equal((html.match(/class="scc-flip-cnode/g) || []).length, 3);
  assert.doesNotMatch(html, /undefined|NaN/);
});
