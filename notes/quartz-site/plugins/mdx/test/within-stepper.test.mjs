// Checks the within-stepper against SQLite: figure_reference.py builds the
// same graph in the book's schema, runs the book's Example 2-5 query, the
// recursive CTEs with an iteration counter, the upward UNION ALL evaluation
// and the document query, and records every iteration's rows. Also checks the
// counters against their definitions, that text the client swaps reserves
// its longest form, and that SVG labels fit and do not collide.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/within-stepper/model.ts");
const r = await load("components/within-stepper/render.ts");
const ref = JSON.parse(
  readFileSync(new URL("../../../../content/systems/databases/foundations/ch2-data-models-and-query-languages-experiments/figure_reference.json", import.meta.url), "utf8"),
);

const name = (v) => m.VERTICES[v].name;
const sorted = (xs) => [...xs].sort();

test("the graph is the reference graph", () => {
  const locs = m.VERTICES.filter((v) => v.kind === "location").map((v) => v.name);
  assert.deepEqual(sorted(locs), sorted(ref.locations.map(([n]) => n)));
  for (const [child, parent] of ref.locations) {
    const c = m.VERTICES.findIndex((v) => v.name === child);
    const within = m.EDGES.filter((e) => e.label === "within" && e.tail === c);
    assert.deepEqual(within.map((e) => name(e.head)), parent ? [parent] : []);
  }
  for (const [p, born, lives] of ref.people) {
    const i = m.VERTICES.findIndex((v) => v.name === p);
    assert.deepEqual(m.EDGES.filter((e) => e.tail === i && e.label === "born_in").map((e) => name(e.head)), [born]);
    assert.deepEqual(m.EDGES.filter((e) => e.tail === i && e.label === "lives_in").map((e) => name(e.head)), [lives]);
  }
  assert.equal(m.EDGES.length, ref.locations.filter(([, p]) => p).length + 2 * ref.people.length);
});

test("working tables match SQLite's iterations", () => {
  const layers = (root) => m.subtreeLayers(root).layers.filter((l) => l.length).map((l) => sorted(l.map(name)));
  assert.deepEqual(layers(m.USA), ref.in_usa_layers);
  assert.deepEqual(layers(m.EUROPE), ref.in_europe_layers);
  const up = m.upwardLayers().layers.filter((l) => l.length).map((l) => sorted(l.map((row) => [name(row.person), row.kind, name(row.loc)])));
  assert.deepEqual(up.map((l) => l.map((x) => x.join("|")).sort()), ref.up_layers.map((l) => l.map((x) => x.join("|")).sort()));
});

test("documents and answers match SQLite", () => {
  const docs = m.documents().map((d) => ({ name: name(d.person), born_in: d.born_in.map(name), lives_in: d.lives_in.map(name) }));
  assert.deepEqual(docs, ref.documents);
  for (const mode of m.MODES) {
    const steps = m.run(mode);
    assert.deepEqual(steps.at(-1).matched.map(name), ref.book_query, mode);
  }
  assert.deepEqual(ref.document_query, ref.book_query);
});

test("counters follow their definitions", () => {
  const b = m.run("backward").at(-1);
  const usa = m.subtreeLayers(m.USA).layers.flat();
  const eu = m.subtreeLayers(m.EUROPE).layers.flat();
  // one search per working-table row in each CTE, then one per member for the people edges
  assert.equal(b.searches, 2 * (usa.length + eu.length));
  assert.equal(b.rows, usa.length + eu.length + m.peopleInto(usa, "born_in").people.length + m.peopleInto(eu, "lives_in").people.length);
  const f = m.run("forward").at(-1);
  const up = m.upwardLayers().layers;
  assert.equal(f.rows, up.flat().length);
  assert.equal(f.searches, up.flat().length);
  assert.equal(m.run("document").at(-1).docs, ref.people.length);
  for (const mode of m.MODES) {
    const st = m.run(mode);
    for (let i = 1; i < st.length; i++) assert.ok(st[i].rows >= st[i - 1].rows && st[i].searches >= st[i - 1].searches, mode);
  }
});

test("changing text fits the space reserved for it", () => {
  for (const mode of m.MODES) {
    for (const s of m.run(mode)) {
      // narration: 6 lines of about 45 characters at 380px
      assert.ok(s.text.length <= 250, `${mode}: ${s.text}`);
      assert.ok(s.working.length <= 4, `${mode}: ${s.working}`);
      // one row of the working table per line at phone width (0.7rem monospace)
      for (const w of s.working) assert.ok(w.length <= 43, w);
      // result line: two lines at phone width
      assert.ok(s.result.length <= 80, s.result);
      assert.ok(`Working table · ${s.phase}`.length <= 40, s.phase);
      assert.ok(!/\+ -|\bundefined\b|NaN/.test(s.text + s.result), s.text);
    }
  }
});

test("svg labels fit inside their boxes and the viewBox", () => {
  for (const mode of m.MODES) {
    const state = r.stateFor(mode);
    for (let step = 0; step < state.steps.length; step++) {
      state.step = step;
      const svg = r.graphSvg(state);
      for (const phone of [0, 1]) {
        const sizes = { "ws-name": r.FONT["ws-name"][phone], "ws-elabel": r.FONT["ws-elabel"][phone] };
        const boxes = texts(svg, sizes);
        assert.deepEqual(overflow(boxes, viewBox(svg)), [], `${mode} phone=${phone}`);
        assert.deepEqual(overlaps(boxes), [], `${mode} phone=${phone}`);
        const names = new Set(m.VERTICES.map((v) => v.label));
        for (const b of boxes.filter((x) => names.has(x.label))) assert.ok(b.x2 - b.x1 <= m.BOX_W - 6, `${b.label} too wide`);
      }
    }
  }
});

test("edge labels clear every vertex box", () => {
  m.EDGES.forEach((e, i) => {
    if (e.label === "within") return;
    const [x, y] = r.edgeLabelAt(i);
    for (const v of m.VERTICES) {
      const vy = m.ROW_Y[v.row];
      const inside = Math.abs(x - v.x) < m.BOX_W / 2 + 30 && Math.abs(y - vy) < m.BOX_H / 2 + 8;
      assert.ok(!inside, `label of edge ${i} over ${v.label}`);
    }
  });
});

test("render starts at step 0 with disabled controls, and two copies keep separate marker ids", () => {
  const html = r.render({});
  assert.match(html, /<output name="step">0 \/ \d+<\/output>/);
  assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html));
  const a = r.graphSvg(r.stateFor("forward", "ws-1"));
  const b = r.graphSvg(r.stateFor("forward", "ws-2"));
  assert.match(a, /id="ws-1-arrow"/);
  assert.match(b, /url\(#ws-2-arrow\)/);
  assert.ok(!a.includes("ws-2-"));
});
