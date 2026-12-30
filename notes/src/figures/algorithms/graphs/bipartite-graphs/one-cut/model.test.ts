// The figure's painting and cycles against figure_graph.json, which
// figure_graph.py writes with networkx: 9 starts, no cut and 12 cuts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { EDGES, VERTICES, edgesOf, cycleOf, paint, written } from "./model.ts";
import { render, statusHtml } from "./render.ts";

const ref = JSON.parse(readFileSync(new URL("../../../../../../content/algorithms/graphs/bipartite-graphs-experiments/figure_graph.json", import.meta.url), "utf8"));
const canon = (cycle: string[]) => edgesOf(cycle).sort().join(" ");

test("colors and clashes agree with the reference in all 117 states", () => {
  assert.deepEqual(EDGES, ref.edges);
  assert.equal(ref.states.length, 9 * 13);
  for (const s of ref.states) {
    const p = paint(s.start, s.cut);
    assert.equal(VERTICES.map((v) => p.side[v]).join(""), s.side);
    assert.deepEqual(p.clash, s.clash);
  }
});

test("every cycle shown is one of the odd cycles of the graph that is left", () => {
  for (const s of ref.states) {
    const p = paint(s.start, s.cut);
    const odd = new Set(s.odd.map((c: string) => canon([...c])));
    for (const line of p.clash) {
      const cycle = cycleOf(p, line);
      assert.ok(odd.has(canon(cycle)), `${s.start} ${s.cut} ${line}`);
      assert.ok(edgesOf(cycle).includes(line));
      const w = written(cycle);
      assert.equal(canon(w.slice(0, -1)), canon(cycle));
      assert.equal(w[0], w[w.length - 1]);
      assert.equal(w.length % 2, 0);
    }
  }
});

test("what the text says about the graph", () => {
  const works = EDGES.filter((l) => !paint("a", l).clash.length);
  assert.deepEqual(works, ["bi"]);
  assert.deepEqual(ref.on_every_odd_cycle, ["bi"]);
  assert.equal(ref.states[0].odd.length, 6);
  assert.deepEqual(paint("a").clash, ["bg", "bh"]);
  assert.deepEqual(VERTICES.filter((v) => paint(v).clash.includes("bi")), ["e"]);
  assert.deepEqual(paint("e").clash, ["bi"]);
  // The routes named in the text: a, i, b and a, e, g.
  const p = paint("a");
  assert.deepEqual([p.from.b, p.from.i, p.from.g, p.from.e], ["i", "a", "e", "a"]);
  assert.equal(ref.reported_by_two_sides.join(""), "hbiae");
});

test("the markup names every vertex and line, and the status says what is seen", () => {
  const html = render();
  for (const v of VERTICES) assert.ok(html.includes(`data-v="${v}"`));
  for (const l of EDGES) assert.ok(html.includes(`data-l="${l}"`));
  assert.match(statusHtml(paint("a", "bi")), /the graph is bipartite/);
  assert.match(statusHtml(paint("a", "bg")), /still/);
  assert.match(statusHtml(paint("a")), /^Colored from <b>a<\/b>: .*a–e–g–b–i–a\.$/);
});
