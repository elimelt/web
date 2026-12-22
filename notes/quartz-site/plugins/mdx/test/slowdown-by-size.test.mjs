// Checks the slowdown-by-size chart: it reads the recorded experiment, plots
// every policy the note names, and renders without NaN at every load.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const model = await load("components/slowdown-by-size/model.ts");
const view = await load("components/slowdown-by-size/render.ts");

test("recorded data covers every policy, load and size bucket", () => {
  assert.deepEqual(model.LOADS, ["0.5", "0.7", "0.9"]);
  assert.equal(model.BUCKETS.length, 13);
  assert.equal(model.POLICIES.length, Object.keys(model.NAMES).length);
  for (const l of model.LOADS)
    for (const p of model.POLICIES) {
      const d = model.series(l, p);
      assert.equal(d.length, 13);
      for (const [m, lo, hi] of d) assert.ok(lo <= m * (1 + 1e-9) && m <= hi * (1 + 1e-9) && lo >= 0.99, `${l} ${p}`);
    }
});

test("processor sharing gives every size the slowdown 1/(1 - rho)", () => {
  for (const l of model.LOADS)
    for (const [m] of model.series(l, "ps")) assert.ok(Math.abs(m * (1 - Number(l)) - 1) < 0.1, `${l}: ${m}`);
});

test("SRPT beats PS for 99.9% of sizes at load 0.9", () => {
  const srpt = model.series("0.9", "srpt");
  const ps = model.series("0.9", "ps");
  srpt.forEach(([m], i) => assert.ok(m < ps[i][0], `bucket ${i}`));
});

const PRESETS = ["fifo,sjf,ps,srpt", "ps,fb,mlfq,mlfq16", "ps,mlfq,mlfq_boost1s", "ps,srpt,srpt_est1,srpt_bounce1"];

test("a static figure: one panel per load asked for, one line per policy in each, no controls", () => {
  for (const policies of PRESETS)
    for (const loads of ["0.9", "0.5,0.9", "0.5,0.7,0.9"]) {
      const html = view.render({ policies, loads, caption: "c" });
      const n = loads.split(",").length;
      assert.ok(!/NaN|undefined|Infinity/.test(html), `${policies} ${loads}`);
      assert.equal((html.match(/<svg /g) ?? []).length, n, "one panel per load");
      assert.equal((html.match(/<polyline/g) ?? []).length, n * policies.split(",").length);
      for (const l of loads.split(",")) assert.ok(html.includes(`load ρ = ${l}<`), `panel title ${l}`);
      assert.ok(!/<button|<input|<select|disabled/.test(html), "no controls in a static figure");
      // Every point carries its bucket's sizes as a tooltip.
      assert.equal((html.match(/<title>/g) ?? []).length, n * policies.split(",").length * 13);
    }
  // The note's copies: rho alone still picks one load.
  assert.deepEqual(view.stateFrom({ policies: "ps", rho: 0.9 }).loads, ["0.9"]);
  const s = view.stateFrom({ policies: "ps,bogus", loads: "0.3" });
  assert.deepEqual(s.policies, ["ps"]);
  assert.deepEqual(s.loads, ["0.9"]);
});

test("each point is the recorded bucket mean, placed on the shared log axis", () => {
  const s = view.stateFrom({ policies: "ps,srpt", loads: "0.5,0.9" });
  const f = view.NARROW;
  for (const load of s.loads) {
    const svg = view.chartSvg(s, load, f);
    const ys = [...svg.matchAll(/<circle cx="[^"]+" cy="([^"]+)"/g)].map((m) => Number(m[1]));
    const want = s.policies.flatMap((p) => model.series(load, p).map(([v]) => f.M.top + (1 - Math.log10(Math.max(v, 1)) / Math.log10(s.top)) * (f.H - f.M.top - f.M.bottom)));
    assert.equal(ys.length, want.length);
    ys.forEach((y, i) => assert.ok(Math.abs(y - want[i]) < 0.06, `${load} point ${i}`));
  }
});

// Label layout at the font sizes style.scss sets, for desktop and inside
// fig-phone, where a wide chart is drawn at about half scale and the text is
// larger in viewBox units. Narrow panels are drawn near their own width at
// both sizes. Every label must stay inside the viewBox and keep 2 units clear
// of every other label.
function assertFits(svg, sizes, hidden, what) {
  const boxes = texts(svg, sizes, hidden);
  assert.ok(boxes.length > 0, `${what}: no labels found`);
  assert.deepEqual(overflow(boxes, viewBox(svg)), [], `${what}: label outside the viewBox`);
  assert.deepEqual(overlaps(boxes, 2), [], `${what}: labels collide`);
}

test("labels fit on desktop and on phones, and the legend sits under the plots", () => {
  for (const policies of PRESETS)
    for (const load of model.LOADS) {
      const s = view.stateFrom({ policies });
      const wide = view.chartSvg(s, load, view.WIDE);
      assertFits(wide, { "*": 11, "sbs-axis": 11.5, "sbs-title": 12 }, [], `${policies} ${load} desktop`);
      assertFits(wide, { "*": 18, "sbs-axis": 15, "sbs-title": 18 }, ["sbs-thin"], `${policies} ${load} phone`);
      const narrow = view.chartSvg(s, load, view.NARROW);
      assertFits(narrow, { "*": 11, "sbs-axis": 11.5, "sbs-title": 12 }, [], `${policies} ${load} narrow`);
    }
  const html = view.render({ policies: "ps,srpt,srpt_est1,srpt_bounce1", loads: "0.5,0.9" });
  assert.ok(html.indexOf('class="sbs-legend"') > html.lastIndexOf("</svg>"));
});
