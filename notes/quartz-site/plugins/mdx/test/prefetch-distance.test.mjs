// Checks the prefetch distance figure against the benchmark's own outputs:
// every point it draws must match prefetch_bench-summary.json, the latency it
// uses must match the MLP benchmark's single-chain median on the same VM, and
// the derived numbers it prints (speedup, lead time, Little's law, the
// Mowry distance) are recomputed here from the JSON, not from the figure's data.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const bench = path.join(here, "../../../../content/systems/performance/microbenchmarks");
const summary = JSON.parse(readFileSync(path.join(bench, "prefetch_bench-summary.json"), "utf8")).pages;
const mlp = JSON.parse(readFileSync(path.join(bench, "mlp_bench-summary.json"), "utf8"));
const m = await load("components/prefetch-distance/model.ts");
const r = await load("components/prefetch-distance/render.ts");

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const key = (w, d, h) => (d === 0 ? `g:${w}:0:3` : `g:${w}:${d}:${h}`);

test("every drawn point matches the benchmark summary", () => {
  let n = 0;
  for (const pages of ["2m", "4k"]) {
    for (const w of [0, 4, 16, 64]) {
      const set = m.DATA[pages][w];
      close(set.hot, summary[pages][`hot:${w}`].median, 0.006, `hot ${pages} W=${w}`);
      assert.deepEqual(set.curves.map((c) => c.hint), w === 0 ? [3, 2, 1, 0] : [3]);
      for (const c of set.curves) {
        for (const [d, med, lo, hi] of c.rows) {
          const s = summary[pages][key(w, d, c.hint)];
          assert.ok(s, `missing ${key(w, d, c.hint)}`);
          assert.equal(s.n, 12);
          close(med, s.median, 0.006, `${pages} ${key(w, d, c.hint)} median`);
          close(lo, s.min, 0.006, `${pages} ${key(w, d, c.hint)} min`);
          close(hi, s.max, 0.006, `${pages} ${key(w, d, c.hint)} max`);
          assert.ok(lo <= med && med <= hi);
          n++;
        }
      }
    }
  }
  assert.ok(n >= 140, `${n} points`);
});

test("latency is the MLP benchmark's single-chain median on the same VM", () => {
  close(m.LATENCY["2m"], mlp["2m"].latency_ns, 0.05, "2m");
  close(m.LATENCY["4k"], mlp["4k"].latency_ns, 0.05, "4k");
});

test("derived numbers match a recomputation from the JSON", () => {
  for (const pages of ["2m", "4k"]) {
    const L = mlp[pages].latency_ns;
    for (const w of [0, 4, 16, 64]) {
      const hints = w === 0 ? [3, 2, 1, 0] : [3];
      const p = m.preset({ pages, work: w, hints: hints.join(",") });
      const c = summary[pages][`hot:${w}`].median;
      assert.equal(m.mowry(p), Math.ceil(m.LATENCY[pages] / Number(c.toFixed(2))));
      close(m.mowry(p), L / c, 1.5, "Mowry distance");
      for (const h of hints) {
        const base = summary[pages][key(w, 0, h)].median;
        for (const d of m.distances({ ...p, hints: [h] })) {
          const t = summary[pages][key(w, d, h)].median;
          const x = m.derive(p, h, d);
          close(x.speedup, base / t, 0.002 * (base / t), `speedup ${pages} W=${w} D=${d} h=${h}`);
          close(x.lead, d * t, 0.006 * d + 1e-9, `lead ${pages} W=${w} D=${d}`);
          close(x.inFlight, L / t, 0.01 * (L / t), `in flight ${pages} W=${w} D=${d}`);
        }
        // best() is the true minimum over D > 0.
        const ds = m.distances({ ...p, hints: [h] }).filter((d) => d > 0);
        const want = Math.min(...ds.map((d) => summary[pages][key(w, d, h)].median));
        close(m.best(p, h)[1], want, 0.006, `best ${pages} W=${w} h=${h}`);
      }
    }
  }
});

test("presets clamp bad attributes and render without NaN or controls", () => {
  assert.deepEqual(m.preset({ work: "7", pages: "1g", hints: "9" }), { pages: "2m", work: 16, hints: [3] });
  assert.deepEqual(m.preset({ work: "0", hints: "3,2,2,0,5" }).hints, [3, 2, 0]);
  // Hints other than t0 were swept only with W = 0.
  assert.deepEqual(m.preset({ work: "16", hints: "3,2" }).hints, [3]);
  assert.deepEqual(m.workList("64, 0, 64, 7"), [64, 0]);
  assert.deepEqual(m.workList("x"), [16]);
  for (const pages of ["2m", "4k"]) {
    for (const work of ["0,4,16,64", "0", "16"]) {
      const html = r.render({ pages, work, hints: work === "0" ? "3,2,1,0" : "3", distance: 64 });
      assert.ok(!html.includes("NaN") && !html.includes("undefined") && !html.includes("Infinity"), `${pages} W=${work}`);
      assert.doesNotMatch(html, /<input|<button|disabled/);
    }
  }
});

test("small multiples: one panel per work value, every measured point, and the summary recomputed from the JSON", () => {
  const html = r.render({ work: "0,4,16,64" });
  const panels = html.split('<section class="pd-panel"').slice(1);
  assert.deepEqual(panels.map((x) => Number(x.match(/data-work="(\d+)"/)[1])), [0, 4, 16, 64]);
  const L = mlp["2m"].latency_ns;
  panels.forEach((panel, i) => {
    const w = [0, 4, 16, 64][i];
    const rows = m.DATA["2m"][w].curves[0].rows;
    assert.equal((panel.match(/<circle /g) || []).length, rows.length, `W=${w} points`);
    assert.equal((panel.match(/class="pd-range"/g) || []).length, rows.length);
    const c = summary["2m"][`hot:${w}`].median;
    const ds = rows.map((x) => x[0]).filter((d) => d > 0);
    const times = ds.map((d) => summary["2m"][key(w, d, 3)].median);
    const t = Math.min(...times);
    const bd = ds[times.indexOf(t)];
    const base = summary["2m"][key(w, 0, 3)].median;
    // D* as the note's table gives it: 165, 51, 14, 3.
    assert.match(panel, new RegExp(`D\\* = ${[165, 51, 14, 3][i]};`));
    close([165, 51, 14, 3][i], L / c, 1, `D* W=${w}`);
    assert.match(panel, new RegExp(`best D = ${bd} at <b>${r.ns(t).replace(".", "\\.")} ns</b> \\(${(base / t).toFixed(2).replace(".", "\\.")}×\\)`));
  });
  // The table in the note: best D 32, 16, 16, 16 and speedups 1.07, 1.89, 3.70, 3.07.
  assert.deepEqual(panels.map((x) => x.match(/best D = (\d+)/)[1]), ["32", "16", "16", "16"]);
  assert.deepEqual(panels.map((x) => x.match(/\(([\d.]+)×\)/)[1]), ["1.07", "1.89", "3.70", "3.07"]);
});

test("hint chart: a line per hint, the asked distance marked, and each hint's time there", () => {
  const html = r.render({ work: "0", hints: "3,2,1,0", distance: 64 });
  assert.equal((html.match(/<polyline/g) || []).length, 4);
  assert.equal((html.match(/class="pd-mark"/g) || []).length, 1);
  const rows = [...html.matchAll(/<tr><th scope="row">.*?<\/tr>/g)].map((x) => x[0]);
  assert.equal(rows.length, 4);
  const L = mlp["2m"].latency_ns;
  [3, 2, 1, 0].forEach((h, i) => {
    const t = summary["2m"][key(0, 64, h)].median;
    assert.match(rows[i], new RegExp(`<td>${r.ns(t).replace(".", "\\.")} \\(`));
    close(Number(rows[i].match(/<td>([\d.]+)<\/td><td>[\d, .]+<\/td><\/tr>$/)[1]), L / t, 0.06, `L/t hint ${h}`);
  });
  // t1 at D = 64: 7.87 ns, 1.57 times no prefetch.
  assert.match(rows[1], /<td>7\.87 \(7\.50 to 9\.97\)<\/td><td>1\.57×<\/td>/);
  // A distance that was not measured falls back to the best one for t0.
  assert.match(r.render({ work: "16", distance: 3 }), new RegExp(`D = ${m.best(m.preset({ work: 16 }), 3)[0]}<`));
});

test("chart x positions increase with distance and stay inside the plot", () => {
  const xs = [0, 1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 4096].map(r.xPos);
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] > xs[i - 1]);
  assert.ok(xs[0] > 0 && xs[xs.length - 1] < r.W);
});
