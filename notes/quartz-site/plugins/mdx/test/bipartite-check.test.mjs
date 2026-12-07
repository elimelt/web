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

const SIZE = { desktop: { "bpc-name": 15, "bpc-colhead": 13, "bpc-rowhead": 13, "bpc-dist": 13 }, phone: { "bpc-name": 22, "bpc-colhead": 20, "bpc-rowhead": 20, "bpc-dist": 20 } };

function states() {
  const out = [];
  for (const preset of ["colour", "matching"]) {
    const s = r.initialState(preset);
    for (let k = 0; k <= r.total(s); k++) out.push({ ...s, step: k });
    const rand = mulberry32(5);
    for (let t = 0; t < 30; t++) {
      const g = { ...s, seed: t + 1 };
      if (preset === "colour") {
        g.graph = m.randomColourGraph(rand, rand() < 0.5);
        g.colourRun = m.colour(g.graph);
        g.step = g.colourRun.events.length;
      } else {
        g.bgraph = m.randomBGraph(rand, 7, 7);
        g.matchRun = m.hopcroftKarp(g.bgraph);
      }
      for (let k = 0; k <= r.total(g); k++) out.push({ ...g, step: k });
    }
  }
  return out;
}

test("labels stay inside the viewBox and apart, on desktop and phone", () => {
  for (const st of states()) {
    const svg = r.graphSvg(st);
    for (const [, sizes] of Object.entries(SIZE)) {
      const boxes = texts(svg, sizes);
      assert.deepEqual(overflow(boxes, viewBox(svg)), []);
      // vertex names sit in circles; only labels outside the circles must not collide
      assert.deepEqual(overlaps(boxes.filter((b) => !/^[a-z]$|^[xy]\d+$/.test(b.label))), []);
    }
  }
});

test("vertices in the layer drawing do not overlap and stay inside", () => {
  const rand = mulberry32(17);
  for (let t = 0; t < 300; t++) {
    const g = m.randomColourGraph(rand, rand() < 0.5);
    const { xy } = r.layout(g);
    for (const [x, y] of xy) assert.ok(x >= 17 && x <= r.VIEW_W - 17 && y >= 36 && y <= r.VIEW_H - 17);
    for (let i = 0; i < xy.length; i++) for (let j = i + 1; j < xy.length; j++) assert.ok(Math.hypot(xy[i][0] - xy[j][0], xy[i][1] - xy[j][1]) >= 40);
  }
});

test("render is a complete, disabled figure", () => {
  for (const preset of ["colour", "matching"]) {
    const html = r.render({ preset });
    assert.match(html, /<figure class="bpc" data-preset="/);
    assert.ok((html.match(/disabled/g) ?? []).length >= 6);
    assert.ok(!html.includes("undefined") && !html.includes("NaN"));
  }
  // Both steppers open on step 0; the last step carries the certificate.
  for (const preset of ["colour", "matching"]) assert.equal(r.initialState(preset).step, 0);
  const atEnd = (preset) => {
    const s = r.initialState(preset);
    return r.narration({ ...s, step: r.total(s) });
  };
  assert.match(atEnd("colour"), /odd cycle h – e – b – a – c – f – i – h of length 7/);
  assert.match(atEnd("matching"), /Let Z be the vertices it reached, filled orange\..*Kőnig/);
  assert.match(r.render({ preset: "matching" }), /matched vertex/);
});
