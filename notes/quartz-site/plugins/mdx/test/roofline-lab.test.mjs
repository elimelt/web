// Checks the roofline figure against independent references: the summary it
// draws from must match the raw benchmark output recomputed here, the bound and
// intensity formulas must match brute-force counts, and the recorded points
// must sit under the roof they are drawn against.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/roofline-lab/model.ts");
const r = await load("components/roofline-lab/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/ml/serving-systems/performance-modeling/results");
const raw = (name) =>
  readFileSync(path.join(dir, name), "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));

test("the summary matches the raw runs", () => {
  for (const t of [1, 4]) {
    const s = m.SUMMARY[String(t)];
    for (const p of raw("peak.jsonl").filter((x) => x.threads === t)) assert.equal(s.peaks[p.isa].median, p.gflops_median);
    const sweep = raw("sweep.jsonl").filter((x) => x.threads === t);
    assert.equal(sweep.length, 44);
    const level = (b) => ({ 32768: "L1", 1048576: "L2", 67108864: "L3", 2147483648: "DRAM" })[b / (b < 67108864 ? t : 1)];
    for (const lv of m.LEVELS) {
      const rows = sweep.filter((x) => level(x.bytes) === lv);
      assert.equal(rows.length, 11, `${t} ${lv}`);
      const best = Math.max(...rows.map((x) => x.gflops_median / x.intensity));
      assert.ok(Math.abs(best - s.bandwidth[lv]) < 0.01, `${t} ${lv} bandwidth`);
      for (const x of rows) assert.ok(Math.abs(x.intensity - x.fma_per_elem / 4) < 1e-9);
    }
    const gemm = raw("gemm.jsonl").filter((x) => x.threads === t && x.K === 16384);
    assert.deepEqual(s.gemm.openblas.map((p) => p.median), gemm.map((x) => x.gflops_median));
  }
});

test("the roof is min(peak, bandwidth × intensity) and the ridge is where the two meet", () => {
  for (const [peak, bw] of [[888, 78], [989e3, 3350], [1, 1]]) {
    const ri = m.ridge(peak, bw);
    assert.ok(Math.abs(m.roof(ri, peak, bw) - peak) < 1e-9 * peak);
    assert.ok(Math.abs(bw * ri - peak) < 1e-9 * peak);
    for (const i of [ri / 3, ri / 1.01]) assert.equal(m.roof(i, peak, bw), bw * i);
    for (const i of [ri * 1.01, ri * 50]) assert.equal(m.roof(i, peak, bw), peak);
  }
});

test("GEMM intensity matches a brute-force count of FLOPs and distinct operands", () => {
  for (const [M, K, N] of [[1, 8, 8], [3, 5, 7], [16, 4, 2]]) {
    let flops = 0;
    const touched = new Set();
    for (let i = 0; i < M; i++)
      for (let j = 0; j < N; j++) {
        for (let k = 0; k < K; k++) {
          flops += 2;
          touched.add(`a${i},${k}`);
          touched.add(`b${k},${j}`);
        }
        touched.add(`c${i},${j}`);
      }
    for (const bytes of [2, 4]) assert.ok(Math.abs(m.gemmIntensity(M, K, N, bytes) - flops / (bytes * touched.size)) < 1e-12);
  }
  // With K = N ≫ M, intensity approaches M / 2 in FP32 and M in BF16.
  assert.ok(Math.abs(m.gemmIntensity(4, 1 << 20, 1 << 20, 4) - 2) < 1e-4);
  assert.ok(Math.abs(m.gemmIntensity(4, 1 << 20, 1 << 20, 2) - 4) < 1e-4);
});

test("decode attention intensity matches an explicit count for Llama 2 70B shapes", () => {
  const hq = 64, hkv = 8, dh = 128, c = 4096, S = 2;
  const flops = 2 * c * dh * hq /* q·k */ + 2 * c * dh * hq; /* p·v */
  const bytes = 2 * c * dh * hkv * S; /* K and V */
  assert.ok(Math.abs(m.decodeAttentionIntensity(hq / hkv, S) - flops / bytes) < 1e-12);
  assert.equal(m.decodeAttentionIntensity(m.LLAMA.group, 2), 8);
});

test("recorded points sit under the roof they are drawn against", () => {
  const peakMax = m.CPU.peaks.avx512.max;
  for (const lv of m.LEVELS)
    for (const p of m.CPU.sweep[lv]) assert.ok(p.median <= m.roof(p.intensity, peakMax, m.CPU.bandwidth[lv]) + 1e-9, `${lv} ${p.intensity}`);
  for (const s of ["openblas", "skinny"])
    for (const p of m.CPU.gemm[s]) assert.ok(p.median <= m.roof(p.intensity, peakMax, m.CPU.read.DRAM) * 1.02, `${s} ${p.M}`);
});

test("the numbers the note quotes", () => {
  const c = m.CPU;
  assert.equal(Math.round(c.peaks.avx512.median), 888);
  assert.equal(Math.round(c.bandwidth.DRAM), 78);
  assert.equal(Math.round(c.read.DRAM), 51);
  assert.equal(Math.round(m.ridge(m.H100.peak, m.H100.bw)), 295);
  assert.equal(m.gemmPoint("openblas", 1024).median, 522.68);
});

test("every preset renders a finished static figure", () => {
  for (const preset of ["levels", "gemm", "h100", "bogus"]) {
    const html = r.render({ preset });
    assert.match(html, /<figure class="rflab"/);
    assert.match(html, /<svg[^>]*role="img"/);
    assert.doesNotMatch(html, /<button|<input|<select|disabled|NaN|undefined|Infinity/);
  }
  assert.match(r.render({ preset: "bogus" }), /data-preset="levels"/);
});

test("the levels chart draws all four roofs and all 44 sweep points", () => {
  const svg = r.levelsChart();
  assert.equal((svg.match(/class="rl-roof rl-lvroof/g) ?? []).length, 4);
  assert.equal((svg.match(/<circle /g) ?? []).length, 44);
  for (const lv of m.LEVELS) {
    const cls = r.LEVEL_CLASS[lv];
    const g = svg.match(new RegExp(`<g class="rl-series ${cls}">([^]*?)</g>`))[1];
    assert.equal((g.match(/<circle /g) ?? []).length, m.CPU.sweep[lv].length, lv);
  }
  // The legend states each level's bandwidth and ridge, as the prose does for DRAM (77.8 GB/s, 11.4).
  const html = r.render({ preset: "levels" });
  assert.match(html, /DRAM 77\.8 GB\/s, ridge 11\.4/);
});

test("the GEMM table gives each batch size's bound and attained share", () => {
  const rows = r.gemmRows();
  assert.deepEqual(rows.map((x) => x.M), m.GEMM_M);
  for (const x of rows) {
    assert.equal(x.bound, m.roof(x.intensity, m.CPU.peaks.avx512.median, m.CPU.read.DRAM));
    assert.equal(x.intensity, m.gemmIntensity(x.M, m.GEMM_K, m.GEMM_K, 4));
  }
  const pct = (p, b) => Math.round((p.median / b) * 100);
  const row = (M) => rows.find((x) => x.M === M);
  // The prose: 82 to 88% at M = 1, skinny.c 79% at M = 2 and 46% at M = 16, OpenBLAS 13 to 16% for M = 2 to 16.
  assert.deepEqual([pct(row(1).openblas, row(1).bound), pct(row(1).skinny, row(1).bound)].sort(), [82, 88]);
  assert.equal(pct(row(2).skinny, row(2).bound), 79);
  assert.equal(pct(row(16).skinny, row(16).bound), 46);
  for (const M of [2, 4, 8, 16]) assert.ok(pct(row(M).openblas, row(M).bound) >= 13 && pct(row(M).openblas, row(M).bound) <= 16);
  const table = r.gemmTable();
  assert.equal((table.match(/<tr><th scope="row">/g) ?? []).length, m.GEMM_M.length);
  // skinny.c was not run above M = 64, so those cells stay empty.
  assert.match(table, /<th scope="row">1024<\/th>(<td>[^<]*(<span[^>]*>[^<]*<\/span>)?<\/td>){3}<td><\/td>/);
});

test("the H100 rows: the projection at M = 1 and 256 takes about 40 and 43 µs", () => {
  const row = (M) => r.h100Row(M);
  assert.equal(Math.round(row(1).us), 40);
  assert.equal(Math.round(row(256).us), 43);
  for (const M of m.H100_M) {
    const x = row(M);
    assert.ok(Math.abs(x.us - (2 * M * 8192 * 8192) / (x.bound * 1e9) * 1e6) < 1e-9);
    assert.ok(x.bound <= m.H100.peak);
  }
  const svg = r.h100Chart();
  assert.equal((svg.match(/<circle /g) ?? []).length, m.H100_M.length);
  assert.equal((r.h100Table().match(/<tr><th scope="row">/g) ?? []).length, r.H100_ROWS.length);
});

test("chart labels stay inside the viewBox and apart at desktop and phone sizes", () => {
  for (const svg of [r.levelsChart(), r.gemmChart(), r.h100Chart()])
    for (const size of [{ tick: 12, axis: 12.5, label: 11.5 }, { tick: 19.5, axis: 17, label: 17 }]) {
      const boxes = texts(svg, { "rl-tick": size.tick, "rl-axis": size.axis, "rl-label": size.label });
      assert.deepEqual(overflow(boxes, viewBox(svg)), [], `overflow at ${size.tick}`);
      assert.deepEqual(overlaps(boxes, 0), [], `collision at ${size.tick}`);
    }
});
