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

test("render produces disabled controls and every state renders", () => {
  const html = view.render({ group: "output" });
  assert.match(html, /<input type="range" name="rate"[^>]* disabled>/);
  assert.equal((html.match(/<button[^>]* disabled>/g) ?? []).length, 6);
  assert.doesNotMatch(html, /—|NaN|undefined/);
  for (const group of model.GROUPS) for (const size of ["16", "128"]) for (let rate = 2; rate <= 7; rate += 0.25) {
    assert.doesNotMatch(view.rowsHtml({ group, size, rate }), /NaN|undefined|Infinity/);
  }
});
