// Checks the per-event cost figure's data against the run files it was
// summarized from, and the figure's arithmetic.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const ebpf = path.join(here, "../../../../content/systems/operating-systems/ebpf");
const model = await load("components/hook-cost/model.ts");
const view = await load("components/hook-cost/render.ts");
const { ROWS, RUN_TIME_NS } = await load("components/hook-cost/data.ts");

const jsonl = (p) => readFileSync(path.join(ebpf, p), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const median = (v) => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r2 = (x) => Math.round(x * 100) / 100;

test("medians, minima and maxima match the run files", () => {
  const hooks = jsonl("hooks-experiments/results.jsonl");
  const stats = jsonl("hooks-experiments/results_stats.jsonl");
  const rb = jsonl("maps-experiments/rb_results.jsonl");
  const check = (row, runs) => {
    const v = runs.map((r) => r.ns_per_call);
    assert.deepEqual(row, [r2(median(v)), r2(Math.min(...v)), r2(Math.max(...v)), v.length]);
  };
  const up = jsonl("hooks-experiments/upbench.jsonl");
  const mode = { getpid: "none", tp: "tp", rawtp: "rawtp", tpbtf: "tpbtf", getppid: "none_other", tp_other: "tp_other", rawtp_other: "rawtp_other" };
  const upMode = { ucall: ["t_endbr", 0], up_endbr: ["t_endbr", 1], up_nop1: ["t_nop1", 1], up_nop5: ["t_nop5", 1] };
  const rbMode = { rb_base: -1, rb_count: 0, rb_output: 1, rb_reserve: 2, perf_output: 3, rb_nowake: 4, perf_batch: 5 };
  for (const row of ROWS) {
    if (row.id in mode) check(row.ns, hooks.filter((r) => r.mode === mode[row.id]));
    else if (row.id in upMode) check(row.ns, up.filter((r) => r.func === upMode[row.id][0] && r.probe === upMode[row.id][1]));
    else if (row.id === "tp_stats") check(row.ns, stats.filter((r) => r.mode === "tp"));
    else for (const b of ["16", "128"]) check(row.by_size[b], rb.filter((r) => r.mode === rbMode[row.id] && String(r.evbytes) === b));
    assert.ok((row.ns ?? row.by_size["16"])[3] === 5, row.id);
  }
  assert.equal(RUN_TIME_NS.tp, 23.4);
});

test("every run delivered its events: hits equal calls with a program attached, no ring buffer drops", () => {
  for (const r of jsonl("hooks-experiments/results.jsonl")) {
    if (["tp", "rawtp", "tpbtf", "uprobe", "uretprobe"].includes(r.mode)) assert.equal(r.hits, r.calls, r.mode);
    if (r.mode.endsWith("_other")) assert.equal(r.hits, 0, r.mode);
  }
  for (const r of jsonl("hooks-experiments/upbench.jsonl")) assert.equal(r.hits, r.probe ? r.calls : 0);
  for (const r of jsonl("maps-experiments/rb_results.jsonl")) {
    assert.equal(r.drops + r.lost, 0);
    if (r.mode > 0) assert.equal(r.delivered, r.calls);
  }
});

test("added cost and CPU share", () => {
  const tp = model.byId("tp");
  assert.equal(r2(model.added(tp, "16")), r2(98.01 - 67.16));
  assert.equal(model.added(model.byId("getpid"), "16"), null);
  assert.ok(Math.abs(model.cpuShare(30.85, 1e6) - 0.03085) < 1e-12);
  assert.equal(Math.round(model.saturation(5000)), 200000);
  assert.equal(model.pos(model.LO), 0);
  assert.equal(model.pos(model.HI), 1);
});

test("render draws every configuration once, grouped, with no controls", () => {
  const html = view.render({});
  assert.doesNotMatch(html, /<(button|input|select)\b/);
  assert.doesNotMatch(html, /—|NaN|undefined|Infinity/);
  assert.equal((html.match(/class="hkc-group"/g) ?? []).length, model.GROUPS.length);
  assert.equal((html.match(/class="hkc-label" role="rowheader"/g) ?? []).length, ROWS.length);
  // A ring for the 128-byte median on every output row, and only there.
  assert.equal((html.match(/hkc-ring/g) ?? []).length, ROWS.filter((r) => r.by_size).length);
  for (const r of ROWS) {
    const row = view.rowHtml(r);
    const [med, lo, hi] = model.summaryOf(r, "16");
    const width = Number(row.match(/hkc-bar[^"]*" style="width:([\d.]+)%"/)[1]);
    assert.ok(Math.abs(width - model.pos(med) * 100) < 0.01, r.id);
    assert.ok(row.includes(`>${view.fmtNs(med)}</div>`), r.id);
    if (r.base) {
      const add = med - model.summaryOf(model.byId(r.base), "16")[0];
      assert.ok(row.includes(`>+${view.fmtNs(Math.max(0, add))}</div>`), r.id);
      // The share column is the added time times 100,000 events per second.
      assert.ok(row.includes(`>${view.pct((Math.max(0, add) * 1e5) / 1e9)}</div>`), r.id);
    }
    assert.ok(lo <= med && med <= hi);
  }
  // The comparison the note draws: a 6 µs event at 100,000 per second takes 60% of a CPU.
  assert.match(view.rowHtml(model.byId("rb_output")), />59%<|>60%</);
  assert.equal(view.pct(0.3085e-2), "0.3%");
  assert.equal(view.pct(2.47), "over 100%");
  assert.match(view.render({ caption: "a < b" }), /<figcaption>a &lt; b<\/figcaption>/);
});
