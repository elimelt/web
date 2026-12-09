// Tests for the AllReduce chooser. The GPU presets are checked against a
// line-by-line port of the AllReduce branch of NCCL's tuner
// (src/graph/tuning.cc at v2.28.9-1, ncclTopoTuneModel and
// ncclTopoGetAlgoTime without the size corrections), the crossover against
// direct evaluation, and the measured preset against a least-squares fit of
// its own data done here, independently of summarize.py.

import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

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

test("every preset and slider value renders finite markup", () => {
  for (const key of ["h100", "pernode", "loopback"]) {
    const html = render.render({ preset: key });
    assert.match(html, /<figure class="rcoll" data-preset="/);
    assert.ok(!/NaN|Infinity|undefined/.test(html), key);
    for (const c of model.PRESETS[key].counts) {
      const svg = render.chart(key, c);
      const out = render.readout(key, c);
      assert.ok(!/NaN|Infinity|undefined/.test(svg + out), `${key} ${c}`);
      assert.equal((svg.match(/<polyline/g) ?? []).length, 2);
      if (key === "loopback") assert.equal((svg.match(/<circle/g) ?? []).length, 2 * model.measuredGroup(c).sizes.length);
    }
  }
  assert.equal(model.presetKey("bogus"), "h100");
});

test("labels: plural nodes, GPU counts, binary sizes", () => {
  assert.equal(render.countLabel("h100", 1), "1 node (8 GPUs)");
  assert.equal(render.countLabel("h100", 128), "128 nodes (1,024 GPUs)");
  assert.equal(render.countLabel("pernode", 2), "2 nodes");
  assert.equal(render.countLabel("loopback", 8), "8 processes");
  assert.equal(render.fmtBytes(1024), "1 KiB");
  assert.equal(render.fmtBytes(52456727), "50 MiB");
  assert.equal(render.fmtTime(1190), "1.19 ms");
  assert.equal(render.countLabel("h100", 1024), "1,024 nodes (8,192 GPUs)");
  assert.equal(render.fmtBytes(52456727, true), "50.0 MiB");
  assert.equal(render.fmtTime(56, true), "56.0 µs");
  assert.equal(render.fmtBw(23), "23.0 GB/s");
  assert.equal(render.fmtBw(0.091047), "91.0 MB/s");
});

test("the crossover is always named: a dashed line with a label beside it, or an edge note", () => {
  for (const key of ["h100", "pernode", "loopback"]) {
    const [s0, s1] = model.PRESETS[key].sizeRange;
    for (const c of model.PRESETS[key].counts) {
      const v = model.verdict(model.pairFor(key, c));
      const svg = render.chart(key, c);
      if (v.kind !== "tree-below" && v.kind !== "ring-below") {
        assert.ok(!svg.includes("rcoll-crosslabel"), `${key} ${c}`);
        continue;
      }
      const label = svg.match(/<text class="rcoll-crosslabel" x="([\d.]+)" y="[\d.]+" text-anchor="(\w+)">([^<]*)</);
      assert.ok(label, `${key} ${c} has a crossover label`);
      const [, x, anchor, text] = label;
      assert.ok(text.includes(render.fmtBytes(v.bytes, true)), text);
      const line = svg.match(/<line class="rcoll-cross" x1="([\d.]+)"/);
      if (v.bytes > s1) assert.ok(!line && text.endsWith("→"), `${key} ${c}: ${text}`);
      else if (v.bytes < s0) assert.ok(!line && text.startsWith("←"), `${key} ${c}: ${text}`);
      else {
        // the label lies wholly on one side of the line and inside the plot
        const lx = Number(line[1]);
        const tx = Number(x);
        if (anchor === "start") assert.ok(tx > lx && tx + 200 <= render.W - render.M.right, `${key} ${c}`);
        else assert.ok(tx < lx && tx - 200 >= render.M.left, `${key} ${c}`);
      }
    }
  }
});
