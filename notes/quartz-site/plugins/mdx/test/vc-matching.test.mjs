// Checks the vertex cover figure against independent references: the exact
// optimum from the HiGHS integer program in the note's experiment
// (approximation-experiments/results.json), a separate branching solver, and
// the invariants the 2-approximation proof relies on, on many random graphs.
// The reader's moves (match an uncovered edge, drop a vertex whose neighbours
// are all covered) are checked against the edge scan and against brute force.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/vc-matching/model.ts");
const r = await load("components/vc-matching/render.ts");
const results = JSON.parse(readFileSync(new URL("../../../../content/algorithms/optimization/approximation-experiments/results.json", import.meta.url), "utf8"));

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

function randomGraph(seed) {
  const rand = rng(seed);
  const n = 3 + Math.floor(rand() * 10);
  const p = 0.15 + rand() * 0.6;
  const edges = [];
  for (let u = 0; u < n; u++) for (let v = u + 1; v < n; v++) if (rand() < p) edges.push([u, v]);
  return { names: Array.from({ length: n }, (_, i) => `v${i}`), xy: Array.from({ length: n }, () => [rand(), rand()]), edges };
}

// Independent exact solver: some endpoint of the first uncovered edge must be in any cover.
function exact(edges, chosen = new Set()) {
  const e = edges.find(([u, v]) => !chosen.has(u) && !chosen.has(v));
  if (!e) return chosen.size;
  return Math.min(...e.map((x) => exact(edges, new Set([...chosen, x]))));
}

const isCover = (g, cover) => g.edges.every(([u, v]) => cover.has(u) || cover.has(v));

test("the Florentine optimum matches the integer program", () => {
  const fam = results.vertex_cover.real.find((f) => f.family.startsWith("Florentine"));
  assert.equal(m.optimum(m.preset("florentine").graph).size, fam.mean_opt);
  assert.equal(m.optimum(m.preset("k33").graph).size, 3);
});

test("optimum agrees with a branching solver on random graphs", () => {
  for (let s = 0; s < 300; s++) {
    const g = randomGraph(s);
    const opt = m.optimum(g);
    assert.equal(opt.size, exact(g.edges), `seed ${s}`);
    assert.ok(isCover(g, new Set(opt.cover)));
  }
});

test("the scan builds a maximal matching and a cover of exactly twice its size", () => {
  for (let s = 0; s < 300; s++) {
    const g = randomGraph(s);
    const order = m.edgeOrder(g, s);
    assert.deepEqual([...order].sort((a, b) => a - b), g.edges.map((_, i) => i));
    const run = m.run(g, order, false);
    const snap = m.snapshot(g, run, run.steps.length);
    const ends = snap.matching.flatMap((e) => g.edges[e]);
    assert.equal(new Set(ends).size, ends.length, "matched edges share no endpoint");
    assert.equal(snap.cover.size, 2 * snap.matching.length);
    assert.ok(isCover(g, snap.cover));
    assert.equal(snap.uncovered.size, 0);
    const opt = m.optimum(g).size;
    assert.ok(snap.matching.length <= opt && snap.cover.size <= 2 * opt);
  }
});

test("pruning keeps a cover and never grows it", () => {
  for (let s = 0; s < 300; s++) {
    const g = randomGraph(s);
    const order = m.edgeOrder(g, s + 7);
    const plain = m.run(g, order, false);
    const pruned = m.run(g, order, true);
    const a = m.snapshot(g, plain, plain.steps.length).cover;
    const b = m.snapshot(g, pruned, pruned.steps.length).cover;
    assert.ok(isCover(g, b));
    assert.ok(b.size <= a.size && b.size >= m.optimum(g).size);
    // No vertex left in the pruned cover could still be dropped... unless its neighbour was dropped after it was checked.
    for (const st of pruned.steps.filter((x) => x.kind === "drop")) assert.ok(a.has(st.vertex));
  }
});

test("the Florentine ratio over many edge orders stays in [1, 2] and is close to the experiment's", () => {
  const g = m.preset("florentine").graph;
  const ratios = [];
  for (let s = 0; s < 400; s++) {
    const run = m.run(g, m.edgeOrder(g, s), false);
    ratios.push(m.snapshot(g, run, run.steps.length).cover.size / 8);
  }
  assert.ok(Math.min(...ratios) >= 1 && Math.max(...ratios) <= 2);
  const mean = ratios.reduce((a, b) => a + b) / ratios.length;
  const fam = results.vertex_cover.real.find((f) => f.family.startsWith("Florentine"));
  assert.ok(Math.abs(mean - fam.matching.mean) < 0.1, `mean ${mean} vs ${fam.matching.mean}`);
});

/** Plays random reader moves: match random uncovered edges until none is left, then maybe drop random droppable vertices. */
function play(g, rand, prune) {
  const matching = [];
  const dropped = [];
  for (;;) {
    const open = m.uncoveredEdges(g, m.coverOf(g, matching, dropped));
    if (!open.length) break;
    matching.push(open[Math.floor(rand() * open.length)]);
  }
  const maximal = m.coverOf(g, matching, dropped);
  if (prune) {
    for (;;) {
      const d = m.droppable(g, m.coverOf(g, matching, dropped));
      if (!d.length) break;
      dropped.push(d[Math.floor(rand() * d.length)]);
    }
  }
  return { matching, dropped, maximal, final: m.coverOf(g, matching, dropped) };
}

test("any sequence of reader choices is a maximal matching the edge scan would also build", () => {
  for (let s = 0; s < 300; s++) {
    const g = randomGraph(s);
    const rand = rng(900 + s);
    const { matching, maximal, final } = play(g, rand, true);
    const ends = matching.flatMap((e) => g.edges[e]);
    assert.equal(new Set(ends).size, ends.length, `seed ${s}: matched edges share no endpoint`);
    assert.equal(maximal.size, 2 * matching.length);
    assert.ok(isCover(g, maximal), `seed ${s}: maximal matching covers`);
    const opt = exact(g.edges);
    assert.ok(matching.length <= opt && maximal.size <= 2 * opt, `seed ${s}: 2-approximation`);
    // scanning the chosen edges first, then the rest in any order, gives the same cover
    const rest = g.edges.map((_, i) => i).filter((i) => !matching.includes(i));
    const run = m.run(g, [...matching, ...rest], false);
    assert.deepEqual([...m.snapshot(g, run, run.steps.length).cover].sort((a, b) => a - b), [...maximal].sort((a, b) => a - b), `seed ${s}: same as the scan`);
    // dropping until nothing is droppable leaves a minimal cover, no smaller than the optimum
    assert.ok(isCover(g, final), `seed ${s}: pruned cover covers`);
    for (const v of final) assert.ok(!isCover(g, new Set([...final].filter((x) => x !== v))), `seed ${s}: ${v} was redundant`);
    assert.ok(final.size >= opt);
  }
});

test("every choice on K3,3 ends at 6 vertices; the reference distribution is the note's", () => {
  const k = m.preset("k33").graph;
  for (let s = 0; s < 200; s++) assert.equal(play(k, rng(s), false).maximal.size, 6);
  const fl = m.distribution(m.preset("florentine").graph, 1000);
  assert.deepEqual(Object.fromEntries([...fl.plain].sort((a, b) => a[0] - b[0])), { 8: 2, 10: 245, 12: 598, 14: 155 });
  assert.deepEqual(Object.fromEntries([...fl.pruned].sort((a, b) => a[0] - b[0])), { 8: 976, 9: 24 });
});

test("the build renders the empty start with every control disabled, and finished covers render", () => {
  for (const p of m.PRESETS) {
    const html = r.render({ preset: p.id });
    assert.match(html, /<figure class="vm"/);
    assert.doesNotMatch(html, /NaN|undefined|tabindex/);
    assert.ok((html.match(/<button[^>]*>/g) ?? []).every((b) => / disabled/.test(b)));
    assert.equal((html.match(/data-edge="/g) ?? []).length, p.graph.edges.length, `${p.id}: every edge offered`);
    const st = { ...r.initialState({ preset: p.id }), live: true };
    const rand = rng(3);
    for (let a = 0; a < 12; a++) {
      const played = play(st.graph, rand, st.prune);
      st.matching = played.matching;
      st.dropped = played.dropped;
      st.attempts.push({ size: played.maximal.size, pruned: st.prune ? played.final.size : undefined });
      const out = r.chart(st) + r.status(st) + r.tally(st) + r.histogram(st);
      assert.doesNotMatch(out, /NaN|undefined/);
      assert.ok(r.isMaximal(st));
      assert.equal((r.chart(st).match(/data-edge="/g) ?? []).length, 0);
    }
    for (const [k, what] of [[0, "desktop"], [1, "phone"]]) {
      const svg = r.histogram(st);
      const boxes = texts(svg, { "vm-tick": r.FONT.hist[k], "vm-count": r.FONT.hist[k] });
      assert.deepEqual(overflow(boxes, viewBox(svg)), [], `${p.id} ${what}`);
      assert.deepEqual(overlaps(boxes, 1), [], `${p.id} ${what}`);
    }
  }
});
