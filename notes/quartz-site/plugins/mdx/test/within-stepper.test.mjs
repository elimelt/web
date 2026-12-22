// Checks the recursive-query figure against SQLite: figure_reference.py builds the
// same graph in the book's schema, runs the book's Example 2-5 query, the
// recursive CTEs with an iteration counter, the upward UNION ALL evaluation
// and the document query, and records every iteration's rows. Also checks the
// counters against their definitions, the iteration badges against SQLite's
// layers, and that SVG labels and badges fit and do not collide.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox, width } from "./svg-text.mjs";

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

test("svg labels and badges fit inside their boxes and the viewBox without colliding", () => {
  for (const dir of r.DIRECTIONS) {
    const svg = r.graphSvg(dir);
    for (const phone of [0, 1]) {
      const sizes = { "wst-name": r.FONT["wst-name"][phone], "wst-elabel": r.FONT["wst-elabel"][phone], "wst-btext": r.FONT["wst-btext"][phone] };
      const boxes = texts(svg, sizes);
      assert.deepEqual(overflow(boxes, viewBox(svg)), [], `${dir} phone=${phone}`);
      assert.deepEqual(overlaps(boxes), [], `${dir} phone=${phone}`);
      const names = new Set(m.VERTICES.map((v) => v.label));
      for (const b of boxes.filter((x) => names.has(x.label))) assert.ok(b.x2 - b.x1 <= m.BOX_W - 6, `${b.label} too wide`);
    }
  }
});

test("each badge's pill holds its text and stays clear of the vertex boxes and the edge labels", () => {
  const gap = (a, b) => Math.hypot(Math.max(a.x1 - b.x2, 0, b.x1 - a.x2), Math.max(a.y1 - b.y2, 0, b.y1 - a.y2));
  for (const dir of r.DIRECTIONS) {
    const pills = [];
    for (const [i, mark] of m.edgeMarks(dir)) {
      const text = r.badgeText(mark);
      const [hw, hh] = r.badgeHalf(text);
      for (const phone of [0, 1]) assert.ok(width(text, r.FONT["wst-btext"][phone]) / 2 + 2 <= hw, `${dir} badge ${text}`);
      const [x, y] = r.badgeAt(i);
      pills.push({ i, x1: x - hw, x2: x + hw, y1: y - hh, y2: y + hh });
    }
    for (const p of pills) {
      m.VERTICES.forEach((v) => {
        const vy = m.ROW_Y[v.row];
        const box = { x1: v.x - m.BOX_W / 2, x2: v.x + m.BOX_W / 2, y1: vy - m.BOX_H / 2, y2: vy + m.BOX_H / 2 };
        assert.ok(gap(p, box) >= 1, `${dir}: badge of edge ${p.i} touches ${v.label}`);
      });
      m.EDGES.forEach((e, j) => {
        if (e.label === "within") return;
        const [x, y] = r.edgeLabelAt(j);
        const lab = { x1: x - r.LABEL_HALF[0], x2: x + r.LABEL_HALF[0], y1: y - r.LABEL_HALF[1], y2: y + r.LABEL_HALF[1] };
        assert.ok(gap(p, lab) >= 2, `${dir}: badge of edge ${p.i} touches the label of edge ${j}`);
      });
      for (const o of pills) if (o !== p) assert.ok(gap(p, o) >= 2, `${dir}: badges of edges ${p.i} and ${o.i} touch`);
    }
  }
});

test("edge labels sit beside their edges, clear of every line, box and other label", () => {
  // Box of each label at the phone font size, centred on its position (dominant-baseline: central).
  const size = r.FONT["wst-elabel"][1];
  const labels = [];
  m.EDGES.forEach((e, i) => {
    if (e.label === "within") return;
    const [x, y] = r.edgeLabelAt(i);
    const hw = width(e.label === "born_in" ? "born in" : "lives in", size) / 2;
    assert.ok(hw <= r.LABEL_HALF[0] && size / 2 <= r.LABEL_HALF[1], "LABEL_HALF covers the label");
    labels.push({ i, x1: x - hw, x2: x + hw, y1: y - size / 2, y2: y + size / 2 });
  });
  // Distance from a segment to a box, by sampling the segment.
  const segBox = ([x1, y1, x2, y2], b) => {
    let d = Infinity;
    for (let k = 0; k <= 400; k++) {
      const px = x1 + ((x2 - x1) * k) / 400;
      const py = y1 + ((y2 - y1) * k) / 400;
      d = Math.min(d, Math.hypot(Math.max(b.x1 - px, 0, px - b.x2), Math.max(b.y1 - py, 0, py - b.y2)));
    }
    return d;
  };
  const gap = (a, b) => Math.hypot(Math.max(a.x1 - b.x2, 0, b.x1 - a.x2), Math.max(a.y1 - b.y2, 0, b.y1 - a.y2));
  for (const l of labels) {
    const own = segBox(r.edgeEnds(l.i), l);
    assert.ok(own >= 3 && own <= 8, `label of edge ${l.i} is ${own.toFixed(1)} from its edge`);
    m.EDGES.forEach((_, j) => {
      if (j !== l.i) assert.ok(segBox(r.edgeEnds(j), l) >= 10, `label of edge ${l.i} near edge ${j}`);
    });
    m.VERTICES.forEach((v) => {
      const vy = m.ROW_Y[v.row];
      const box = { x1: v.x - m.BOX_W / 2, x2: v.x + m.BOX_W / 2, y1: vy - m.BOX_H / 2, y2: vy + m.BOX_H / 2 };
      assert.ok(gap(l, box) >= 10, `label of edge ${l.i} near ${v.label}`);
    });
    for (const o of labels) if (o !== l) assert.ok(gap(l, o) >= 20, `labels of edges ${l.i} and ${o.i} too close`);
    assert.ok(l.x1 >= 0 && l.x2 <= m.VIEW_W && l.y1 >= 0 && l.y2 <= m.VIEW_H);
  }
});

test("the badges match SQLite's iterations", () => {
  // From the locations: the vertex added by iteration k of a CTE is the tail of the edge marked k.
  const back = m.edgeMarks("backward");
  for (const [root, layers] of [[m.USA, ref.in_usa_layers], [m.EUROPE, ref.in_europe_layers]]) {
    layers.forEach((names, k) => {
      if (k === 0) return;
      for (const n of names) {
        const i = m.EDGES.findIndex((e) => e.label === "within" && name(e.tail) === n);
        assert.deepEqual(back.get(i), { iter: k, rows: 1 }, `${name(root)} ${n}`);
      }
    });
    const subtree = layers.flat().length - 1;
    assert.equal([...back].filter(([i, mk]) => mk.iter !== "J" && layers.flat().includes(name(m.EDGES[i].head))).length, subtree);
  }
  const answer = new Set(ref.book_query);
  for (const [i, mk] of back) if (mk.iter === "J") assert.ok(m.EDGES[i].label !== "within");
  // From the people: the rows of layer k at location v crossed the within edges into v in iteration k.
  const fwd = m.edgeMarks("forward");
  ref.up_layers.forEach((rows, k) => {
    const byLoc = new Map();
    for (const [, , loc] of rows) byLoc.set(loc, (byLoc.get(loc) ?? 0) + 1);
    for (const [loc, count] of byLoc) {
      const into = [...fwd].filter(([i, mk]) => mk.iter === k && name(m.EDGES[i].head) === loc);
      assert.equal(into.reduce((a, [, mk]) => a + mk.rows, 0), count, `layer ${k} ${loc}`);
    }
  });
  const crossed = [...fwd].filter(([, mk]) => mk.iter !== 0).reduce((a, [, mk]) => a + mk.rows, 0);
  assert.equal(crossed, ref.up_layers.slice(1).flat().length);
  assert.ok(answer.size > 0);
});

test("render draws one graph per direction, every followed edge badged, and a document per person", () => {
  const html = r.render({});
  assert.equal((html.match(/<svg /g) || []).length, 2);
  for (const dir of r.DIRECTIONS) {
    const svg = r.graphSvg(dir);
    assert.equal((svg.match(/class="wst-badge"/g) || []).length, m.edgeMarks(dir).size);
    assert.equal((svg.match(/class="wst-edge[^"]*wst-hot/g) || []).length, m.edgeMarks(dir).size);
    assert.equal((svg.match(/wst-reached/g) || []).length, m.reached(dir).filter((v) => m.VERTICES[v].kind === "location").length);
  }
  // Utah and Wales hold nobody: the walk down reaches them, the walk up does not.
  for (const n of ["Utah", "Wales"]) {
    const v = m.VERTICES.findIndex((x) => x.name === n);
    assert.ok(m.reached("backward").includes(v) && !m.reached("forward").includes(v), n);
  }
  assert.equal((html.match(/<tr class="wst-row-/g) || []).length, ref.people.length);
  for (const mode of ["backward", "forward", "document"]) assert.ok(html.includes(r.tally(mode)), mode);
  assert.doesNotMatch(html, /<button|<input|NaN|undefined/);
});
