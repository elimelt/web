// Checks the join crossover charts against the raw experiment output: the
// summary the charts draw from must match medians recomputed here from
// results.json and planner_costs.json, the fastest method and the planner's
// pick must match a brute-force pass over the raw runs, and the crossovers the
// figure computes must agree with the ones summarize.py computes in Python.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox, width } from "./svg-text.mjs";

const m = await load("components/join-crossover/model.ts");
const r = await load("components/join-crossover/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/systems/databases/join-experiments");
const raw = JSON.parse(readFileSync(path.join(dir, "results.json"), "utf8")).cases;
const costs = JSON.parse(readFileSync(path.join(dir, "planner_costs.json"), "utf8")).rows;
const python = JSON.parse(readFileSync(path.join(dir, "join-summary-crossovers.json"), "utf8"));

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const NAME = { "Nested Loop": "nestloop", "Hash Join": "hash", "Merge Join": "merge" };

test("the summary matches medians recomputed from the raw runs", () => {
  let n = 0;
  for (const c of raw) {
    const p = m.timed(String(c.scale), c.layout, c.method, c.k);
    assert.ok(p, `${c.scale} ${c.layout} ${c.method} ${c.k}`);
    assert.ok(Math.abs(median(c.times_ms) - p.median) < 0.001);
    assert.ok(Math.abs(Math.min(...c.times_ms) - p.min) < 0.001);
    assert.ok(Math.abs(Math.max(...c.times_ms) - p.max) < 0.001);
    assert.equal(c.times_ms.length, p.runs);
    n++;
  }
  assert.ok(n > 200);
});

test("fastest and the default planner pick match a brute-force pass over the raw runs", () => {
  const groups = new Map();
  for (const c of raw) {
    const key = `${c.scale}/${c.layout}/${c.k}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  for (const [key, cs] of groups) {
    const [scale, layout, k] = key.split("/");
    const forced = cs.filter((c) => c.method !== "planner");
    const best = forced.reduce((a, b) => (median(b.times_ms) < median(a.times_ms) ? b : a));
    assert.equal(m.fastest(scale, layout, +k).method, best.method, key);
    const planner = cs.find((c) => c.method === "planner");
    assert.equal(m.pick("4", scale, layout, +k).method, NAME[planner.join], key);
  }
});

test("estimated costs and the rpc 1.1 picks match planner_costs.json", () => {
  for (const row of costs.filter((c) => c.rpc === 4 || c.rpc === 1.1)) {
    const rpc = row.rpc === 4 ? "4" : "1.1";
    const e = m.estimate(rpc, String(row.scale), row.layout, row.k);
    for (const meth of m.METHODS) assert.ok(Math.abs(e[meth] - row[meth]) <= 0.05 + 1e-9);
    if (rpc === "1.1") {
      const p = m.pick(rpc, String(row.scale), row.layout, row.k);
      assert.equal(p.method, NAME[row.choice]);
      assert.ok(Math.abs(p.ms - median(row.choice_times_ms)) < 0.001);
    }
  }
});

test("crossovers agree with the independent Python computation", () => {
  for (const [key, want] of Object.entries(python)) {
    const parts = key.split("/");
    let got;
    if (parts[0] === "io") {
      got = m.ioModel(parts[1], parts[2]).crossover;
    } else if (parts[0] === "time") {
      const [, scale, layout] = parts;
      got = m.crossover(m.ks(scale, layout), m.timeOf(scale, layout), "nestloop", "hash");
    } else {
      const [, rpc, scale, layout] = parts;
      if (rpc !== "4" && rpc !== "1.1") continue;
      got = m.crossover(m.ks(scale, layout), m.costOf(rpc, scale, layout), "nestloop", "hash");
    }
    if (want === null) assert.equal(got, undefined, key);
    else assert.ok(Math.abs(got / want - 1) < 1e-6, `${key}: ${got} vs ${want}`);
  }
});

test("crossover interpolates on log k between the bracketing points", () => {
  const pts = [1, 10, 100];
  const vals = { nestloop: { 1: 1, 10: 10, 100: 100 }, hash: { 1: 10, 10: 10, 100: 10 } };
  const v = (meth, k) => vals[meth]?.[k];
  // equal at k=10, so hash becomes cheaper just after 10; interpolation lands at 10
  assert.ok(Math.abs(m.crossover(pts, v, "nestloop", "hash") - 10) < 1e-9);
  const v2 = (meth, k) => ({ nestloop: { 1: 1, 10: 100, 100: 1e4 }, hash: { 1: 10, 10: 10, 100: 10 } })[meth][k];
  // log ratio goes from -1 at k=1 to +1 at k=10: crosses at sqrt(10)
  assert.ok(Math.abs(m.crossover(pts, v2, "nestloop", "hash") - Math.sqrt(10)) < 1e-9);
  assert.equal(m.crossover(pts, (meth) => (meth === "hash" ? 0.5 : 1), "nestloop", "hash"), undefined);
});

test("the measured figure draws one chart per table, every measured median, and the measured crossover", () => {
  const html = r.render({ preset: "measured" });
  assert.doesNotMatch(html, /NaN|undefined|<button|<input/);
  assert.equal((html.match(/<svg /g) || []).length, m.SCALES.length * m.LAYOUTS.length);
  let switches = 0;
  for (const scale of m.SCALES)
    for (const layout of m.LAYOUTS) {
      const svg = r.panel(scale, layout);
      for (const meth of m.METHODS) {
        const n = m.ks(scale, layout).filter((k) => m.timed(scale, layout, meth, k)).length;
        const g = svg.match(new RegExp(`<g class="jx-series jx-${meth}">(.*?)</g>`))[1];
        assert.equal((g.match(/<circle/g) || []).length, n, `${scale} ${layout} ${meth}`);
      }
      const want = python[`time/${scale}/${layout}`];
      if (want === null) assert.match(svg, /no crossover/);
      else {
        switches++;
        assert.match(svg, /class="jx-switch"/);
        assert.ok(svg.includes(`k ≈ ${r.short(want)}`), `${scale} ${layout}`);
      }
    }
  assert.equal(switches, 5);
});

test("the planner figure has one cell per point and row, outlines every pick slower than the fastest, and counts them", () => {
  const svg = r.plannerSvg();
  const points = m.SCALES.reduce((a, s) => a + m.LAYOUTS.reduce((b, l) => b + m.ks(s, l).length, 0), 0);
  assert.equal(points, 66);
  assert.equal((svg.match(/class="jx-cell/g) || []).length, 3 * points);
  // Independent count from the raw runs: the planner's join against the forced method with the lowest median.
  const missRaw = { 4: 0, 1.1: 0 };
  const groups = new Map();
  for (const c of raw) {
    const key = `${c.scale}/${c.layout}/${c.k}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  for (const [key, cs] of groups) {
    const best = cs.filter((c) => c.method !== "planner").reduce((a, b) => (median(b.times_ms) < median(a.times_ms) ? b : a));
    if (NAME[cs.find((c) => c.method === "planner").join] !== best.method) missRaw[4]++;
    const [scale, layout, k] = key.split("/");
    const row = costs.find((c) => c.rpc === 1.1 && String(c.scale) === scale && c.layout === layout && c.k === +k);
    if (NAME[row.choice] !== best.method) missRaw[1.1]++;
  }
  assert.equal((svg.match(/jx-miss/g) || []).length, missRaw[4] + missRaw[1.1]);
  assert.equal(r.plannerSummary(), `The planner picks the measured-fastest method at ${points - missRaw[4]} of ${points} points with random_page_cost 4 and at ${points - missRaw[1.1]} of ${points} with 1.1.`);
  // The note's numbers.
  assert.equal(points - missRaw[4], 50);
  assert.equal(points - missRaw[1.1], 62);
  // One switch tick per row whose crossover exists, checked against the Python crossovers.
  let ticks = 0;
  for (const scale of m.SCALES)
    for (const layout of m.LAYOUTS) {
      if (python[`time/${scale}/${layout}`] !== null) ticks++;
      for (const rpc of ["4", "1.1"]) if (python[`cost/${rpc}/${scale}/${layout}`] !== null) ticks++;
      for (const row of r.ROWS) {
        const got = r.rowSwitch(row.key, scale, layout);
        const want = python[row.key === "fastest" ? `time/${scale}/${layout}` : `cost/${row.key}/${scale}/${layout}`];
        if (want === null) assert.equal(got, undefined);
        else assert.ok(Math.abs(got / want - 1) < 1e-6);
      }
    }
  assert.equal((svg.match(/class="jx-mark"/g) || []).length, ticks);
  assert.doesNotMatch(r.render({ preset: "planner" }), /NaN|undefined|<button|<input/);
  assert.equal(m.presetKey("cost"), "planner");
  assert.equal(m.presetKey("nope"), "measured");
});

test("svg text fits the viewBox and does not collide, on the page and on a phone", () => {
  const svgs = [r.plannerSvg(), ...m.SCALES.flatMap((s) => m.LAYOUTS.map((l) => r.panel(s, l)))];
  for (const svg of svgs)
    for (const phone of [0, 1]) {
      const sizes = Object.fromEntries(Object.entries(r.FONT).map(([k, v]) => [k, v[phone]]));
      const boxes = texts(svg, sizes);
      assert.ok(boxes.length > 0);
      assert.deepEqual(overflow(boxes, viewBox(svg)), [], `phone=${phone}`);
      assert.deepEqual(overlaps(boxes), [], `phone=${phone}`);
    }
  // Row labels fit left of the strips.
  for (const phone of [0, 1]) for (const row of r.ROWS) assert.ok(width(row.label, r.FONT["jx-row"][phone]) <= r.LEFT - 6);
  // The narrow planner chart, shown on a phone, at its own sizes, with the same cells.
  const narrow = r.plannerSvg(r.PLANNER_NARROW);
  const boxes = texts(narrow, { ...Object.fromEntries(Object.entries(r.FONT).map(([k, v]) => [k, v[0]])), ...r.FONT_NARROW });
  assert.deepEqual(overflow(boxes, viewBox(narrow)), []);
  assert.deepEqual(overlaps(boxes), []);
  assert.equal((narrow.match(/class="jx-cell/g) || []).length, (r.plannerSvg().match(/class="jx-cell/g) || []).length);
  assert.equal((narrow.match(/jx-miss/g) || []).length, (r.plannerSvg().match(/jx-miss/g) || []).length);
});
