// Tests for the AllReduce crossover figure. The GPU presets are checked against a
// line-by-line port of the AllReduce branch of NCCL's tuner
// (src/graph/tuning.cc at v2.28.9-1, ncclTopoTuneModel and
// ncclTopoGetAlgoTime without the size corrections), the crossover against
// direct evaluation, and the measured preset against a least-squares fit of
// its own data done here, independently of summarize.py.

import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const model = await load("components/allreduce-chooser/model.ts");
const render = await load("components/allreduce-chooser/render.ts");
const { MEASURED } = await load("components/allreduce-chooser/data.ts");

// --- Reference: NCCL's tuner, transcribed ------------------------------------
const RING = 1, TREE = 0, SIMPLE = 2;
const NVLINK = 0, NET = 2;
const baseLatencies = [[6.8, 14.0, 8.4], [6.6, 14.0, 8.4]]; // Tree, Ring
const hwLatencies = [
  [[0.6, 1.25, 4.0], [0.6, 1.9, 3.4]], // NVLINK: Tree, Ring
  [[1.0, 1.9, 4.0], [1.0, 2.5, 5.7]], // PCI
  [[5.0, 8.5, 14], [2.7, 4.0, 14.0]], // NET
];
const log2i = (n) => Math.floor(Math.log2(n));

/** comm->latencies and comm->bandwidths for AllReduce, protocol Simple, one channel of busBw. */
function ncclRef(a, nNodes, nRanks, busBwIn) {
  const p = SIMPLE;
  const ppn = nRanks / nNodes;
  const nsteps = 2 * (nRanks - 1);
  let busBw = busBwIn;
  if (a === TREE) busBw = Math.min(busBw * 0.92, Infinity);
  const ratio = a === RING ? nRanks / nsteps : 0.5;
  const bandwidth = busBw * ratio;
  const intraHw = NVLINK;
  const hw = nNodes === 1 ? intraHw : NET;
  let lat = baseLatencies[a][p];
  let intraLat = hwLatencies[intraHw][a][p];
  const interLat = ppn === 1 ? hwLatencies[NET][TREE][p] : hwLatencies[NET][a][p];
  if (a === RING) {
    let netOverhead = 0;
    if (nNodes > 1) netOverhead = 1.0 * 3; // Intel x86, Simple
    intraLat = Math.max(intraLat, netOverhead);
    const nInterSteps = nNodes === 1 ? 0 : 2 * (nNodes - 1);
    void hw;
    lat += (nsteps - nInterSteps) * intraLat + nInterSteps * interLat;
  } else {
    lat += 2 * ((nRanks / nNodes - 1) * intraLat + log2i(nNodes) * interLat);
  }
  return { lat, bandwidth };
}
const refTime = (r, bytes) => r.lat + bytes / (1000 * r.bandwidth); // µs

const close = (a, b, rel = 1e-9) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));

test("GPU presets match NCCL's tuner formulas", () => {
  for (const [g, nodesList] of [[8, model.PRESETS.h100.counts], [1, model.PRESETS.pernode.counts]]) {
    for (const nodes of nodesList) {
      const busBw = nodes === 1 ? 450 : Math.min(g > 1 ? 450 : Infinity, g * 50);
      const pair = model.ncclPair(g, nodes);
      for (const [a, name] of [[RING, "ring"], [TREE, "tree"]]) {
        const ref = ncclRef(a, nodes, g * nodes, busBw);
        assert.ok(close(pair[name].lat, ref.lat), `${name} lat g=${g} nodes=${nodes}: ${pair[name].lat} vs ${ref.lat}`);
        assert.ok(close(pair[name].algbw, ref.bandwidth), `${name} bw g=${g} nodes=${nodes}`);
        for (const s of [1024, 1 << 20, 1 << 30]) assert.ok(close(model.timeUs(pair[name], s), refTime(ref, s)));
      }
    }
  }
});

test("hand-computed values: 2 H100 nodes, 1 MiB", () => {
  const p = model.ncclPair(8, 2);
  // ring: 8.4 + (30 - 2) * 3.4 + 2 * 14 = 131.6 µs; tree: 8.4 + 2 * (7 * 4 + 1 * 14) = 92.4 µs
  assert.ok(close(p.ring.lat, 131.6));
  assert.ok(close(p.tree.lat, 92.4));
  assert.ok(close(p.ring.algbw, (400 * 16) / 30));
  assert.ok(close(p.tree.algbw, 400 * 0.46));
});

test("the verdict's crossover is where the two times are equal, with the right sign on each side", () => {
  const cases = [];
  for (const g of [8, 1]) for (const n of [1, 2, 4, 8, 64, 1024]) if (g * n > 1) cases.push(model.ncclPair(g, n));
  for (const m of MEASURED) cases.push(model.measuredPair(m));
  for (const pair of cases) {
    const v = model.verdict(pair);
    const d = (s) => model.timeUs(pair.ring, s) - model.timeUs(pair.tree, s);
    if (v.kind === "tree-below" || v.kind === "ring-below") {
      assert.ok(Math.abs(d(v.bytes)) < 1e-6 * model.timeUs(pair.ring, v.bytes));
      const below = d(v.bytes / 2);
      const above = d(v.bytes * 2);
      if (v.kind === "tree-below") assert.ok(below > 0 && above < 0);
      else assert.ok(below < 0 && above > 0);
    } else {
      for (const s of [1, 1e3, 1e6, 1e9, 1e12]) assert.ok(v.kind === "ring-always" ? d(s) <= 0 : d(s) >= 0);
    }
  }
});

test("one H100 node: ring is faster at every size; across nodes the crossover grows with node count", () => {
  assert.equal(model.verdict(model.ncclPair(8, 1)).kind, "ring-always");
  let prev = 0;
  for (const n of [2, 4, 8, 16, 32]) {
    const v = model.verdict(model.ncclPair(8, n));
    assert.equal(v.kind, "tree-below");
    assert.ok(v.bytes > prev);
    prev = v.bytes;
  }
});

test("measured preset: the stored fit is the weighted least-squares fit of the stored medians", () => {
  for (const g of MEASURED) {
    const n = g.n;
    const lg = log2i(n);
    // Normal equations for x = [alpha_ring, alpha_tree, 1/B], weights 1/T.
    const rows = [];
    g.sizes.forEach((s, i) => {
      rows.push([[2 * (n - 1), 0, ((2 * (n - 1)) / n) * s], g.ring.median[i]]);
      rows.push([[0, 2 * lg, 2 * lg * s], g.tree.median[i]]);
    });
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    const b = [0, 0, 0];
    for (const [r, t] of rows) {
      const w = 1 / t;
      for (let i = 0; i < 3; i++) {
        b[i] += r[i] * w * t * w;
        for (let j = 0; j < 3; j++) A[i][j] += r[i] * w * r[j] * w;
      }
    }
    // Solve the 3x3 system by Gaussian elimination.
    for (let i = 0; i < 3; i++) {
      for (let k = i + 1; k < 3; k++) {
        const f = A[k][i] / A[i][i];
        for (let j = i; j < 3; j++) A[k][j] -= f * A[i][j];
        b[k] -= f * b[i];
      }
    }
    const x = [0, 0, 0];
    for (let i = 2; i >= 0; i--) {
      let s = b[i];
      for (let j = i + 1; j < 3; j++) s -= A[i][j] * x[j];
      x[i] = s / A[i][i];
    }
    assert.ok(close(x[0] * 1e6, g.fit.alpha_ring_us, 1e-3), `alpha_ring n=${n}: ${x[0] * 1e6} vs ${g.fit.alpha_ring_us}`);
    assert.ok(close(x[1] * 1e6, g.fit.alpha_tree_us, 1e-3), `alpha_tree n=${n}`);
    assert.ok(close(1e-6 / x[2], g.fit.B_MBps, 1e-3), `B n=${n}`);
    // The figure's predicted crossover is the stored one.
    const v = model.verdict(model.measuredPair(g));
    if (g.predictedCrossover !== null) {
      assert.equal(v.kind, "tree-below");
      assert.ok(close(v.bytes, g.predictedCrossover, 2e-3), `crossover n=${n}: ${v.bytes} vs ${g.predictedCrossover}`);
    }
  }
});

test("the static figure draws one crossover line per system, a point per node count and the measured crossovers", () => {
  const html = render.render();
  assert.match(html, /<figure class="rcoll">/);
  assert.ok(!/NaN|Infinity|undefined/.test(html));
  assert.ok(!/<(input|button|select)\b/.test(html), "a static figure has no controls");
  const svg = html.match(/<svg viewBox="0 0 640[\s\S]*?<\/svg>/)[0];
  assert.equal((svg.match(/<polyline/g) ?? []).length, 3);
  for (const key of ["h100", "pernode", "loopback"]) {
    const pts = model.crossovers(key).filter((p) => p.verdict.kind === "tree-below" || p.verdict.kind === "ring-below");
    const cls = key === "loopback" ? "rcoll-fit" : "rcoll-pt";
    const circles = [...svg.matchAll(new RegExp(`<circle class="${cls} rcoll-${render.COLOR[key]}" cx="([\\d.]+)" cy="([\\d.]+)"`, "g"))];
    assert.equal(circles.length, pts.length, key);
    // each point sits at its crossover: S* against ranks, both log scale
    pts.forEach((p, i) => {
      assert.ok(Math.abs(Number(circles[i][1]) - render.x(p.ranks)) < 0.06, `${key} x`);
      assert.ok(Math.abs(Number(circles[i][2]) - render.y(p.verdict.bytes)) < 0.06, `${key} y`);
      // every crossover lies inside the plotted range
      assert.ok(p.verdict.bytes >= 2 ** render.Y_RANGE[0] && p.verdict.bytes <= 2 ** render.Y_RANGE[1], `${key} ${p.count}`);
    });
  }
  assert.equal((svg.match(/class="rcoll-meas /g) ?? []).length, MEASURED.filter((g) => g.measuredCrossover !== null).length);
  // the point the note quotes, and the systems with no crossover
  assert.match(svg, />1\.99 GiB at 128 GPUs</);
  assert.match(html, /No point for 1 H100 node \(8 GPUs\) or 2 single-GPU nodes \(2 GPUs\)/);
});

test("on every system the crossover grows with the number of ranks", () => {
  for (const key of ["h100", "pernode", "loopback"]) {
    const s = model.crossovers(key).filter((p) => p.verdict.kind === "tree-below").map((p) => p.verdict.bytes);
    for (let i = 1; i < s.length; i++) assert.ok(s[i] > s[i - 1], `${key} ${i}`);
  }
  assert.equal(model.ranksOf("h100", 16), 128);
  assert.equal(model.presetKey("bogus"), "h100");
});

test("labels stay inside the chart and apart at desktop and phone font sizes", () => {
  const svg = render.chart();
  for (const sizes of [
    { "rcoll-tick": 12, "rcoll-axis": 12.5, "rcoll-note": 12.5 },
    { "rcoll-tick": 21, "rcoll-axis": 21, "rcoll-note": 21 },
  ]) {
    const boxes = texts(svg, sizes);
    assert.deepEqual(overflow(boxes, viewBox(svg)), []);
    assert.deepEqual(overlaps(boxes), []);
  }
});

test("labels: binary sizes", () => {
  assert.equal(render.fmtBytes(1024), "1 KiB");
  assert.equal(render.fmtBytes(52456727), "50 MiB");
  assert.equal(render.fmtBytes(52456727, true), "50.0 MiB");
  assert.equal(render.fmtBytes(2 ** 40), "1 TiB");
});
