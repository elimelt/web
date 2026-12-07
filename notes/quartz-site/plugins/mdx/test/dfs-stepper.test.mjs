// Checks the depth-first search stepper against independent references: a
// textbook recursive DFS in Python, itself checked against NetworkX's
// preorder and postorder (content/algorithms/graphs/DFS-experiments/
// figure_fixtures.json, written by figure_reference.py), and the theorems of
// the depth-first search section of CLRS, as properties of random graphs: the
// parenthesis theorem, the white-path theorem, the edge-class
// characterisations, and "acyclic if and only if no back edge".
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox, width } from "./svg-text.mjs";

const m = await load("components/dfs-stepper/model.ts");
const r = await load("components/dfs-stepper/render.ts");
const fixtures = JSON.parse(readFileSync(new URL("../../../../content/algorithms/graphs/DFS-experiments/figure_fixtures.json", import.meta.url), "utf8"));

const asGraph = (n, edges, directed) => ({
  names: Array.from({ length: n }, (_, i) => `v${i}`),
  xy: Array.from({ length: n }, (_, i) => [i * 10, 0]),
  edges,
  directed,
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

/** Random graphs with self loops and antiparallel pairs, n from 1 to 12. */
function randomCase(seed) {
  const rand = rng(seed);
  const directed = rand() < 0.7;
  const n = 1 + Math.floor(rand() * 12);
  const p = [0.08, 0.15, 0.3, 0.5][Math.floor(rand() * 4)];
  const edges = [];
  for (let u = 0; u < n; u++) {
    for (let v = directed ? 0 : u; v < n; v++) {
      if (u === v ? rand() < 0.04 : rand() < p) edges.push([u, v]);
    }
  }
  for (let i = edges.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [edges[i], edges[j]] = [edges[j], edges[i]];
  }
  return asGraph(n, edges, directed);
}

const isAncestor = (parent, a, b) => {
  // a is a (non-strict) ancestor of b in the DFS forest
  for (let v = b; v >= 0; v = parent[v]) if (v === a) return true;
  return false;
};

/** Independent acyclicity test (Kahn's algorithm; undirected: a forest check by union-find). */
function hasCycle(g) {
  const n = g.names.length;
  if (!g.directed) {
    const p = Array.from({ length: n }, (_, i) => i);
    const find = (x) => (p[x] === x ? x : (p[x] = find(p[x])));
    for (const [u, v] of g.edges) {
      const a = find(u);
      const b = find(v);
      if (a === b) return true;
      p[a] = b;
    }
    return false;
  }
  const indeg = new Array(n).fill(0);
  for (const [, v] of g.edges) indeg[v]++;
  const q = indeg.map((d, v) => (d === 0 ? v : -1)).filter((v) => v >= 0);
  let seen = 0;
  while (q.length) {
    const u = q.pop();
    seen++;
    for (const [a, b] of g.edges) if (a === u && --indeg[b] === 0) q.push(b);
  }
  return seen < n;
}

test("fixtures cover every edge class, self loops and undirected graphs", () => {
  assert.ok(fixtures.cases.length >= 200);
  assert.ok(fixtures.networkx_checked, "the reference was checked against NetworkX");
  for (const c of ["tree", "back", "forward", "cross"]) {
    assert.ok(fixtures.cases.filter((k) => k.cls.includes(c)).length > 20, c);
  }
  assert.ok(fixtures.cases.some((k) => k.edges.some(([u, v]) => u === v)));
  assert.ok(fixtures.cases.filter((k) => !k.directed).length > 50);
});

test("times, parents and edge classes match the recursive Python DFS", () => {
  for (const [i, c] of fixtures.cases.entries()) {
    const run = m.run(asGraph(c.n, c.edges, c.directed));
    assert.deepEqual(run.d, c.d, `case ${i} d`);
    assert.deepEqual(run.f, c.f, `case ${i} f`);
    assert.deepEqual(run.parent, c.parent, `case ${i} parent`);
    assert.deepEqual(run.cls, c.cls, `case ${i} classes`);
  }
});

test("parenthesis theorem: intervals are disjoint or nested, nested exactly for descendants", () => {
  for (let seed = 1; seed <= 400; seed++) {
    const g = randomCase(seed);
    const { d, f, parent } = m.run(g);
    const n = g.names.length;
    const times = [...d, ...f].sort((a, b) => a - b);
    assert.deepEqual(times, Array.from({ length: 2 * n }, (_, i) => i + 1), `seed ${seed}: times are 1..2n`);
    for (let u = 0; u < n; u++) {
      assert.ok(d[u] < f[u]);
      for (let v = 0; v < n; v++) {
        if (u === v) continue;
        const disjoint = f[u] < d[v] || f[v] < d[u];
        const vInU = d[u] < d[v] && f[v] < f[u];
        const uInV = d[v] < d[u] && f[u] < f[v];
        assert.ok(disjoint || vInU || uInV, `seed ${seed}: intervals of ${u} and ${v} overlap`);
        assert.equal(vInU, isAncestor(parent, u, v), `seed ${seed}: nesting of ${v} in ${u}`);
      }
    }
  }
});

test("white-path theorem: v descends from u iff a path of then-white vertices led from u to v", () => {
  for (let seed = 1; seed <= 400; seed++) {
    const g = randomCase(seed);
    const { d, parent } = m.run(g);
    const n = g.names.length;
    const adj = m.adjacency(g);
    for (let u = 0; u < n; u++) {
      // at time d[u] the white vertices are exactly those discovered later
      const reach = new Set([u]);
      const stack = [u];
      while (stack.length) {
        const x = stack.pop();
        for (const [, y] of adj[x]) {
          if (d[y] > d[u] && !reach.has(y)) {
            reach.add(y);
            stack.push(y);
          }
        }
      }
      for (let v = 0; v < n; v++) assert.equal(reach.has(v), isAncestor(parent, u, v), `seed ${seed}: white path ${u} to ${v}`);
    }
  }
});

test("edge classes follow from the intervals; undirected graphs have only tree and back edges", () => {
  for (let seed = 1; seed <= 400; seed++) {
    const g = randomCase(seed);
    const { d, f, parent, cls } = m.run(g);
    g.edges.forEach(([a, b], e) => {
      // the end that examined the edge first is the one discovered... for an
      // undirected edge, orient it from descendant to ancestor or parent to child
      let [u, v] = [a, b];
      if (!g.directed && cls[e] === "tree" && parent[u] === v) [u, v] = [v, u];
      if (!g.directed && cls[e] === "back" && d[u] < d[v]) [u, v] = [v, u];
      const expect =
        cls[e] === "tree"
          ? parent[v] === u
          : cls[e] === "back"
            ? isAncestor(parent, v, u)
            : cls[e] === "forward"
              ? isAncestor(parent, u, v) && parent[v] !== u
              : f[v] < d[u];
      assert.ok(expect, `seed ${seed}: edge ${a}-${b} classified ${cls[e]}`);
      if (!g.directed) assert.ok(cls[e] === "tree" || cls[e] === "back", `seed ${seed}: undirected ${cls[e]} edge`);
    });
    assert.equal(cls.includes("back"), hasCycle(g), `seed ${seed}: back edge iff cycle`);
  }
});

test("replay: snapshots reach the final state, the stack is the grey path, cycles close", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const g = randomCase(seed);
    const run = m.run(g);
    const end = m.snapshot(run, run.events.length);
    assert.deepEqual(end.d, run.d);
    assert.deepEqual(end.f, run.f);
    assert.deepEqual(end.cls, run.cls);
    assert.ok(end.color.every((c) => c === "black"));
    assert.equal(end.stack.length, 0);
    for (let k = 0; k <= run.events.length; k++) {
      const s = m.snapshot(run, k);
      const greys = s.color.flatMap((c, v) => (c === "grey" ? [v] : []));
      assert.deepEqual([...s.stack].sort((a, b) => a - b), greys, `seed ${seed} step ${k}: stack holds the grey vertices`);
      for (let i = 1; i < s.stack.length; i++) assert.equal(s.parent[s.stack[i]], s.stack[i - 1], "the stack is a tree path");
      if (s.lastBack >= 0) {
        const c = m.cycleOf(run, s, s.lastBack);
        assert.equal(c.edges.length, c.vertices.length);
        // walk the cycle: each edge joins consecutive vertices, the last returns to the first
        c.edges.forEach((e, i) => {
          const a = c.vertices[i];
          const b = c.vertices[(i + 1) % c.vertices.length];
          const [x, y] = g.edges[e];
          assert.ok((x === a && y === b) || (!g.directed && x === b && y === a), `seed ${seed}: cycle edge ${e}`);
        });
      }
    }
  }
});

test("the presets show what the note describes", () => {
  const dir = m.run(m.PRESETS.directed);
  const names = m.PRESETS.directed.names;
  const byName = (run, g) => Object.fromEntries(g.edges.map(([u, v], e) => [`${g.names[u]}${g.names[v]}`, run.cls[e]]));
  assert.deepEqual(byName(dir, m.PRESETS.directed), { ab: "tree", ac: "forward", ad: "tree", bc: "tree", ca: "back", ce: "tree", dc: "cross", fd: "cross", fg: "tree", gh: "tree", he: "cross" });
  assert.deepEqual(names.map((_, v) => `${dir.d[v]}/${dir.f[v]}`), ["1/10", "2/7", "3/6", "8/9", "4/5", "11/16", "12/15", "13/14"]);
  const und = m.run(m.PRESETS.undirected);
  const g = m.PRESETS.undirected;
  assert.deepEqual(und.d.map((_, v) => g.names[v]).sort((a, b) => und.d[g.names.indexOf(a)] - und.d[g.names.indexOf(b)]), ["1", "2", "3", "4", "5", "6"]);
  assert.deepEqual(byName(und, g), { 12: "tree", 23: "tree", 34: "tree", 15: "tree", 56: "tree", 42: "back", 61: "back" });
});

test("render: finished figure at build time, no NaN, two copies share no ids", () => {
  for (const preset of ["directed", "undirected", "bogus"]) {
    const html = r.render({ preset });
    assert.ok(html.startsWith('<figure class="dfs"'));
    assert.ok(!/NaN|undefined/.test(html), "no NaN or undefined");
    assert.ok(!/\sid="/.test(html), "no element ids, so two copies cannot collide");
    assert.match(html, /<button type="button" name="next"[^>]*disabled/);
  }
  const s = r.initialState("directed");
  for (let step = 0; step <= s.run.events.length; step++) {
    const html = r.narration({ ...s, step });
    assert.ok(html.length > 20 && !/NaN|undefined/.test(html), `narration at step ${step}`);
  }
});

// Label layout at the sizes style.scss sets, on desktop and inside fig-phone
// (where the graph is drawn at about 0.6 scale with larger text). The d/f
// labels are measured with the glyph table of svg-text.mjs, independently of
// render.ts's own estimate, for the widest label each graph can show.
function labelBoxes(g, size) {
  const n = g.names.length;
  const text = `${2 * n - 1}/${2 * n}`;
  const w = width(text, size);
  return r.labelSpots(g).map((s) => {
    const x1 = s.anchor === "start" ? s.x : s.anchor === "end" ? s.x - w : s.x - w / 2;
    const y1 = s.v === "below" ? s.y : s.v === "above" ? s.y - 0.75 * size : s.y - 0.5 * size;
    return { x1, x2: x1 + w, y1, y2: y1 + (s.v === "above" ? 0.97 : 1) * size };
  });
}

test("d/f labels stay in the viewBox, off other vertices and off each other, on desktop and phone", () => {
  const graphs = [m.PRESETS.directed, m.PRESETS.undirected];
  for (let seed = 1; seed <= 60; seed++) {
    graphs.push(m.randomGraph(rng(seed), true, 8), m.randomGraph(rng(seed), false, 6));
  }
  for (const [i, g] of graphs.entries()) {
    for (const size of [13, 20]) {
      const boxes = labelBoxes(g, size);
      boxes.forEach((b, v) => {
        assert.ok(b.x1 >= 0 && b.y1 >= 0 && b.x2 <= m.VIEW_W && b.y2 <= m.VIEW_H, `graph ${i} label ${v} at ${size} outside the viewBox`);
        g.xy.forEach(([x, y], u) => {
          if (u === v) return;
          const R = 18;
          const clear = b.x2 < x - R || b.x1 > x + R || b.y2 < y - R || b.y1 > y + R;
          assert.ok(clear, `graph ${i} label ${v} at ${size} covers vertex ${u}`);
        });
        boxes.forEach((c, u) => {
          if (u <= v) return;
          const apart = b.x2 < c.x1 || c.x2 < b.x1 || b.y2 < c.y1 || c.y2 < b.y1;
          assert.ok(apart, `graph ${i} labels ${v} and ${u} at ${size} collide`);
        });
      });
    }
  }
});

test("timeline ticks and bar names fit on desktop and phone", () => {
  const states = [r.initialState("directed"), r.initialState("undirected")];
  for (let seed = 1; seed <= 40; seed++) {
    for (const directed of [true, false]) {
      const run = m.run(m.randomGraph(rng(seed), directed, directed ? 8 : 6));
      states.push({ run, step: run.events.length, showCycle: false, seed });
    }
  }
  for (const [i, s] of states.entries()) {
    for (const [size, what] of [[12, "desktop"], [19, "phone"]]) {
      const svg = r.timelineSvg(s);
      const boxes = texts(svg, { "dfs-tick": size });
      assert.ok(boxes.length > 0);
      assert.deepEqual(overflow(boxes, viewBox(svg)), [], `timeline ${i} ${what}: tick outside the viewBox`);
      assert.deepEqual(overlaps(boxes, 2), [], `timeline ${i} ${what}: ticks collide`);
    }
    // a bar's name fits inside its bar, even for a leaf (one time unit wide)
    const n = s.run.graph.names.length;
    const unit = (r.TL_W - 28) / (2 * n);
    for (const name of s.run.graph.names) assert.ok(6 + width(name, 19) < unit * 0.84, `bar name ${name} in a ${unit.toFixed(1)}-unit slot`);
  }
});
