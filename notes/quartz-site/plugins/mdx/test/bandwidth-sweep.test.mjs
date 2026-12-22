// Checks the bandwidth sweep figure against the benchmark's own outputs: every
// point it draws must match bandwidth_bench-summary.json, the per-level
// plateaus it reports must match the ones analyze_bandwidth_bench.py computes
// (a separate implementation of the same level rule), and the write-allocate
// and Little's law numbers in the tables are recomputed here from the JSON.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const bench = path.join(here, "../../../../content/systems/performance/microbenchmarks");
const summary = JSON.parse(readFileSync(path.join(bench, "bandwidth_bench-summary.json"), "utf8"));
// Single-chain pointer-chase samples (block,config,accesses,ns) from the same VM.
const latSamples = readFileSync(path.join(bench, "bandwidth_bench-latency.txt"), "utf8")
  .split("\n")
  .filter((l) => /^\d+,1,/.test(l))
  .map((l) => Number(l.split(",")[3]))
  .sort((a, b) => a - b);
const latency = latSamples[(latSamples.length - 1) / 2];
const m = await load("components/bandwidth-sweep/model.ts");
const r = await load("components/bandwidth-sweep/render.ts");

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const KERNELS = ["read", "copy", "triad", "copy-nt", "triad-nt"];

test("every drawn point matches the benchmark summary", () => {
  const cells = new Map(summary.cells.map((c) => [`${c.kernel}/${c.threads}/${c.nominal_bytes}`, c]));
  let n = 0;
  for (const k of KERNELS) {
    for (const t of [1, 2, 3, 4]) {
      const pts = m.series(k, t);
      assert.equal(pts.length, 37, `${k}/${t} sizes`);
      for (const [bytes, med, lo, hi] of pts) {
        const c = cells.get(`${k}/${t}/${bytes}`);
        assert.ok(c, `missing ${k}/${t}/${bytes}`);
        assert.equal(c.runs, 5);
        close(med, c.median_gbs, 0.006, `${k}/${t}/${bytes} median`);
        close(lo, c.min_gbs, 0.006, `${k}/${t}/${bytes} min`);
        close(hi, c.max_gbs, 0.006, `${k}/${t}/${bytes} max`);
        assert.ok(lo <= med && med <= hi);
        n++;
      }
    }
  }
  assert.equal(n, summary.cells.length);
});

test("plateaus match the Python analysis", () => {
  for (const k of KERNELS) {
    for (const t of [1, 2, 3, 4]) {
      for (const lv of m.LEVELS) {
        const ref = summary.plateaus[`${k}/${t}/${lv}`];
        assert.ok(ref, `no reference for ${k}/${t}/${lv}`);
        close(m.plateau(k, t, lv), ref.median_gbs, 0.006, `${k}/${t}/${lv}`);
      }
    }
  }
});

test("level bounds stay inside the capacities the figure marks", () => {
  for (const t of [1, 2, 3, 4]) {
    const [l1, l2, l3] = m.capacities(t).map((c) => c.bytes);
    for (let e = 10; e <= 33; e += 0.25) {
      const ws = Math.round(2 ** e);
      const lv = m.level(t, ws);
      if (lv === "L1") assert.ok(ws < l1);
      if (lv === "L2") assert.ok(ws > l1 && ws < l2);
      if (lv === "L3") assert.ok(ws > l2 && ws < l3);
      if (lv === "DRAM") assert.ok(ws >= 4 * l3 * 0.98);
    }
  }
});

test("every level's plateau is below the one above it, for read", () => {
  for (const t of [1, 2, 3, 4]) {
    const v = m.LEVELS.map((lv) => m.plateau("read", t, lv));
    for (let i = 1; i < v.length; i++) assert.ok(v[i] < v[i - 1], `read/${t}: ${v}`);
  }
});

test("write-allocate factors and bus bandwidth match the Python analysis", () => {
  assert.equal(m.busFactor("copy"), 1.5);
  assert.equal(m.busFactor("triad"), 4 / 3);
  for (const k of ["read", "copy-nt", "triad-nt"]) assert.equal(m.busFactor(k), 1);
  for (const k of KERNELS) assert.equal(m.busFactor(k), summary.bus_factor[k]);
  for (const k of KERNELS) {
    for (const t of [1, 2, 3, 4]) {
      // The figure's DRAM plateau is the median of per-size medians; the
      // Python table pools every process. Both must agree to within the spread.
      const d = summary.dram[`${k}/${t}`];
      const mine = m.plateau(k, t, "DRAM", true);
      assert.ok(mine >= d.min_gbs * m.busFactor(k) - 0.01 && mine <= d.max_gbs * m.busFactor(k) + 0.01, `${k}/${t}`);
    }
  }
});

test("latency is the median of the pointer-chase runs on the same VM", () => {
  assert.equal(latSamples.length, 15);
  close(m.LATENCY_NS, latency, 0.05, "latency");
});

test("the tables recompute Little's law, the write-allocate totals and the L2 cliffs from the JSON", () => {
  const read = r.threadsTable("read");
  const rows = [...read.matchAll(/<tr><th scope="row">.*?<\/tr>/g)].map((x) => x[0]);
  assert.equal(rows.length, 4);
  for (const t of [1, 2, 3, 4]) {
    const dt = summary.plateaus[`read/${t}/DRAM`].median_gbs;
    const inflight = Math.round((dt / t) * m.LATENCY_NS / 64);
    if (t === 1) close((dt * latency) / 64, inflight, 0.6, "lines in flight from the raw latency");
    assert.match(rows[t - 1], new RegExp(`<td>≥ ${inflight}</td></tr>$`));
    for (const lv of m.LEVELS) assert.match(rows[t - 1], new RegExp(`<td>${r.gbs(summary.plateaus[`read/${t}/${lv}`].median_gbs).replace(".", "\\.")}</td>`));
  }
  // The cliffs the prose names: 2 to 3 MiB, 4 to 6, 6 to 8, 8 to 12.
  const cliffs = [1, 2, 3, 4].map((t) => m.l2Cliff("read", t)).map((c) => [c.from / m.MiB, c.to / m.MiB]);
  assert.deepEqual(cliffs, [[2, 3], [4, 6], [6, 8], [8, 12]]);
  // Each cliff is the largest drop between adjacent sizes in the summary in that span.
  for (const t of [1, 2, 3, 4]) {
    const cells = summary.cells.filter((c) => c.kernel === "read" && c.threads === t).sort((a, b) => a.nominal_bytes - b.nominal_bytes);
    let best = 0, at = 0;
    for (let i = 0; i + 1 < cells.length; i++) {
      if (cells[i].nominal_bytes < (t * m.L2) / 4 || cells[i + 1].nominal_bytes > m.L3 / 2) continue;
      const q = cells[i].median_gbs / cells[i + 1].median_gbs;
      if (q > best) { best = q; at = cells[i].nominal_bytes; }
    }
    assert.equal(m.l2Cliff("read", t).from, at);
  }
  const k = r.kernelsTable(["copy", "copy-nt"]);
  for (const t of [1, 2, 3, 4]) {
    const copy = summary.plateaus[`copy/${t}/DRAM`].median_gbs;
    const nt = summary.plateaus[`copy-nt/${t}/DRAM`].median_gbs;
    assert.match(k, new RegExp(`<tr><th scope="row">${t}</th><td>${r.gbs(copy)}</td><td>${r.gbs(copy * 1.5)}</td><td>${r.gbs(nt)}</td></tr>`));
  }
});

test("build-time markup is the whole figure, with no controls and no page-global ids", () => {
  const a = r.render({ kernels: "read", threads: "1" });
  const b = r.render({ kernels: "copy,copy-nt", threads: "1" });
  for (const html of [a, b]) {
    assert.ok(!/\sid="/.test(html), "no page-global ids");
    assert.doesNotMatch(html, /<button|<input|disabled/);
    assert.match(html, /<svg[^>]*class="bw-chart"/);
    assert.ok(!html.includes("NaN"));
  }
  // read: one line per thread count and two capacity ticks per count; copy: counted, with write-allocate, nt.
  assert.equal((a.match(/<polyline/g) || []).length, 4);
  assert.equal((a.match(/class="bw-tcap/g) || []).length, 8);
  assert.equal((b.match(/<polyline/g) || []).length, 3);
  assert.equal((b.match(/bw-dashed/g) || []).length, 1);
  assert.equal((b.match(/class="bw-range"/g) || []).length, 2 * 37);
  assert.match(b, /dashed copy line multiplies it by 3\/2/);
  assert.deepEqual(m.preset({ kernels: "bogus" }).kernels, ["read"]);
  assert.equal(m.preset({ threads: 9 }).threads, 1);
});

test("the dashed write-allocate line is the counted series times 3/2", () => {
  const b = r.chartSvg(m.preset({ kernels: "copy,copy-nt", threads: 1 }));
  const polys = [...b.matchAll(/<g class="bw-series ([^"]+)">(?:<line[^>]*>)*<polyline points="([^"]+)"/g)];
  const solid = polys.find((x) => x[1] === "bw-k-copy")[2].split(" ").map((p) => Number(p.split(",")[1]));
  const dashed = polys.find((x) => x[1] === "bw-k-copy bw-dashed")[2].split(" ").map((p) => Number(p.split(",")[1]));
  // On a log axis a constant factor is a constant vertical offset.
  const off = solid.map((v, i) => v - dashed[i]);
  for (const o of off) close(o, off[0], 0.11, "constant offset");
  assert.ok(off[0] > 0);
});
