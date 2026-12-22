// Checks the pod lifecycle timeline against the reference statistics that
// gen_figure_data.py computes in Python from the same measurements
// (content/systems/kubernetes/kubelet-and-runtimes-experiments/), and checks
// the properties of the measured data that the note's prose relies on.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(readFileSync(path.join(here, "pod-start-timeline.fixture.json"), "utf8"));
const model = await load("components/pod-start-timeline/model.ts");
const view = await load("components/pod-start-timeline/render.ts");
const { PODS } = await load("components/pod-start-timeline/data.ts");

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test("the data module holds every measured pod", () => {
  assert.equal(PODS.length, fx.n);
  assert.deepEqual([...new Set(PODS.map((p) => p.run))].sort(), fx.runs);
});

test("phase quantiles match the Python reference for every preset and run", () => {
  for (const [key, ref] of Object.entries(fx.stats)) {
    const [presetName, run] = key.split("/");
    const preset = model.PRESETS[presetName];
    const pods = model.select(PODS, Number(run), "trial", preset);
    const stats = model.phaseStats(pods, preset);
    for (const st of stats) {
      ["p10", "p50", "p90"].forEach((q, j) => close(st[q], ref[st.key][j], 1e-6, `${key} ${st.key} ${q}`));
    }
    const totals = pods.map((p) => model.total(p, preset));
    [0.1, 0.5, 0.9].forEach((q, j) => close(model.quantile(totals, q), ref.total[j], 1e-6, `${key} total`));
  }
});

test("phases are contiguous and never negative", () => {
  for (const preset of Object.values(model.PRESETS)) {
    for (const p of PODS) {
      const s = model.segments(p, preset);
      assert.equal(s[0].start, 0);
      for (let i = 0; i < s.length; i++) {
        assert.ok(s[i].end >= s[i].start, JSON.stringify([p, s[i]]));
        if (i) assert.equal(s[i].start, s[i - 1].end);
      }
    }
  }
});

test("every sandbox is requested just after the second 300 ms volume poll", () => {
  // The token volume is mounted between the two polls, so the sync resumes one poll period after the ADD.
  for (const p of PODS) {
    assert.ok(p.mounted - p.add > 0 && p.mounted - p.add < model.VOLUME_POLL_MS, `mounted at ${p.mounted - p.add}`);
    const after = p.sandbox0 - (p.add + model.VOLUME_POLL_MS);
    assert.ok(after >= 0 && after < 20, `sandbox requested ${after} ms after the second poll`);
  }
});

test("a started container reaches the API without waiting for the global relist", () => {
  for (const p of PODS) assert.ok(p.running - p.start1 < 100, `${p.running - p.start1}`);
});

test("exit detection waits for the relist and is spread over one period", () => {
  for (const p of PODS) {
    assert.ok(p.exitPleg >= 0 && p.exitPleg < model.RELIST_MS + 100, `${p.exitPleg}`);
    assert.ok(p.exitApi - p.exitPleg >= 0 && p.exitApi - p.exitPleg < 100);
  }
  const d = model.ksUniform(PODS.map((p) => p.exitPleg), model.RELIST_MS);
  close(d, fx.ks_all, 1e-9, "KS distance");
  assert.ok(d < 1.36 / Math.sqrt(PODS.length), `KS ${d} rejects uniformity at 5%`);
});

test("quantile and the uniform helpers agree with closed forms", () => {
  assert.equal(model.quantile([5, 1, 4, 2, 3], 0.5), 3);
  close(model.quantile([0, 10], 0.25), 2.5, 1e-12, "interpolation");
  const grid = Array.from({ length: 100 }, (_, k) => (1000 * (k + 0.5)) / 100);
  close(model.ksUniform(grid, 1000), 0.005, 1e-9, "KS of a uniform grid");
  close(model.uniformOrderStat(0, 1, 1000), 500, 1e-9, "median of one draw");
});

test("the build renders the whole static figure: every pod, sorted by total, with the quantile table", () => {
  for (const preset of ["start", "exit"]) {
    const html = view.render({ preset });
    const P = model.PRESETS[preset];
    const bars = (html.match(/<rect class="pst-/g) ?? []).length;
    assert.equal(bars, PODS.length * P.phases.length);
    assert.doesNotMatch(html, /<(button|input|select)\b/, "no controls");
    assert.doesNotMatch(html, /\sid="/, "no page-global ids");
    assert.match(html, /<table class="pst-table">/);
    assert.equal((html.match(/<tbody>.*<\/tbody>/s)[0].match(/<tr/g) ?? []).length, P.phases.length + 1, "a row per phase and the total");
    // rows appear in order of total time: the last phase's right edge never moves left going down
    const last = P.phases[P.phases.length - 1].key;
    const ends = [...html.matchAll(new RegExp(`<rect class="pst-${last}" x="([\\d.]+)" y="[\\d.]+" width="([\\d.]+)"`, "g"))].map((m) => +m[1] + +m[2]);
    assert.equal(ends.length, PODS.length);
    for (let k = 1; k < ends.length; k++) assert.ok(ends[k] >= ends[k - 1] - 0.02, `row ${k}`);
    assert.match(html, new RegExp(`${PODS.length} pods, sorted by total`));
  }
  assert.match(view.render({ preset: "exit" }), /<polyline class="pst-uniform"/);
  assert.doesNotMatch(view.render({ preset: "start" }), /pst-uniform/);
});

test("one run shows only that run's pods", () => {
  for (const run of fx.runs) {
    const html = view.chartHtml({ preset: "start", run, order: "trial" });
    const n = PODS.filter((p) => p.run === run).length;
    assert.equal((html.match(/<rect class="pst-sandbox"/g) ?? []).length, n);
  }
});
