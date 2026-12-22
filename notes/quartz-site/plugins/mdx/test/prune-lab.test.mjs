// The pruning figure's model against an independent numpy implementation
// (content/ml/serving-systems/sparsity-and-pruning/figure_check.py, which
// calls prune.py, the code that prunes the whole model), on the same real
// layer data, plus structural properties of the masks, the cuts the scatter
// draws, and the build-time markup.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const content = path.join(here, "../../../../content/ml/serving-systems");
const layer = JSON.parse(readFileSync(path.join(content, "quantization/outlier-layer.json"), "utf8"));
const pdata = JSON.parse(readFileSync(path.join(content, "sparsity-and-pruning/prune-layer.json"), "utf8"));
const expected = JSON.parse(readFileSync(path.join(content, "sparsity-and-pruning/figure-check.json"), "utf8")).cases;
const m = await load("components/prune-lab/model.ts");
const render = await load("components/prune-lab/render.ts");
const draw = await load("components/prune-lab/draw.ts");
const L = m.loadLayer(layer, pdata);

test("loads the layer and the pruning statistics", () => {
  assert.equal(L.N, 2048);
  assert.equal(L.rms.length, 2048);
  assert.equal(m.loudest(L), 888);
  assert.equal(L.grid.length, pdata.layer_threshold.wanda.length);
});

test("matches the numpy reference on every checked setting", () => {
  for (const c of expected) {
    const set = { method: c.method, group: c.group, pattern: c.pattern, level: c.level };
    const r = m.prune(L, set);
    const label = JSON.stringify(set);
    assert.ok(Math.abs(r.relErr - c.relErr) <= 1e-9 * Math.max(1, c.relErr), `${label}: relErr ${r.relErr} vs ${c.relErr}`);
    assert.ok(Math.abs(r.sparsity - c.sparsity) < 1e-12, `${label}: sparsity ${r.sparsity} vs ${c.sparsity}`);
    assert.equal(Math.round(r.keptByChannel[888] * L.C), c.kept888, `${label}: channel 888`);
  }
});

test("n:m masks keep exactly n of every m consecutive inputs per output", () => {
  for (const [pattern, mm] of [["2:4", 4], ["4:8", 8]]) {
    for (const method of ["magnitude", "wanda"]) {
      const keep = m.mask(L, { method, group: "output", pattern, level: 10 });
      for (let c = 0; c < L.C; c++)
        for (let j0 = 0; j0 < L.N; j0 += mm) {
          let k = 0;
          for (let i = 0; i < mm; i++) k += keep[(j0 + i) * L.C + c];
          assert.equal(k, mm / 2);
        }
    }
  }
});

test("per-output masks remove the same count from every column", () => {
  for (const level of [3, 10, 17]) {
    const keep = m.mask(L, { method: "wanda", group: "output", pattern: "unstructured", level });
    const k = Math.floor(L.N * L.grid[level]);
    for (let c = 0; c < L.C; c++) {
      let removed = 0;
      for (let j = 0; j < L.N; j++) removed += 1 - keep[j * L.C + c];
      assert.equal(removed, k);
    }
  }
});

test("magnitude keeps the most weight norm; Wanda gives the smaller output error", () => {
  // Magnitude pruning per output is the mask that minimizes ||W - Wp|| for a
  // given count, so it can never remove more norm than Wanda's mask.
  for (const level of [4, 10, 16]) {
    const mag = m.prune(L, { method: "magnitude", group: "output", pattern: "unstructured", level });
    const wan = m.prune(L, { method: "wanda", group: "output", pattern: "unstructured", level });
    assert.ok(mag.normRemoved <= wan.normRemoved + 1e-12);
    assert.ok(wan.relErr < mag.relErr);
  }
});


test("each drawn cut separates the kept scores from the removed ones in its column", () => {
  for (const method of ["magnitude", "wanda"]) {
    const S = m.scores(L, method);
    for (const compete of ["output", "layer"])
      for (const level of [1, 6, 10, 15, 19]) {
        const keep = m.mask(L, m.settingsFor(method, compete, level));
        for (const c of [0, 7, 15]) {
          const t = m.cutScore(L, method, compete, level, c);
          assert.ok(t !== null);
          for (let j = 0; j < L.N; j++) {
            const s = S[j * L.C + c];
            if (keep[j * L.C + c]) assert.ok(s >= t, `${method} ${compete} ${level} col ${c}: kept ${s} below cut ${t}`);
            else assert.ok(s <= t, `${method} ${compete} ${level} col ${c}: removed ${s} above cut ${t}`);
          }
        }
      }
    assert.equal(m.cutScore(L, method, "output", 0, 0), null, "nothing removed, no cut");
    assert.equal(m.cutScore(L, method, "layer", 0, 0), null);
    assert.equal(m.cutScore(L, method, "2:4", 10, 0), null, "n:m has no single cut");
  }
});

test("dragging the magnitude cut to a level's position selects that level", () => {
  for (const compete of ["output", "layer"])
    for (let lv = 1; lv < L.grid.length; lv++) {
      const t = m.cutScore(L, "magnitude", compete, lv, 3);
      assert.equal(m.levelAt(L, compete, 3, t), lv, `${compete} ${lv}`);
      // and through the plot's own coordinates, to within the rounding of one pixel
      const x = draw.xOf(Math.log10(t));
      assert.ok(Math.abs(Math.log10(draw.absAt(x)) - Math.log10(t)) < 1e-12);
    }
  assert.equal(m.levelAt(L, "output", 0, 1e-9), 0);
});

test("the scatter: one point per weight of the column, coloured by which score keeps it; Wanda's cut has slope −1", () => {
  for (const v of [{ compete: "output", level: 10, col: 0 }, { compete: "layer", level: 14, col: 5 }, { compete: "2:4", level: 10, col: 9 }]) {
    const both = draw.pruneBoth(L, v);
    const svg = draw.scatter(L, both, v, 888, false);
    const counts = Object.fromEntries(draw.KINDS.map((k) => [k, 0]));
    for (let j = 0; j < L.N; j++) counts[draw.kindOf(both.magnitude.keep[j * L.C + v.col], both.wanda.keep[j * L.C + v.col])]++;
    let total = 0;
    for (const k of draw.KINDS) {
      const d = svg.match(new RegExp(`<path class="pl-pt pl-pt-${k}" d="([^"]*)"`))[1];
      const n = (d.match(/M/g) ?? []).length;
      assert.equal(n, counts[k], `${JSON.stringify(v)} ${k}`);
      total += n;
    }
    assert.equal(total, L.N);
    // channel 888's weight is tiny and its RMS is the largest: magnitude removes it, Wanda keeps it
    assert.equal(draw.kindOf(both.magnitude.keep[888 * L.C + v.col], both.wanda.keep[888 * L.C + v.col]), "wanda");
    const cut = svg.match(/class="pl-cut pl-cut-wanda" x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/);
    if (v.compete === "2:4") {
      assert.equal(cut, null);
      assert.ok(!svg.includes("pl-handle"));
      continue;
    }
    const [x1, y1, x2, y2] = cut.slice(1).map(Number);
    const sx = (draw.X.hi - draw.X.lo) / (draw.W - draw.M.left - draw.M.right);
    const sy = (draw.Y.hi - draw.Y.lo) / (draw.H - draw.M.top - draw.M.bottom);
    // in data units, Δlog|w| = −Δlog‖x‖ along the line
    assert.ok(Math.abs((x2 - x1) * sx - (y2 - y1) * sy) < 0.01, "slope −1");
    assert.equal((svg.match(/class="pl-handle" role="slider"/g) ?? []).length, 1);
  }
});

test("the build renders the default view with nothing operable", () => {
  const html = render.render({ src: "/x/outlier-layer.json" });
  assert.match(html, /<figure class="pl" data-src="\/x\/outlier-layer.json">/);
  for (const tag of html.match(/<(button|select|input)\b[^>]*>/g)) assert.ok(tag.includes(" disabled"), tag);
  assert.equal((html.match(/name="col"/g) ?? []).length, L.C);
  assert.equal((html.match(/name="compete"/g) ?? []).length, 4);
  assert.match(html, /name="compete" value="output" aria-pressed="true"/);
  assert.ok(!html.includes("tabindex"));
  assert.match(html, /class="pl-handle" role="slider" aria-disabled="true"[^>]*aria-valuenow="10"/);
  assert.match(html, /50% cut/);
  assert.match(html, /Channel 888 \(activation RMS 1688\) keeps 0 of its 16 weights under magnitude pruning and 16 under Wanda/);
  assert.equal((html.match(/<li title=/g) ?? []).length, L.T);
  assert.ok(!/pl-sweep|name="level"|name="method"/.test(html), "no sweep chart, slider or score buttons remain");
  // a live redraw gives the handle a tab stop and enables the column buttons
  const live = draw.parts(L, draw.DEFAULT_VIEW, 888, true, "pl-2");
  assert.match(live.plot, /class="pl-handle" role="slider" tabindex="0"/);
  assert.ok(!live.cols.includes("disabled"));
  assert.match(live.plot, /<clipPath id="pl-2-clip">/);
});
