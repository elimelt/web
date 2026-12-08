// Checks the flame graph against an independent Python reference
// (content/systems/performance/profiling-tracing-flame-graphs-experiments/
// figure_reference.py), which reads the raw py-spy output, confirms the packed
// profiles.json decodes to the same stacks, and computes sample counts, the
// inclusive and self samples and left edge of every path holding 1% or more,
// and search totals. Also checks layout properties and the markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/flame-graph/model.ts");
const r = await load("components/flame-graph/render.ts");
const dir = new URL("../../../../content/systems/performance/profiling-tracing-flame-graphs-experiments/", import.meta.url);
const fixtures = JSON.parse(readFileSync(new URL("figure_fixtures.json", dir), "utf8"));
const tree = m.buildTree();
const each = (fn) => {
  for (const rate of m.RATES) for (let run = 0; run < m.RUNS; run++) fn(rate, run, m.profile(tree, rate, run), fixtures.profiles[`${rate}/${run}`]);
};

test("sample counts, inclusive and self samples match the reference", () => {
  each((rate, run, p, fx) => {
    assert.equal(p.samples, fx.samples, `${rate}/${run}`);
    for (const row of fx.paths) {
      assert.equal(p.total[row.node], row.inclusive, `${rate}/${run} node ${row.node} inclusive`);
      assert.equal(p.self[row.node], row.self, `${rate}/${run} node ${row.node} self`);
    }
  });
});

test("box positions match the reference's sorted-stack left edges", () => {
  each((rate, run, p, fx) => {
    const boxes = new Map(m.layout(tree, p, 0, 0).map((b) => [b.node, b]));
    for (const row of fx.paths) {
      const b = boxes.get(row.node);
      assert.ok(b, `${rate}/${run} node ${row.node} drawn`);
      assert.ok(Math.abs(b.x0 * p.samples - row.left) < 1e-6, `${rate}/${run} node ${row.node} left ${b.x0 * p.samples} vs ${row.left}`);
      assert.ok(Math.abs((b.x1 - b.x0) * p.samples - row.inclusive) < 1e-6);
      assert.equal(b.row, tree.depth[row.node] - 1);
    }
  });
});

test("search shares count each sample once, as the reference does", () => {
  each((rate, run, p, fx) => {
    for (const [q, n] of Object.entries(fx.search)) {
      const got = m.searchShare(tree, p, m.matcher(m.DATA, q)) * p.samples;
      assert.ok(Math.abs(got - n) < 1e-6, `${rate}/${run} "${q}": ${got} vs ${n}`);
    }
  });
});

test("children nest inside their parents and do not overlap", () => {
  const p = m.profile(tree, "1000", 2);
  for (const zoom of [0, ...fixtures.profiles["1000/2"].paths.slice(0, 40).map((x) => x.node)]) {
    const boxes = m.layout(tree, p, zoom, 0);
    const by = new Map(boxes.map((b) => [b.node, b]));
    for (const b of boxes) {
      const parent = tree.parent[b.node];
      const pb = by.get(parent);
      if (pb) {
        assert.ok(b.x0 >= pb.x0 - 1e-12 && b.x1 <= pb.x1 + 1e-12, "child inside parent");
        assert.equal(b.row, pb.row + 1);
      }
    }
    const zb = by.get(zoom);
    if (zoom > 0) assert.ok(zb && zb.x0 === 0 && Math.abs(zb.x1 - 1) < 1e-12, "zoomed frame spans the width");
    for (const kids of [tree.children[zoom]]) {
      const drawn = kids.map((c) => by.get(c)).filter(Boolean).sort((a, b) => a.x0 - b.x0);
      for (let i = 1; i < drawn.length; i++) assert.ok(drawn[i].x0 >= drawn[i - 1].x1 - 1e-12);
    }
  }
});

test("standard error and spread across runs", () => {
  assert.equal(m.standardError(0.5, 100), 0.05);
  assert.equal(m.standardError(0, 100), 0);
  const node = fixtures.profiles["1000/0"].paths.find((x) => m.DATA.frames[tree.frame[x.node]][0] === "Markdown.convert").node;
  const shares = m.acrossRuns(tree, "1000", node);
  shares.forEach((s, run) => {
    const fx = fixtures.profiles[`1000/${run}`];
    assert.equal(s, fx.paths.find((x) => x.node === node).inclusive / fx.samples);
  });
});

test("markup: default figure, presets, and a selection that a run did not sample", () => {
  const html = r.render({});
  assert.match(html, /<figure class="fg"/);
  assert.match(html, /6,971 samples at 1000 Hz, run 1/);
  assert.ok((html.match(/class="fg-box/g) || []).length > 50);
  assert.doesNotMatch(html, /NaN|undefined/);
  const ice = r.render({ rate: 10, run: 3, layout: "icicle", search: "bracket" });
  assert.match(ice, /data-layout="icicle"/);
  assert.match(ice, /fg-hit/);
  assert.match(ice, /Matches [\d.]+% of samples; runs /);
  // a call path present at 1000 Hz but not in some 10 Hz run
  const s = r.initialState({ rate: 10, run: 2 });
  const p1000 = m.profile(tree, "1000", 0);
  let missing = -1;
  for (let i = 1; i < p1000.total.length && missing < 0; i++) if (p1000.total[i] > 0 && s.p.total[i] === 0) missing = i;
  assert.ok(missing > 0);
  s.selected = missing;
  assert.equal(r.zoomOf(s), 0);
  assert.match(r.detail(s), /no samples in run 2 at 10 Hz/);
});

test("status lines stay short enough for one line at 380px in every state", () => {
  // 44 characters of the body font at 0.85rem is under 300px, the figure's inner
  // width on a 380px screen; the figure reserves exactly one line for each.
  const names = [...new Set(m.DATA.frames.map((f) => f[0]))];
  for (const rate of m.RATES) {
    for (let run = 1; run <= m.RUNS; run++) {
      const s = r.initialState({ rate, run });
      for (let node = 0; node < s.tree.frame.length; node++) {
        s.selected = node;
        assert.ok(r.summary(s).length <= 44, r.summary(s));
        assert.ok(r.zoomText(s).length <= 44, r.zoomText(s));
      }
      s.selected = 0;
      for (const q of ["a", "e", "bracket", "zzz", ...names]) {
        s.query = q;
        assert.ok(r.matchText(s).length <= 44, r.matchText(s));
      }
    }
  }
});
