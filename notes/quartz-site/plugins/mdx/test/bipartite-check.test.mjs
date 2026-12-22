// Checks the bipartite-check figure against independent references: the
// Python two_color and hopcroft_karp printed in the bipartite-graphs note,
// themselves checked against NetworkX's is_bipartite, hopcroft_karp_matching
// and the vertex-cover property (content/algorithms/graphs/
// bipartite-graphs-experiments/figure_fixtures.json, written by
// figure_reference.py); then properties on random graphs; then the layout of
// the rendered SVG at the desktop and phone font sizes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/bipartite-check/model.ts");
const r = await load("components/bipartite-check/render.ts");
const { mulberry32 } = await load("shared/random.ts");
const fixtures = JSON.parse(readFileSync(new URL("../../../../content/algorithms/graphs/bipartite-graphs-experiments/figure_fixtures.json", import.meta.url), "utf8"));

const asGraph = (n, edges) => ({ names: Array.from({ length: n }, (_, i) => `v${i}`), edges });
const asB = (nl, nr, edges) => ({
  left: Array.from({ length: nl }, (_, i) => `x${i}`),
  right: Array.from({ length: nr }, (_, i) => `y${i}`),
  edges,
});

test("two-colouring matches the note's Python on every fixture", () => {
  assert.ok(fixtures.colour.length >= 200);
  for (const c of fixtures.colour) {
    const run = m.colour(asGraph(c.n, c.edges));
    assert.equal(run.bipartite, c.bipartite);
    if (c.bipartite) {
      for (const [u, v] of c.edges) assert.notEqual(run.layer[u] % 2, run.layer[v] % 2);
    } else {
      assert.deepEqual(run.cycle, c.cycle);
    }
  }
});

test("Hopcroft-Karp matches the note's Python on every fixture", () => {
  assert.ok(fixtures.matching.length >= 300);
  for (const c of fixtures.matching) {
    const run = m.hopcroftKarp(asB(c.nl, c.nr, c.edges));
    assert.deepEqual(run.mateL.map((y) => (y < 0 ? null : y)), c.mate);
    assert.deepEqual(run.phases.map((p) => p.len), c.phases);
    const cover = run.events.at(-1);
    assert.equal(cover.kind, "cover");
    assert.deepEqual([cover.coverL, cover.coverR], c.cover);
  }
});

test("properties on random graphs: certificates, phases and the Kőnig cover", () => {
  const rand = mulberry32(99);
  for (let t = 0; t < 400; t++) {
    const g = m.randomGraph(rand, 3 + Math.floor(rand() * 10), rand() < 0.5);
    const run = m.colour(g);
    const has = (a, b) => g.edges.some(([u, v]) => (u === a && v === b) || (u === b && v === a));
    if (run.bipartite) {
      for (const [u, v] of g.edges) assert.notEqual(run.layer[u] % 2, run.layer[v] % 2);
    } else {
      const k = run.cycle.length;
      assert.equal(k % 2, 1);
      assert.equal(new Set(run.cycle).size, k);
      for (let i = 0; i < k; i++) assert.ok(has(run.cycle[i], run.cycle[(i + 1) % k]));
      const last = run.events.at(-1);
      assert.equal(last.cycleEdges.length, k);
    }
    const b = m.randomBGraph(rand, 1 + Math.floor(rand() * 9), 1 + Math.floor(rand() * 9));
    const hk = m.hopcroftKarp(b);
    const size = hk.mateL.filter((y) => y >= 0).length;
    const lens = hk.phases.map((p) => p.len);
    for (let i = 1; i < lens.length; i++) assert.ok(lens[i] > lens[i - 1]);
    assert.ok(hk.phases.length <= 2 * Math.floor(Math.sqrt(size)) + 2);
    const cover = hk.events.at(-1);
    assert.equal(cover.coverL.length + cover.coverR.length, size);
    for (const [x, y] of b.edges) assert.ok(cover.coverL.includes(x) || cover.coverR.includes(y));
    // every augmenting path alternates and has the phase's length
    for (const ev of hk.events) if (ev.kind === "augment") assert.equal(ev.path.length - 1, hk.phases[ev.phase - 1].len);
    // snapshots replay to the final matching
    const snap = m.matchSnapshot(hk, hk.events.length);
    assert.deepEqual(snap.mateL, hk.mateL);
  }
});

test("presets: the chord gives a 7-cycle certificate though a triangle exists; matching runs 4, 1, 1", () => {
  const run = m.colour(m.COLOUR_GRAPH);
  assert.equal(run.bipartite, false);
  assert.deepEqual(run.cycle.map((v) => m.COLOUR_GRAPH.names[v]), ["h", "e", "b", "a", "c", "f", "i"]);
  assert.equal(m.colour(r.withoutChord(m.COLOUR_GRAPH)).bipartite, true);
  const hk = m.hopcroftKarp(m.MATCH_GRAPH);
  assert.deepEqual(hk.phases, [{ len: 1, paths: 4 }, { len: 3, paths: 1 }, { len: 5, paths: 1 }]);
  assert.deepEqual(m.randomBGraph(mulberry32(3181), 7, 7), m.MATCH_GRAPH);
});

const SIZE = { desktop: { "bpc-name": 15, "bpc-colhead": 13 }, phone: { "bpc-name": 22, "bpc-colhead": 20 } };

/** The original graph, without its chord, random graphs, and random edits of the original. */
function colourStates() {
  const out = [r.initialColour(), { graph: r.withoutChord(m.COLOUR_GRAPH), selected: 3 }];
  const rand = mulberry32(5);
  for (let t = 0; t < 30; t++) out.push({ graph: m.randomColourGraph(rand, rand() < 0.5), selected: -1 });
  for (let t = 0; t < 120; t++) {
    let g = m.COLOUR_GRAPH;
    const edits = 1 + Math.floor(rand() * 8);
    for (let k = 0; k < edits; k++) {
      const u = Math.floor(rand() * 10);
      const v = (u + 1 + Math.floor(rand() * 9)) % 10;
      g = r.toggleEdge(g, u, v).graph;
    }
    out.push({ graph: g, selected: -1 });
  }
  return out;
}

test("toggleEdge adds a missing edge and removes a present one, in either direction", () => {
  const h = 7;
  const i = 8;
  const a = r.toggleEdge(m.COLOUR_GRAPH, i, h);
  assert.equal(a.added, false);
  assert.deepEqual(a.graph, r.withoutChord(m.COLOUR_GRAPH));
  const b = r.toggleEdge(a.graph, h, i);
  assert.equal(b.added, true);
  assert.ok(r.isOriginal(b.graph));
  assert.equal(r.isOriginal(a.graph), false);
});

test("edited graphs: the verdict agrees with the run, and an odd cycle is a real cycle of the graph", () => {
  for (const st of colourStates()) {
    const run = m.colour(st.graph);
    const text = r.colourVerdict(run);
    if (run.bipartite) {
      assert.match(text, /is bipartite/);
      for (const [u, v] of st.graph.edges) assert.notEqual(run.layer[u] % 2, run.layer[v] % 2);
    } else {
      assert.match(text, new RegExp(`of length ${run.cycle.length}\\.`));
      assert.equal(run.cycle.length % 2, 1);
      const has = (u, v) => st.graph.edges.some(([a, b]) => (a === u && b === v) || (a === v && b === u));
      run.cycle.forEach((u, k) => assert.ok(has(u, run.cycle[(k + 1) % run.cycle.length])));
    }
  }
});

test("colour drawing: labels stay inside the viewBox and apart, on desktop and phone, after any edit", () => {
  for (const st of colourStates()) {
    for (const live of [false, true]) {
      const svg = r.colourSvg(st, live);
      for (const [, sizes] of Object.entries(SIZE)) {
        const boxes = texts(svg, sizes);
        assert.deepEqual(overflow(boxes, viewBox(svg)), []);
        assert.deepEqual(overlaps(boxes.filter((b) => !/^[a-z]$/.test(b.label))), []);
      }
    }
  }
});

test("vertices in the layer drawing do not overlap and stay inside, after any edit", () => {
  const rand = mulberry32(17);
  const graphs = colourStates().map((s) => s.graph);
  for (let t = 0; t < 300; t++) graphs.push(m.randomColourGraph(rand, rand() < 0.5));
  // a star from a puts nine vertices in one column
  graphs.push({ names: m.COLOUR_GRAPH.names, edges: Array.from({ length: 9 }, (_, i) => [0, i + 1]) });
  // no edges: ten components side by side
  graphs.push({ names: m.COLOUR_GRAPH.names, edges: [] });
  for (const g of graphs) {
    const { xy, colLayer, col } = r.layout(g);
    for (const [x, y] of xy) assert.ok(x >= 17 && x <= r.VIEW_W - 17 && y >= 36 && y <= r.VIEW_H - 17, `${x},${y}`);
    for (let i = 0; i < xy.length; i++) for (let j = i + 1; j < xy.length; j++) assert.ok(Math.hypot(xy[i][0] - xy[j][0], xy[i][1] - xy[j][1]) >= 36, JSON.stringify(g.edges));
    // column headers give the BFS layer within the component
    const { parent } = m.columns(g);
    const depth = (v) => (parent[v] < 0 ? 0 : depth(parent[v]) + 1);
    g.names.forEach((_, v) => assert.equal(colLayer[col[v]], depth(v)));
  }
});

test("live drawing: every vertex is a focusable button, and only the selected one is pressed", () => {
  const svg = r.colourSvg({ graph: m.COLOUR_GRAPH, selected: 4 }, true);
  assert.equal((svg.match(/tabindex="0" role="button"/g) || []).length, 10);
  assert.equal((svg.match(/aria-pressed="true"/g) || []).length, 1);
  assert.doesNotMatch(r.colourSvg(r.initialColour()), /tabindex/);
});

test("matching panels: one per phase, titles and paths from the run, cover in the last", () => {
  const run = m.hopcroftKarp(m.MATCH_GRAPH);
  const ph = r.phases(run);
  assert.deepEqual(ph.map((p) => p.kind), ["augment", "augment", "augment", "cover"]);
  const svgs = ph.map((p) => r.phaseSvg(run, p));
  assert.match(svgs[0], /Phase 1: 4 paths of length 1, \|M\| 0 → 4/);
  assert.match(svgs[1], /Phase 2: 1 path of length 3, \|M\| 4 → 5/);
  assert.match(svgs[2], /Phase 3: 1 path of length 5, \|M\| 5 → 6/);
  assert.match(svgs[3], /Phase 4: no path; cover of 6 = \|M\|/);
  // haloed segments: the edges of the phase's paths
  const halos = (svg) => (svg.match(/bpc-halo-aug/g) || []).length;
  assert.deepEqual(svgs.map(halos), [4, 3, 5, 0]);
  assert.equal((svgs[3].match(/bpc-cover/g) || []).length, 6);
  for (const svg of svgs) {
    const boxes = texts(svg, r.PANEL_SIZES);
    assert.deepEqual(overflow(boxes, viewBox(svg)), []);
    assert.deepEqual(overlaps(boxes.filter((b) => !/^[xy]\d+$/.test(b.label))), []);
  }
});

test("render: the colour preset is a complete, disabled figure; the matching preset is static", () => {
  const c = r.render({ preset: "colour" });
  assert.match(c, /<figure class="bpc" data-preset="colour"/);
  assert.match(c, /<button type="button" name="reset" disabled>/);
  assert.match(c, /odd cycle h – e – b – a – c – f – i – h of length 7/);
  const k = r.render({ preset: "matching" });
  assert.doesNotMatch(k, /<button|tabindex|disabled/);
  assert.equal((k.match(/<svg class="bpc-panel"/g) || []).length, 4);
  for (const html of [c, k]) assert.ok(!html.includes("undefined") && !html.includes("NaN"));
});
